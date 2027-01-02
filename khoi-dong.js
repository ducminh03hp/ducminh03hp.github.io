/* Mở ứng dụng bản chạy độc lập. Bản Android có sẵn mọi tệp trong máy nên mở ngay.
   Bản iPhone: lần đầu tải trọn bộ về máy và kiểm tra từng tệp, từ đó về sau không cần mạng hay máy chủ nữa. */
addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); window.loiMoiCai = e; dispatchEvent(new Event('loi-moi-cai')); });
// iPhone không thu nhỏ trang khi bàn phím mở, nên tự co lại để ô nhập và tiêu đề luôn nhìn thấy
if (window.visualViewport && /iPhone|iPad|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) {
  const fit = () => { document.documentElement.style.height = Math.round(visualViewport.scale) === 1 ? Math.round(visualViewport.height) + 'px' : ''; window.scrollTo(0, 0); };
  visualViewport.addEventListener('resize', fit);
  visualViewport.addEventListener('scroll', () => { if (Math.round(visualViewport.scale) === 1) window.scrollTo(0, 0); });
}
(async function () {
  'use strict';
  const start = () => { for (const src of document.querySelector('meta[name="ung-dung"]').content.split(' ')) { const s = document.createElement('script'); s.src = src; s.async = false; document.head.append(s); } };
  // Bản đang dùng mở không lên: tự tìm bản mới hơn để thay, không bắt cài lại
  let opened = false;
  addEventListener('ung-dung-mo', () => { opened = true; }, { once: true });
  setTimeout(async () => {
    const u = window.CapNhat;
    if (opened || !u) return;
    try { const x = await u.kiem(); if (x.moi && !x.caiLai) { await u.tai(() => {}); if (!opened) u.dung(); } } catch (e) { /* lần mở sau thử lại */ }
  }, 20000);
  // Máy đời cũ: bổ sung hàm còn thiếu, hoặc báo rõ cần cập nhật
  if (!AbortSignal.timeout) AbortSignal.timeout = (ms) => { const c = new AbortController(); setTimeout(() => c.abort(new DOMException('Quá thời gian chờ', 'TimeoutError')), ms); return c.signal; };
  if (!AbortSignal.any) AbortSignal.any = (list) => { const c = new AbortController(); for (const s of list) { if (s.aborted) { c.abort(s.reason); break; } s.addEventListener('abort', () => c.abort(s.reason), { once: true }); } return c.signal; };
  let modern = !!window.DecompressionStream && !!window.indexedDB && !!(window.crypto && crypto.subtle);
  try { new RegExp('(?<!a)\\p{L}', 'u'); } catch (e) { modern = false; }
  if (!modern) {
    const p = document.createElement('p');
    p.className = 'cai';
    p.textContent = window.UngDung && /Android/.test(navigator.userAgent) ? 'Cần cập nhật “Android System WebView” và “Google Chrome” trong CH Play rồi mở lại ứng dụng.' : 'Cần iOS 16.4 trở lên. Hãy vào Cài đặt, Cài đặt chung, Cập nhật phần mềm. Trang phải mở bằng địa chỉ https.';
    document.getElementById('root').append(p);
    return;
  }
  const root = document.getElementById('root'), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  /** Màn hình chép dữ liệu lần đầu, dùng chung cho iPhone và Android. Trả về khi chép xong. */
  function copying(work) {
    const box = document.createElement('div');
    box.className = 'cai';
    box.innerHTML = '<img src="/icons/192.png" alt="" width="96" height="96"><h1>Trợ lý pháp luật</h1><p id="cai-chu"></p><progress max="100" value="0"></progress><button hidden>Thử lại</button>';
    root.append(box);
    const text = box.querySelector('p'), bar = box.querySelector('progress'), again = box.querySelector('button');
    const say = (p) => { bar.value = p * 100; text.textContent = `Đang chép ứng dụng, AI và kho văn bản vào máy: ${Math.round(p * 100)}%. Chỉ cần làm một lần, hãy giữ màn hình sáng.`; };
    return new Promise((ok) => {
      const go = async () => {
        bar.hidden = false; again.hidden = true; say(0);
        try { await work(say); ok(box); } catch (e) {
          text.textContent = e && e.name === 'QuotaExceededError' ? 'Máy không đủ chỗ trống. Cần khoảng 200 MB, hãy xóa bớt ảnh hoặc ứng dụng rồi thử lại.' : (window.UngDung && e.message ? e.message + '. ' : 'Mạng bị ngắt khi đang tải. ') + 'Phần đã tải được giữ lại, bấm Thử lại để tải tiếp.';
          bar.hidden = true; again.hidden = false;
        }
      };
      again.onclick = go;
      go();
    });
  }

  // ---------- Bản cài dạng ứng dụng (Android, iPhone): lớp ứng dụng tải, kiểm tra chữ ký và giữ tệp ----------
  if (window.UngDung) {
    const wait = {};
    window.traCapNhat = (job, x) => { const w = wait[job]; if (!w) return; if (x.tien !== undefined) return w.say(x.tien); delete wait[job]; if (x.loi) w.no(new Error(x.loi)); else w.ok(x); };
    const ask = (job, say) => (wait[job] && wait[job].p) || (() => { const w = { say: say || (() => {}) }; w.p = new Promise((ok, no) => { w.ok = ok; w.no = no; }); wait[job] = w; UngDung.capNhat(job); return w.p; })();
    const ban = JSON.parse(UngDung.ban());
    if (ban.thieu) { (await copying((say) => ask('tai', say))).remove(); UngDung.capNhat('dung'); return; }
    if (ban.trang) window.CapNhat = { ban, trang: ban.trang, cua_hang: !!ban.cua_hang, kiem: () => ask('kiem'), tai: (say) => ask('tai', say), dung: () => UngDung.capNhat('dung'), goi: () => UngDung.capNhat('goi') };
    addEventListener('ung-dung-mo', () => UngDung.capNhat('tot'), { once: true });
    return start();
  }

  // ---------- iPhone và trình duyệt: giữ tệp trong bộ nhớ của trang ----------
  // iPhone giữ dữ liệu của biểu tượng trên màn hình chính tách riêng với Safari, nên thêm biểu tượng trước rồi mới tải
  const iphone = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  // Zalo, Facebook mở trang trong cửa sổ riêng: không thêm được biểu tượng và hay bị máy ngắt bộ nhớ
  const inApp = iphone && !/Safari\//.test(navigator.userAgent);
  const guide = async () => iphone && !navigator.standalone && new Promise((go) => {
    const x = document.createElement('div');
    x.className = 'cai';
    x.innerHTML = inApp ? '<img src="/icons/192.png" alt="" width="96" height="96"><h1>Hãy mở bằng Safari</h1><p>Trang đang mở bên trong một ứng dụng khác, như Zalo hoặc Facebook. Ở đây không cài được lên màn hình chính.</p><ol><li>Bấm nút ba chấm ở góc trên, chọn “Mở bằng Safari” hoặc “Mở bằng trình duyệt”.</li><li>Nếu không thấy, mở Safari và gõ địa chỉ <b></b></li></ol><button>Vẫn dùng tạm ở đây</button>'
      : '<img src="/icons/192.png" alt="" width="96" height="96"><h1>Cài Trợ lý pháp luật</h1><ol><li>Bấm nút ba chấm ở góc dưới, chọn “Chia sẻ”. Máy đời cũ có sẵn nút Chia sẻ hình vuông và mũi tên lên.</li><li>Kéo xuống, chọn “Thêm vào Màn hình chính”, rồi bấm “Thêm”.</li><li>Mở ứng dụng bằng biểu tượng mới khi đang có Wi-Fi, chờ chép xong một lần.</li></ol><p>Sau đó ứng dụng chạy không cần mạng.</p><button>Dùng ngay trong Safari</button>';
    if (inApp) x.querySelector('b').textContent = location.host;
    x.querySelector('button').onclick = () => { x.remove(); go(); };
    root.append(x);
  });
  // Cửa sổ trong Zalo, Facebook trên iPhone không giữ được ứng dụng, mỗi lần mở phải tải lại từ đầu: nhắc trước rồi mới chạy
  if (!('serviceWorker' in navigator) || !window.caches) { await guide(); return start(); }
  const DONE = '/__xong', hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
  const boxes = async () => Promise.all((await caches.keys()).filter((k) => k.startsWith('tlpl-')).map(async (k) => ({ k, box: await caches.open(k) })));
  const current = async () => { let best = null; for (const { box } of await boxes()) { const r = await box.match(DONE); if (r) { const x = await r.json(); if (!best || x.luc > best.luc) best = x; } } return best; };
  const latest = async () => { const r = await fetch('/tep.json?' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw new Error('Trang cập nhật báo lỗi ' + r.status); return r.json(); };

  async function fetchAll(say) {
    const list = await latest(), name = 'tlpl-' + list.phien_ban, box = await caches.open(name);
    if (await box.match(DONE)) return;
    const old = (await boxes()).filter((x) => x.k !== name), todo = [];
    // Tệp không đổi thì chép từ bản cũ trong máy, chỉ tải tệp thay đổi
    for (const x of list.tep) {
      const tag = x.ten + '?' + x.ma;
      if (await box.match(tag)) continue;
      let r = null;
      for (const o of old) if ((r = await o.box.match(tag))) break;
      if (r) await box.put(tag, r); else todo.push(x);
    }
    const total = list.tep.reduce((n, x) => n + x.nang, 0);
    let n = total - todo.reduce((n, x) => n + x.nang, 0);
    say(n / total);
    async function one(x) {
      let seen = 0;
      for (let i = 0; i < 3; i++) {
        const b = await (async () => {
          const r = await fetch(x.ten + '?' + x.ma, { cache: 'no-store' });
          if (!r.ok) return null;
          if (x.nang < 2e6) return r.arrayBuffer();
          const out = new Uint8Array(x.nang), rd = r.body.getReader();
          for (let at = 0; ; ) { const { done, value } = await rd.read(); if (done) return at === x.nang ? out.buffer : null; if (at + value.length > x.nang) return null; out.set(value, at); at += value.length; n += value.length; seen += value.length; say(n / total); }
        })().catch(() => null);
        if (b && hex(await crypto.subtle.digest('SHA-256', b)).startsWith(x.ma)) {
          await box.put(x.ten + '?' + x.ma, new Response(b, { headers: { 'Content-Type': x.loai, 'Content-Length': String(x.nang) } }));
          n += x.nang - seen;
          return say(n / total);
        }
        n -= seen; seen = 0;
        await sleep(1500 * (i + 1));
      }
      throw new Error('Chưa tải được ' + x.ten);
    }
    // Tệp nhỏ tải sáu cái một lượt, tệp lớn từng cái để không tốn bộ nhớ
    const small = todo.filter((x) => x.nang < 2e6);
    await Promise.all(Array.from({ length: 6 }, async () => { for (let x; (x = small.shift()); ) await one(x); }));
    for (const x of todo) if (x.nang >= 2e6) await one(x);
    // Bỏ các lần tải dở của bản trước đó
    for (const o of old) if (!(await o.box.match(DONE))) await caches.delete(o.k);
    await box.put(DONE, new Response(JSON.stringify({ luc: Date.now(), phien_ban: list.phien_ban, phat_hanh: list.luc, tep: Object.fromEntries(list.tep.map((x) => [x.ten, x.ma])) }), { headers: { 'Content-Type': 'application/json' } }));
  }
  const now = await current();
  if (navigator.serviceWorker.controller && now) {
    let running = null, hear = () => {};
    window.CapNhat = {
      ban: { phien_ban: now.phien_ban, luc: now.phat_hanh }, trang: location.origin,
      kiem: async () => {
        const list = await latest(), old = await boxes(), have = new Set();
        for (const { box } of old) for (const q of await box.keys()) { const u = new URL(q.url); have.add(decodeURIComponent(u.pathname) + u.search); }
        return { moi: list.phien_ban !== now.phien_ban, nang: list.tep.reduce((n, x) => n + (have.has(x.ten + '?' + x.ma) ? 0 : x.nang), 0), luc: list.luc, ghi_chu: list.ghi_chu };
      },
      tai: (say) => { hear = say; return (running = running || fetchAll((p) => hear(p)).finally(() => { running = null; })); },
      dung: () => location.replace('/'),
    };
    return start();
  }
  // Android: có gói cài riêng chạy nhanh hơn trình duyệt
  if (/Android/.test(navigator.userAgent) && (await fetch('/cai/tro-ly-phap-luat.apk', { method: 'HEAD' }).then((r) => r.ok, () => false))) await new Promise((go) => {
    const x = document.createElement('div');
    x.className = 'cai';
    x.innerHTML = '<img src="/icons/192.png" alt="" width="96" height="96"><h1>Cài Trợ lý pháp luật</h1><a href="/cai/tro-ly-phap-luat.apk" download>Tải ứng dụng cho Android</a><ol><li>Bấm nút trên, chờ tải xong rồi bấm “Mở”.</li><li>Nếu máy hỏi quyền, chọn “Cài đặt”, bật “Cho phép từ nguồn này”, rồi quay lại.</li><li>Bấm “Cài đặt”. Nếu Play Protect hỏi, chọn “Vẫn cài đặt”.</li><li>Mở ứng dụng khi đang có Wi-Fi, chờ chép xong một lần.</li></ol><p>Sau đó ứng dụng chạy không cần mạng và tự báo khi có bản mới.</p><button class="nhe">Dùng ngay trong trình duyệt</button>';
    x.querySelector('button').onclick = () => { x.remove(); go(); };
    root.append(x);
  });
  await guide();
  await copying(async (say) => {
    await fetchAll(say);
    if (navigator.storage && navigator.storage.persist) await navigator.storage.persist().catch(() => {});
    await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((ok) => { navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true }); setTimeout(ok, 4000); });
  });
  location.reload();
})();
