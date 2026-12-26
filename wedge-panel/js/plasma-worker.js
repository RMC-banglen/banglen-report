// คำนวณจัดวางในเธรดแยก เพื่อไม่ให้หน้าเว็บค้างระหว่างคำนวณนานๆ
import { runJob } from "./plasma.js?v=20261226072819";
self.onmessage = (e) => {
  try { self.postMessage({ ok: true, ...runJob(e.data.kind, e.data.data) }); }
  catch (err) { self.postMessage({ ok: false, err: String((err && err.message) || err) }); }
};
