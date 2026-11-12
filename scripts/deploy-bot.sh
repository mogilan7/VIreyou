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
# Authentication: uses standard system ssh/ssh-agent configuration (no hardcoded keys or secrets).

set -euo pipefail

# Configuration defaults (overridable via environment)
REMOTE_HOST="${DEPLOY_REMOTE_HOST:-root@204.168.178.83}"
REMOTE_DIR="${DEPLOY_REMOTE_DIR:-/var/www/longevity-bot}"
EXPECTED_BASE="${DEPLOY_EXPECTED_BASE:-main}"
SKIP_BASE_CHECK=false

usage() {
  cat << 'EOF'
Usage:
  scripts/deploy-bot.sh [OPTIONS] <file1> [file2 ...]

Arguments:
  <file1> ...              Relative paths from repo root to deploy (e.g. src/lib/assistant/orchestrator.ts)

Options:
  --expected-base <ref>    Git ref/branch to compare remote pre-deploy hash against (default: main)
  --skip-base-check        Skip pre-deploy comparison against git base hash
  --host <user@host>       Target SSH host (default: root@204.168.178.83)
  --dir <path>             Remote working directory (default: /var/www/longevity-bot)
  -h, --help               Show this help message

Example:
  scripts/deploy-bot.sh src/lib/assistant/orchestrator.ts src/lib/assistant/tests/orchestrator.test.ts
EOF
  exit 1
}

# Parse options
FILES=()
while [[ $# -gt 0 ]]; do
  case "$1" in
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
echo "=== Longevity Bot Safe Deploy ==="
echo "Target Host:        $REMOTE_HOST"
echo "Target Directory:   $REMOTE_DIR"
echo "Expected Base Ref:  $EXPECTED_BASE"
echo "Files to Deploy (${#FILES[@]}):"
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

# 1. Step 1: Pre-deploy check (compare server hash BEFORE copy against expected base)
echo ""
echo "--- Step 1: Pre-deploy hash verification on server ---"
if [[ "$SKIP_BASE_CHECK" = true ]]; then
  echo "Pre-deploy base check skipped (--skip-base-check)."
else
  for f in "${FILES[@]}"; do
    echo "Checking remote pre-deploy hash for $f..."
    
    # Calculate expected base hash from git
    EXPECTED_HASH=""
    if git rev-parse --verify "$EXPECTED_BASE" >/dev/null 2>&1; then
      if git cat-file -e "${EXPECTED_BASE}:${f}" 2>/dev/null; then
        EXPECTED_HASH=$(git show "${EXPECTED_BASE}:${f}" | (shasum -a 256 2>/dev/null || sha256sum) | awk '{print $1}')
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

    if [[ "$REMOTE_HASH" == "FILE_NOT_EXISTS" ]]; then
      echo "  [NEW FILE] '$f' does not exist yet on server. Proceeding."
    elif [[ -n "$EXPECTED_HASH" && "$REMOTE_HASH" != "$EXPECTED_HASH" ]]; then
      echo "" >&2
      echo "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!" >&2
      echo "[ERROR] Pre-deploy check FAILED for '$f':" >&2
      echo "  Remote server hash:  $REMOTE_HASH" >&2
      echo "  Expected base hash:  $EXPECTED_HASH (from $EXPECTED_BASE)" >&2
      echo "Server content does not match the expected base." >&2
      echo "Manual changes or another branch may be deployed on server." >&2
      echo "Aborting deployment to prevent overwriting uncommitted remote work." >&2
      echo "Use --skip-base-check or adjust --expected-base if intentional." >&2
      echo "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!" >&2
      exit 1
    else
      echo "  [OK] Remote pre-deploy hash matches expected base ($REMOTE_HASH)."
    fi
  done
fi

# 2. Step 2: Copy files to server
echo ""
echo "--- Step 2: Copying files to remote server ---"
for f in "${FILES[@]}"; do
  DIRNAME=$(dirname "$f")
  echo "Ensuring remote directory '$REMOTE_DIR/$DIRNAME' exists..."
  ssh "$REMOTE_HOST" "mkdir -p \"$REMOTE_DIR/$DIRNAME\""
  
  echo "Copying '$f' -> '$REMOTE_HOST:$REMOTE_DIR/$f'..."
  scp "$f" "$REMOTE_HOST:$REMOTE_DIR/$f"
done

# 3. Step 3: Post-deploy hash verification
echo ""
echo "--- Step 3: Post-deploy hash verification ---"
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

# 4. Step 4: Scan and archive shadowing .js counterparts for deployed .ts files
echo ""
echo "--- Step 4: Check for shadowing .js duplicates ---"
ARCHIVE_DIR="$REMOTE_DIR/_stale_js_$(date +%Y-%m-%d)"
for f in "${FILES[@]}"; do
  if [[ "$f" == *.ts ]]; then
    JS_COUNTERPART="${f%.ts}.js"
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
