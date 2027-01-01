// Công cụ đọc tệp của bản chạy độc lập: PDF (pdf.js) và chữ trong ảnh scan (Tesseract). Mọi tệp đều nằm trong ứng dụng.
import * as pdf from './pdf.min.mjs';

const BASE = new URL('.', import.meta.url).href;
if (self.document) pdf.GlobalWorkerOptions.workerSrc = BASE + 'pdf.worker.min.mjs';
// Không chạy mã, không tải phông hay tài nguyên ngoài do tệp PDF chỉ định
const open = (data) => pdf.getDocument({ data: data.slice(), isEvalSupported: false, enableXfa: false, useSystemFonts: false, disableFontFace: true, standardFontDataUrl: BASE + 'phong/', wasmUrl: BASE, verbosity: 0 }).promise;

/** Chữ của một trang, xếp lại thành từng dòng theo vị trí trên giấy. */
export function lines(items) {
  const rows = [];
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue;
    const [, , c, d, x, y] = it.transform, h = Math.hypot(c, d) || it.height || 10;
    let r = rows.find((k) => Math.abs(k.y - y) < Math.min(k.h, h) * 0.45 && (k.h < h * 1.6 && h < k.h * 1.6)) ?? rows.find((k) => y > k.y && y - k.y < k.h * 0.7 && h < k.h * 0.8);
    if (!r) rows.push((r = { y, h, parts: [] }));
    r.parts.push({ x, w: it.width, s: it.str, h });
  }
  rows.sort((a, b) => b.y - a.y);
  return rows.map((r) => {
    let out = '', end = null;
    for (const p of r.parts.sort((a, b) => a.x - b.x)) { if (end !== null && (p.x - end > p.h * 0.12 || p.x - end < -p.h * 0.5) && !out.endsWith(' ')) out += ' '; out += p.s; end = p.x + p.w; }
    return out.replace(/\s+/g, ' ').trim();
  }).filter(Boolean).join('\n');
}
async function pdfLines(data) {
  const doc = await open(data), out = [];
  try { for (let n = 1; n <= doc.numPages; n++) { const page = await doc.getPage(n); out.push(lines((await page.getTextContent()).items)); page.cleanup(); } } finally { await doc.loadingTask.destroy(); }
  return out;
}

let worker = null;
async function reader() {
  return (worker ??= (async () => {
    const { createWorker } = (await import('./tesseract.esm.min.js')).default;
    return createWorker('vie', 1, { workerPath: BASE + 'tesseract-worker.min.js', corePath: BASE + 'tesseract-core-simd-lstm.wasm.js', langPath: BASE.slice(0, -1), workerBlobURL: false, gzip: true, cacheMethod: 'none' });
  })().catch((e) => { worker = null; throw e; }));
}
/** page(chữ, trang, tổng) trả về false thì dừng, dùng cho phụ lục quá dài. */
async function ocr(data, kind, page) {
  const w = await reader();
  const see = async (canvas) => (await w.recognize(canvas)).data.text;
  try {
    if (kind === 'image') {
      const bmp = await createImageBitmap(new Blob([data])), k = Math.min(1, 2600 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
      c.width = bmp.width * k; c.height = bmp.height * k;
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      page(await see(c), 1, 1);
      return;
    }
    const doc = await open(data);
    try {
      for (let n = 1; n <= doc.numPages; n++) {
        const p = await doc.getPage(n), v = p.getViewport({ scale: 1 }), c = document.createElement('canvas'), view = p.getViewport({ scale: Math.min(200 / 72, 2400 / Math.max(v.width, v.height)) });
        c.width = Math.floor(view.width); c.height = Math.floor(view.height);
        let text;
        try { await p.render({ canvas: c, viewport: view }).promise; text = await see(c); } catch { text = `[Không đọc được trang ${n} của bản scan, xem tệp gốc]`; }
        p.cleanup(); c.width = c.height = 0;
        if (!page(text, n, doc.numPages)) break;
      }
    } finally { await doc.loadingTask.destroy(); }
  } finally { await w.terminate(); worker = null; }
}

/** Câu trả lời thành tệp PDF khổ A4, phông chữ tiếng Việt nằm trong ứng dụng. */
async function makePdf(blocks) {
  const script = (src) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = BASE + src; s.onload = ok; s.onerror = () => no(new Error('Không mở được công cụ tạo PDF')); document.head.append(s); });
  if (!self.PDFLib) { await script('pdf-lib.min.js'); await script('fontkit.umd.min.js'); }
  const doc = await self.PDFLib.PDFDocument.create(), load = async (n) => doc.embedFont(await (await fetch(BASE + n)).arrayBuffer(), { subset: true });
  doc.registerFontkit(self.fontkit);
  doc.setTitle('Trả lời tra cứu pháp luật');
  const normal = await load('DejaVuSans.ttf'), bold = await load('DejaVuSans-Bold.ttf'), W = 595, H = 842, M = 50;
  let page = doc.addPage([W, H]), y = H - M;
  for (const [kind, text] of blocks) {
    const font = kind === 'title' || kind === 'h' ? bold : normal, size = { title: 16, h: 12 }[kind] ?? 10, lead = size * 1.5, left = M + (kind === 'li' || kind === 'quote' ? 14 : 0), wide = W - M - left, grey = kind === 'quote' ? 0.27 : 0;
    if (kind === 'h') y -= 8;
    let dot = kind === 'li';
    for (const para of text.replace(/[\x00-\x09\x0b-\x1f]/g, ' ').split('\n')) {
      const rows = [''];
      for (let w of para.split(' ')) {
        const last = rows.length - 1, next = rows[last] ? rows[last] + ' ' + w : w;
        if (font.widthOfTextAtSize(next, size) <= wide) { rows[last] = next; continue; }
        if (rows[last]) rows.push('');
        while (font.widthOfTextAtSize(w, size) > wide) { let k = w.length; while (k > 1 && font.widthOfTextAtSize(w.slice(0, k), size) > wide) k--; rows[rows.length - 1] = w.slice(0, k); rows.push(''); w = w.slice(k); }
        rows[rows.length - 1] = w;
      }
      for (const row of rows) {
        if (y < M + lead) { page = doc.addPage([W, H]); y = H - M; }
        y -= lead;
        if (dot) { page.drawText('•', { x: M + 3, y, size, font }); dot = false; }
        page.drawText(row, { x: left, y, size, font, color: self.PDFLib.rgb(grey, grey, grey) });
      }
    }
    y -= 5;
  }
  return doc.save();
}
self.congCu = { pdfLines, ocr, pdf: makePdf };
