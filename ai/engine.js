/* AI có sẵn của ứng dụng: chấm điểm từng điều khoản theo mức khớp với câu hỏi, chạy hoàn toàn trên máy người dùng.
   Chạy trong Web Worker (bản web) hoặc trong WebView (iPhone, Android). Nguồn gốc mô hình: xem GIAY-PHEP.txt. */
(function (root) {
  'use strict';
  const MAX = 320; // số mảnh chữ tối đa của câu hỏi cộng đoạn văn bản, đúng như lúc mô hình được huấn luyện

  function tokenizer(data) {
    const id = new Map(data.tokens.map((t, i) => [t, i]));
    const rank = new Map();
    const N = data.tokens.length;
    for (let i = 0; i < data.merges.length; i += 2) rank.set(data.merges[i] * N + data.merges[i + 1], i);
    const joined = (a, b) => id.get(data.tokens[a] + data.tokens[b]);
    const utf8 = new TextEncoder();
    const cache = new Map();
    function word(w) {
      let s = cache.get(w);
      if (s) return s;
      s = [];
      for (const ch of w) {
        const i = id.get(ch);
        if (i !== undefined) s.push(i);
        else for (const b of utf8.encode(ch)) s.push(id.get('<0x' + b.toString(16).toUpperCase().padStart(2, '0') + '>'));
      }
      for (;;) {
        let best = Infinity, at = -1;
        for (let i = 0; i + 1 < s.length; i++) { const r = rank.get(s[i] * N + s[i + 1]); if (r !== undefined && r < best) { best = r; at = i; } }
        if (at < 0) break;
        s.splice(at, 2, joined(s[at], s[at + 1]));
      }
      if (cache.size > 20000) cache.clear();
      cache.set(w, s);
      return s;
    }
    const encode = (text) => text.normalize('NFC').replace(/\s+/g, ' ').trim().split(' ').flatMap((w) => word('\u2581' + w));
    const bos = id.get('<bos>'), eos = id.get('<eos>');
    return { encode, pair: (a, b) => { a = a.slice(0, 96); return [bos, ...a, eos, ...b.slice(0, MAX - 3 - a.length), eos]; } };
  }

  /** Bộ tách chữ của AI tìm văn bản (Unigram): chọn cách cắt có tổng điểm cao nhất. Dùng trong bản chạy độc lập. */
  function unigram(vocab) {
    const id = new Map(vocab.map((v, i) => [v[0], i]).filter((v) => v[1] > 3));
    let longest = 1, unk = 0;
    for (const [t, s] of vocab) { longest = Math.max(longest, t.length); unk = Math.min(unk, s); }
    unk -= 10;
    return (text) => {
      const s = '\u2581' + text.normalize('NFKC').replace(/[\u0000-\u0008\u000e-\u001f\u200b-\u200f\ufeff]/g, '').replace(/\s+/g, ' ').trim().replace(/ /g, '\u2581'), n = s.length;
      const best = new Float64Array(n + 1).fill(-Infinity), from = new Int32Array(n + 1), what = new Int32Array(n + 1);
      best[0] = 0;
      for (let i = 0; i < n; i++) {
        if (best[i] === -Infinity) continue;
        const one = s.codePointAt(i) > 65535 ? 2 : 1;
        let single = false;
        for (let k = 1; k <= longest && i + k <= n; k++) {
          const t = id.get(s.slice(i, i + k));
          if (t === undefined) continue;
          if (k === one) single = true;
          const v = best[i] + vocab[t][1];
          if (v > best[i + k]) { best[i + k] = v; from[i + k] = i; what[i + k] = t; }
        }
        if (!single && best[i] + unk > best[i + one]) { best[i + one] = best[i] + unk; from[i + one] = i; what[i + one] = 3; }
      }
      const out = [];
      for (let e = n; e > 0; e = from[e]) if (what[e] !== 3 || out[out.length - 1] !== 3) out.push(what[e]);
      return [0, ...out.reverse().slice(0, MAX - 2), 2];
    };
  }

  /** Tải tệp có báo tiến độ. Trên HTTPS tệp được giữ trong bộ nhớ của ứng dụng nên chỉ tải một lần. */
  async function download(url, size, onProgress, own) {
    const store = root.caches && !own ? await root.caches.open('ai-co-san').catch(() => null) : null;
    const hit = store && (await store.match(url).catch(() => null));
    if (hit) return new Uint8Array(await hit.arrayBuffer());
    const r = await fetch(url);
    if (!r.ok) throw new Error('Không tải được AI có sẵn (' + r.status + ')');
    const out = new Uint8Array(size), reader = r.body.getReader();
    let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (n + value.length > size) throw new Error('Tệp AI có sẵn không đúng');
      out.set(value, n);
      n += value.length;
      onProgress(n / size);
    }
    if (n !== size) throw new Error('Tệp AI có sẵn tải chưa đủ');
    if (store) {
      for (const k of await store.keys()) if (k.url.split('?')[0] === new URL(url, root.location.href).href.split('?')[0]) await store.delete(k);
      await store.put(url, new Response(out)).catch(() => {});
    }
    return out;
  }

  function setup(base) {
    const ort = root.ort;
    ort.env.wasm.wasmPaths = base;
    ort.env.wasm.numThreads = root.crossOriginIsolated && !root.motLuong ? Math.min(4, Math.max(1, (root.navigator.hardwareConcurrency || 2) >> 1)) : 1;
    return ort;
  }
  let ready = null;
  function load(base, onProgress) {
    return (ready ??= (async () => {
      const info = await (await fetch(base + 'thong-tin.json', { cache: 'no-cache' })).json();
      const ort = setup(base);
      const [vocab, model] = await Promise.all([fetch(base + 'tu-vung.json?v=' + info.version).then((r) => r.json()), download(base + 'mo-hinh.onnx?v=' + info.version, info.size, onProgress, info.trongMay)]);
      const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
      return { tok: tokenizer(vocab), session };
    })().catch((e) => { ready = null; throw e; }));
  }

  const tensor = (a) => new root.ort.Tensor('int64', a, [1, a.length]);
  let finder = null, cutter = null;
  const cut = (base) => (cutter ??= fetch(base + 'tim-tu-vung.json').then((r) => r.json()).then((v) => unigram(v.model.vocab)).catch((e) => { cutter = null; throw e; }));
  const squeeze = (t) => t.normalize('NFC').replace(/\s+/g, ' ').trim();
  /** Ý nghĩa của câu hỏi hoặc điều khoản dưới dạng 384 số, để so xem đoạn nào nói cùng một việc. */
  async function embed(base, texts, onStep) {
    setup(base);
    const c = await cut(base), session = await (finder ??= fetch(base + 'tim-van-ban.onnx').then((r) => r.arrayBuffer())
      .then((m) => root.ort.InferenceSession.create(new Uint8Array(m), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' })).catch((e) => { finder = null; throw e; }));
    const out = [];
    for (const [i, t] of texts.entries()) {
      const ids = c(squeeze(t));
      const r = await session.run({ input_ids: tensor(BigInt64Array.from(ids, BigInt)), attention_mask: tensor(new BigInt64Array(ids.length).fill(1n)) });
      for (const x of r[session.outputNames[0]].data) out.push(x);
      onStep((i + 1) / texts.length);
    }
    return out;
  }
  let words = null;
  /** Chỉ tách chữ thành mã số, để lớp ứng dụng Android chạy mô hình. */
  async function ids(m) {
    if (m.embed) { const c = await cut(m.base); return m.embed.map((t) => c(squeeze(t))); }
    const tok = await (words ??= fetch(m.base + 'tu-vung.json').then((r) => r.json()).then(tokenizer)), q = tok.encode(m.question);
    return m.texts.map((t) => tok.pair(q, tok.encode(t)));
  }

  /** onStep nhận cả điểm vừa chấm, để nơi gọi giữ lại phần đã xong nếu máy dừng giữa chừng. */
  async function score(base, question, texts, onLoad, onStep) {
    const { tok, session } = await load(base, onLoad);
    const q = tok.encode(question), out = [];
    for (const [i, t] of texts.entries()) {
      const ids = tok.pair(q, tok.encode(t));
      const r = await session.run({ input_ids: tensor(BigInt64Array.from(ids, BigInt)), attention_mask: tensor(new BigInt64Array(ids.length).fill(1n)) });
      out.push(Math.round(r.logits.data[0] * 1000) / 1000);
      onStep((i + 1) / texts.length, out[i]);
    }
    return out;
  }

  /** Nhận {id, base, embed: [câu]} thì trả vector các câu. Nhận {id, base, question, texts}; trả {id, loading}, {id, done} rồi {id, scores} hoặc {id, error}. Không có texts là chỉ tải sẵn. */
  async function handle(m, send) {
    try {
      if (m.motLuong) root.motLuong = true;
      const onLoad = (p) => send({ id: m.id, loading: p });
      if (m.tachChu) { send({ id: m.id, tim: !!m.embed, ids: await ids(m) }); return; }
      if (m.embed) { send({ id: m.id, scores: await embed(m.base, m.embed, (p) => send({ id: m.id, done: p })) }); return; }
      if (!m.texts) { await load(m.base, onLoad); send({ id: m.id, scores: [] }); return; }
      send({ id: m.id, scores: await score(m.base, m.question, m.texts, onLoad, (p, s) => send({ id: m.id, done: p, diem: s })) });
    } catch (e) { send({ id: m.id, error: String((e && e.message) || e) }); }
  }
  root.aiCoSan = { handle, tokenizer, unigram };
})(self);
