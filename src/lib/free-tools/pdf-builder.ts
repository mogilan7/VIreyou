import type { DoctorReportModel } from './report';

/**
 * DEV-TOOLS-002 — 100% local in-browser PDF 1.4 generator.
 * - Zero external APIs, zero server storage, zero LLM calls.
 * - Renders structured A4 pages via browser <canvas> (native Cyrillic + Latin fonts),
 *   then packages JPEG streams into a standard PDF 1.4 binary.
 */

export interface PdfJpegPage {
  widthPx: number;
  heightPx: number;
  jpegBytes: Uint8Array;
}

const enc = new TextEncoder();

/** Pure deterministic PDF 1.4 packager for one or more JPEG-encoded A4 pages. */
export function buildPdfFromJpegPages(pages: PdfJpegPage[]): Uint8Array {
  if (pages.length === 0) throw new Error('At least one page is required');

  // Object layout:
  // 1: Catalog
  // 2: Pages
  // For each page i (0..n-1):
  //   base = 3 + i * 3
  //   base + 0: Page
  //   base + 1: Contents stream
  //   base + 2: Image XObject
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0]; // 1-based object offsets
  let cursor = 0;

  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    cursor += b.length;
  };
  const pushStr = (s: string) => pushBytes(enc.encode(s));

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  const startObj = (id: number) => {
    offsets[id] = cursor;
    pushStr(`${id} 0 obj\n`);
  };
  const endObj = () => pushStr('\nendobj\n');

  const pageIds = pages.map((_, i) => 3 + i * 3);

  startObj(1);
  pushStr('<< /Type /Catalog /Pages 2 0 R >>');
  endObj();

  startObj(2);
  pushStr(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  endObj();

  // A4 in PDF points (72 dpi): 595 x 842
  const ptW = 595;
  const ptH = 842;

  pages.forEach((p, i) => {
    const pageId = 3 + i * 3;
    const contentId = pageId + 1;
    const imgId = pageId + 2;
    const draw = `q\n${ptW} 0 0 ${ptH} 0 0 cm\n/Im0 Do\nQ\n`;

    startObj(pageId);
    pushStr(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    endObj();

    startObj(contentId);
    pushStr(`<< /Length ${draw.length} >>\nstream\n${draw}endstream`);
    endObj();

    startObj(imgId);
    pushStr(
      `<< /Type /XObject /Subtype /Image /Width ${p.widthPx} /Height ${p.heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpegBytes.length} >>\nstream\n`
    );
    pushBytes(p.jpegBytes);
    pushStr('\nendstream');
    endObj();
  });

  const xrefOffset = cursor;
  const totalObjs = 3 + pages.length * 3;
  pushStr(`xref\n0 ${totalObjs}\n0000000000 65535 f \n`);
  for (let id = 1; id < totalObjs; id++) {
    pushStr(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  const out = new Uint8Array(cursor);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const test = `${current} ${words[i]}`;
      if (ctx.measureText(test).width <= maxWidth) current = test;
      else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const b64 = dataUrl.split(',')[1] || '';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** Browser-only: renders DoctorReportModel onto A4 canvases and returns valid PDF bytes. */
export function generateDoctorReportPdfBytes(model: DoctorReportModel): Uint8Array {
  const W = 1240; // ~150 DPI A4
  const H = 1754;
  const M = 84;
  const contentW = W - M * 2;
  const ru = model.locale === 'ru';
  const fontFamily = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

  const pages: HTMLCanvasElement[] = [];
  let canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  let ctx = canvas.getContext('2d')!;
  const resetPage = () => {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#1B3B2B';
    ctx.fillRect(0, 0, W, 14);
  };
  resetPage();
  pages.push(canvas);

  let y = 76;
  const ensureSpace = (needed: number) => {
    if (y + needed > H - 90) {
      canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      ctx = canvas.getContext('2d')!;
      resetPage();
      pages.push(canvas);
      y = 76;
    }
  };

  const drawTextBlock = (text: string, size: number, weight: string, color: string, lineGap = 1.4) => {
    ctx.font = `${weight} ${size}px ${fontFamily}`;
    ctx.fillStyle = color;
    const lines = wrapLines(ctx, text, contentW);
    const step = Math.round(size * lineGap);
    for (const ln of lines) {
      ensureSpace(step);
      ctx.fillText(ln, M, y);
      y += step;
    }
  };

  const drawSectionTitle = (title: string) => {
    y += 14;
    ensureSpace(50);
    ctx.strokeStyle = '#CBD5E1';
    ctx.beginPath();
    ctx.moveTo(M, y);
    ctx.lineTo(W - M, y);
    ctx.stroke();
    y += 30;
    drawTextBlock(title, 26, '700', '#0F172A');
    y += 6;
  };

  // Header
  drawTextBlock(
    ru ? 'VIReYou · Отчёт по результатам опросника (для врача)' : 'VIReYou · Questionnaire Report (For Doctor Discussion)',
    30,
    '700',
    '#1B3B2B'
  );
  drawTextBlock(
    `${model.toolTitle} · ${ru ? 'Версия' : 'Version'}: ${model.instrumentVersion} (${model.languageVersion})`,
    22,
    '400',
    '#475569'
  );
  drawTextBlock(
    `${ru ? 'Дата прохождения' : 'Completed'}: ${new Date(model.generatedAtIso).toLocaleString(ru ? 'ru-RU' : 'en-US')} · ${
      ru ? 'Период оценки' : 'Recall period'
    }: ${model.recallPeriod}`,
    19,
    '400',
    '#64748B'
  );
  drawTextBlock(
    `${ru ? 'Полнота заполнения' : 'Completeness'}: ${model.completenessLabel}`,
    19,
    '400',
    '#64748B'
  );
  if (model.participantLabel) {
    drawTextBlock(`${ru ? 'Участник' : 'Participant'}: ${model.participantLabel}`, 20, '600', '#0F172A');
  }

  if (model.syntheticWarning) {
    y += 12;
    ctx.font = `700 20px ${fontFamily}`;
    const wLines = wrapLines(ctx, model.syntheticWarning, contentW - 32);
    const boxH = wLines.length * 28 + 28;
    ensureSpace(boxH + 10);
    ctx.fillStyle = '#FEF3C7';
    ctx.fillRect(M, y, contentW, boxH);
    ctx.strokeStyle = '#F59E0B';
    ctx.strokeRect(M, y, contentW, boxH);
    ctx.fillStyle = '#78350F';
    let by = y + 32;
    for (const ln of wLines) {
      ctx.fillText(ln, M + 16, by);
      by += 28;
    }
    y += boxH + 10;
  }

  drawSectionTitle(ru ? '1. Количественный результат' : '1. Quantitative Result');
  for (const m of model.metrics) {
    drawTextBlock(`• ${m.label}: ${m.display} (${ru ? 'диапазон' : 'range'} ${m.range})`, 22, '600', '#0F172A');
  }

  if (model.answerProfile) {
    drawSectionTitle(ru ? '2. Описательное резюме ответов' : '2. Descriptive Answer Summary');
    drawTextBlock(model.answerProfile.narrative, 20, '400', '#0F172A');
    if (model.answerProfile.mostFrequent.length > 0 && model.answerProfile.uniformValue === null) {
      drawTextBlock(
        `${ru ? 'Отмечалось чаще' : 'Noted most often'}: ${model.answerProfile.mostFrequent
          .slice(0, 3)
          .map((i) => `${i.label} (${i.value}/7)`)
          .join('; ')}`,
        19,
        '400',
        '#334155'
      );
    }
    if (model.answerProfile.leastFrequent.length > 0) {
      drawTextBlock(
        `${ru ? 'Отмечалось реже' : 'Noted less often'}: ${model.answerProfile.leastFrequent
          .slice(0, 3)
          .map((i) => `${i.label} (${i.value}/7)`)
          .join('; ')}`,
        19,
        '400',
        '#334155'
      );
    }
  }

  if (model.delta) {
    drawSectionTitle(ru ? '3. Динамика (сохранённые измерения)' : '3. Trend (Saved Measurements)');
    const fmtDelta = (v: number | null) => (v === null ? '—' : v > 0 ? `+${v}` : String(v));
    drawTextBlock(
      `${ru ? 'Последнее значение' : 'Latest'}: ${model.delta.latestValue} · ${
        ru ? 'К предыдущему' : 'Vs previous'
      }: ${fmtDelta(model.delta.deltaFromPrevious)} · ${
        ru ? 'К первому' : 'Vs baseline'
      }: ${fmtDelta(model.delta.deltaFromFirst)}`,
      20,
      '600',
      '#0F172A'
    );
    drawTextBlock(model.delta.disclaimer, 18, '400', '#64748B');
  }

  drawSectionTitle(ru ? '4. Вопросы для обсуждения с врачом' : '4. Questions to Discuss With a Doctor');
  for (const q of model.doctorQuestions) {
    drawTextBlock(`• ${q}`, 20, '400', '#334155');
  }

  drawSectionTitle(ru ? '5. Ограничения методики' : '5. Limitations');
  for (const l of model.limitations) {
    drawTextBlock(`• ${l}`, 20, '400', '#334155');
  }
  drawTextBlock(`${ru ? 'Авторство' : 'Authors'}: ${model.authors}`, 18, '400', '#64748B');
  drawTextBlock(`${ru ? 'Статус методики' : 'Status'}: ${model.licenseReference}`, 18, '400', '#64748B');

  if (model.userObservations) {
    drawSectionTitle(ru ? '6. Добровольные наблюдения пользователя' : '6. Voluntary User Observations');
    drawTextBlock(model.userObservations, 20, '400', '#0F172A');
  }

  y += 20;
  drawTextBlock(model.generalDisclaimer, 18, '400', '#64748B');

  const jpegPages: PdfJpegPage[] = pages.map((c) => ({
    widthPx: W,
    heightPx: H,
    jpegBytes: dataUrlToBytes(c.toDataURL('image/jpeg', 0.92)),
  }));
  return buildPdfFromJpegPages(jpegPages);
}

