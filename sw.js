/* Trả mọi tệp của ứng dụng từ bộ nhớ máy, không hỏi máy chủ. Gắn kèm chính sách an toàn cho từng tệp, kể cả luồng chạy AI. */
const CSP = 'default-src \'none\'; script-src \'self\' \'wasm-unsafe-eval\'; worker-src \'self\'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' data: blob:; font-src \'self\' data:; manifest-src \'self\'; connect-src \'self\' data: blob: https://congbao.chinhphu.vn https://congbaocdn.chinhphu.vn https://api.openai.com https://generativelanguage.googleapis.com; base-uri \'none\'; form-action \'none\'; frame-src \'none\'';
let now = null;
async function newest() {
  let best = null;
  for (const k of await caches.keys()) {
    if (!k.startsWith('tlpl-')) continue;
    const box = await caches.open(k), r = await box.match('/__xong');
    if (r) { const x = await r.json(); if (!best || x.luc > best.luc) best = { ...x, k, box }; }
  }
  if (best) for (const k of await caches.keys()) if (k.startsWith('tlpl-') && k !== best.k) { const old = await (await caches.open(k)).match('/__xong'); if (old) await caches.delete(k); }
  return best;
}
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET' || u.pathname === '/tep.json' || u.pathname.startsWith('/cai/') || e.request.cache === 'no-store') return;
  e.respondWith((async () => {
    const page = e.request.mode === 'navigate';
    if (page || !now) now = await newest();
    const path = page ? '/index.html' : decodeURIComponent(u.pathname), tag = now && now.tep[path], r = tag && (await now.box.match(path + '?' + tag));
    if (!r) return page || !now ? fetch(e.request) : new Response('', { status: 404 });
    const h = new Headers(r.headers);
    h.set('Content-Security-Policy', CSP);
    h.set('Cross-Origin-Opener-Policy', 'same-origin');
    h.set('Cross-Origin-Embedder-Policy', 'require-corp');
    h.set('Cross-Origin-Resource-Policy', 'same-origin');
    h.set('X-Content-Type-Options', 'nosniff');
    h.set('Referrer-Policy', 'no-referrer');
    h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    return new Response(r.body, { headers: h });
  })());
});
