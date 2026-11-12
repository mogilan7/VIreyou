#!/usr/bin/env bash
# scripts/deploy-bot.sh
# Safe deployment script for Longevity Telegram Bot on Hetzner VPS.
#
# Features:
# 1. Compares remote sha256 BEFORE copy against expected git base (aborts on unexpected changes).
# 2. Copies files safely via scp preserving directory structure.
# 3. Verifies remote sha256 AFTER copy matches local files.
# 4. Scans for shadowing .js duplicates of copied .ts files and archives them.
# 5. Executes vitest test suite on remote server.
# 6. Restarts pm2 bot process and tails 30 lines of logs.
#
# Modes:
#   --dry-run: Read-only verification mode (sha256 comparison and .js duplicate search only;
#              no copying, no archiving, no tests, no restart).
#
# Authentication: uses standard system ssh/ssh-agent configuration (no hardcoded keys or secrets).

set -euo pipefail

# Configuration defaults (overridable via environment)
REMOTE_HOST="${DEPLOY_REMOTE_HOST:-root@204.168.178.83}"
REMOTE_DIR="${DEPLOY_REMOTE_DIR:-/var/www/longevity-bot}"
EXPECTED_BASE="${DEPLOY_EXPECTED_BASE:-main}"
SKIP_BASE_CHECK=false
DRY_RUN=false

usage() {
  cat << 'EOF'
Usage:
  scripts/deploy-bot.sh [OPTIONS] <file1> [file2 ...]

Arguments:
  <file1> ...              Relative paths from repo root to deploy (e.g. src/lib/assistant/orchestrator.ts)

Options:
  --dry-run                Check-only mode: compare sha256 and check for .js duplicates without copying or restarting
  --expected-base <ref>    Git ref/branch to compare remote pre-deploy hash against (default: main)
  --skip-base-check        Skip pre-deploy comparison against git base hash
  --host <user@host>       Target SSH host (default: root@204.168.178.83)
  --dir <path>             Remote working directory (default: /var/www/longevity-bot)
  -h, --help               Show this help message

Example:
  scripts/deploy-bot.sh --dry-run src/lib/assistant/orchestrator.ts src/lib/assistant/safety.ts
EOF
  exit 1
}

# Parse options
FILES=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run)
      DRY_RUN=true
      shift
      ;;
    --expected-base)
      EXPECTED_BASE="$2"
      shift 2
      ;;
    --skip-base-check)
      SKIP_BASE_CHECK=true
      shift
      ;;
    --host)
      REMOTE_HOST="$2"
      shift 2
      ;;
    --dir)
      REMOTE_DIR="$2"
      shift 2
      ;;
    -h|--help)
      usage
      ;;
    -*)
      echo "Unknown option: $1" >&2
      usage
      ;;
    *)
      FILES+=("$1")
      shift
      ;;
  esac
done

if [[ ${#FILES[@]} -eq 0 ]]; then
  echo "Error: No files specified for deployment." >&2
  usage
fi

echo "=========================================================="
if [[ "$DRY_RUN" = true ]]; then
  echo "=== Longevity Bot Deploy Check (--dry-run) ==="
else
  echo "=== Longevity Bot Safe Deploy ==="
fi
echo "Target Host:        $REMOTE_HOST"
echo "Target Directory:   $REMOTE_DIR"
echo "Expected Base Ref:  $EXPECTED_BASE"
echo "Dry Run Mode:       $DRY_RUN"
echo "Files (${#FILES[@]}):"
for f in "${FILES[@]}"; do
  echo "  - $f"
done
echo "=========================================================="

# 0. Local file validation
for f in "${FILES[@]}"; do
  if [[ ! -f "$f" ]]; then
    echo "Error: Local file '$f' not found." >&2
    exit 1
  fi
done

# Helper for local sha256
get_local_sha256() {
  local target="$1"
  if command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$target" | awk '{print $1}'
  else
    sha256sum "$target" | awk '{print $1}'
  fi
}

# 1. Step 1: Pre-deploy hash verification on server
echo ""
echo "--- Step 1: Pre-deploy hash verification on server ---"
for f in "${FILES[@]}"; do
  LOCAL_HASH=$(get_local_sha256 "$f")
  
  # Calculate expected base hash from git if requested
  EXPECTED_HASH=""
  if [[ "$SKIP_BASE_CHECK" = false ]]; then
    if git rev-parse --verify "$EXPECTED_BASE" >/dev/null 2>&1; then
      if git cat-file -e "${EXPECTED_BASE}:${f}" 2>/dev/null; then
        EXPECTED_HASH=$(git show "${EXPECTED_BASE}:${f}" | (shasum -a 256 2>/dev/null || sha256sum) | awk '{print $1}')
      fi
    fi
  fi

  # Query current remote hash
  REMOTE_HASH=$(ssh "$REMOTE_HOST" "
    if [ -f \"$REMOTE_DIR/$f\" ]; then
      sha256sum \"$REMOTE_DIR/$f\" | awk '{print \$1}'
    else
      echo 'FILE_NOT_EXISTS'
    fi
  ")

  echo "File: $f"
  echo "  Local hash:       $LOCAL_HASH"
  echo "  Remote hash:      $REMOTE_HASH"
  if [[ -n "$EXPECTED_HASH" ]]; then
    echo "  Expected ($EXPECTED_BASE): $EXPECTED_HASH"
  fi

  if [[ "$REMOTE_HASH" == "FILE_NOT_EXISTS" ]]; then
    echo "  Status:           [NEW FILE] Does not exist on server yet."
  elif [[ "$LOCAL_HASH" == "$REMOTE_HASH" ]]; then
    echo "  Status:           [MATCH] Remote file is already identical to local."
  else
    if [[ -n "$EXPECTED_HASH" && "$REMOTE_HASH" != "$EXPECTED_HASH" && "$SKIP_BASE_CHECK" = false ]]; then
      echo "  Status:           [WARNING/DIVERGED] Remote file differs from both local and $EXPECTED_BASE."
      if [[ "$DRY_RUN" = false ]]; then
        echo "" >&2
        echo "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!" >&2
        echo "[ERROR] Pre-deploy check FAILED for '$f':" >&2
        echo "Server content does not match expected base ($EXPECTED_BASE)." >&2
        echo "Aborting deployment to prevent overwriting uncommitted remote work." >&2
        echo "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!" >&2
        exit 1
      fi
    else
      echo "  Status:           [UPDATE PENDING] Remote file matches base, will be updated."
    fi
  fi
done

# 2. Check for shadowing .js duplicates
echo ""
echo "--- Step 2: Check for shadowing .js duplicates on server ---"
ARCHIVE_DIR="$REMOTE_DIR/_stale_js_$(date +%Y-%m-%d)"
for f in "${FILES[@]}"; do
  if [[ "$f" == *.ts ]]; then
    JS_COUNTERPART="${f%.ts}.js"
    if [[ "$DRY_RUN" = true ]]; then
      HAS_JS=$(ssh "$REMOTE_HOST" "
        if [ -f \"$REMOTE_DIR/$JS_COUNTERPART\" ]; then
          echo 'EXISTS'
        else
          echo 'CLEAN'
        fi
      ")
      if [[ "$HAS_JS" == "EXISTS" ]]; then
        echo "  [FOUND] Shadowing duplicate exists: '$REMOTE_DIR/$JS_COUNTERPART'"
      else
        echo "  [OK] No shadowing .js found for '$f'."
      fi
    else
      HAS_JS=$(ssh "$REMOTE_HOST" "
        if [ -f \"$REMOTE_DIR/$JS_COUNTERPART\" ]; then
          mkdir -p \"$ARCHIVE_DIR/\$(dirname \"$JS_COUNTERPART\")\"
          mv \"$REMOTE_DIR/$JS_COUNTERPART\" \"$ARCHIVE_DIR/$JS_COUNTERPART\"
          echo 'MOVED'
        else
          echo 'CLEAN'
        fi
      ")
      if [[ "$HAS_JS" == "MOVED" ]]; then
        echo "  [ARCHIVED] Stale duplicate '$JS_COUNTERPART' moved to '$ARCHIVE_DIR/$JS_COUNTERPART'."
      else
        echo "  [OK] No shadowing .js found for '$f'."
      fi
    fi
  fi
done

# If dry-run, stop here!
if [[ "$DRY_RUN" = true ]]; then
  echo ""
  echo "=========================================================="
  echo "=== Check completed (--dry-run). No changes made. ==="
  echo "=========================================================="
  exit 0
fi

# 3. Step 3: Copy files to server
echo ""
echo "--- Step 3: Copying files to remote server ---"
for f in "${FILES[@]}"; do
  DIRNAME=$(dirname "$f")
  echo "Ensuring remote directory '$REMOTE_DIR/$DIRNAME' exists..."
  ssh "$REMOTE_HOST" "mkdir -p \"$REMOTE_DIR/$DIRNAME\""
  
  echo "Copying '$f' -> '$REMOTE_HOST:$REMOTE_DIR/$f'..."
  scp "$f" "$REMOTE_HOST:$REMOTE_DIR/$f"
done

# 4. Step 4: Post-deploy hash verification
echo ""
echo "--- Step 4: Post-deploy hash verification ---"
for f in "${FILES[@]}"; do
  LOCAL_HASH=$(get_local_sha256 "$f")
  REMOTE_HASH=$(ssh "$REMOTE_HOST" "sha256sum \"$REMOTE_DIR/$f\" | awk '{print \$1}'")

  if [[ "$LOCAL_HASH" != "$REMOTE_HASH" ]]; then
    echo "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!" >&2
    echo "[ERROR] Post-deploy hash MISMATCH for '$f':" >&2
    echo "  Local hash:   $LOCAL_HASH" >&2
    echo "  Remote hash:  $REMOTE_HASH" >&2
    echo "Aborting! Server file corrupted or incomplete." >&2
    echo "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!" >&2
    exit 1
  fi
  echo "  [VERIFIED] $f: $LOCAL_HASH"
done

# 5. Step 5: Run remote Vitest test suite
echo ""
echo "--- Step 5: Executing Vitest tests on remote server ---"
ssh "$REMOTE_HOST" "cd \"$REMOTE_DIR\" && npx vitest run src/lib/assistant/tests/"

# 6. Step 6: Restart PM2 bot and show 30 lines of logs
echo ""
echo "--- Step 6: Restarting pm2 bot process and checking logs ---"
ssh "$REMOTE_HOST" "pm2 restart bot"

echo ""
echo "--- Last 30 lines of bot logs ---"
ssh "$REMOTE_HOST" "pm2 logs bot --lines 30 --nostream"

echo ""
echo "=========================================================="
echo "=== Deployment finished successfully ==="
echo "=========================================================="
