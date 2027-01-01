// Bản web: chạy AI ở luồng riêng để màn hình không bị đứng
// Safari trên iPhone báo hết bộ nhớ nếu xin trước vùng dùng chung 4 GB (https://bugs.webkit.org/show_bug.cgi?id=255103), nên chỉ xin vừa đủ
if (/AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Android/.test(navigator.userAgent)) {
  const Real = WebAssembly.Memory;
  WebAssembly.Memory = function (d) {
    if (!d.shared) return new Real(d);
    for (const max of [16384, 12288, 8192]) try { return new Real({ ...d, maximum: Math.min(max, d.maximum) }); } catch (e) { if (max === 8192) throw e; }
  };
  WebAssembly.Memory.prototype = Real.prototype;
}
importScripts('ort.wasm.min.js', 'engine.js');
onmessage = (e) => aiCoSan.handle(e.data, postMessage);
