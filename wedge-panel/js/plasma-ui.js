// © 2569 นุกูล ยอดเทียน — สร้างเพื่อบริษัท ร่วมมิตรคอนกรีต(บางเลน) จำกัด สงวนลิขสิทธิ์
// หน้าจอแท็บ "ตัดพลาสม่า": นำเข้า DXF → จัดวางบนแผ่น 5x20 ฟุต → ดูผัง/% ใช้งาน → ส่งออก DXF
import { parseDxf, makePart, splitParts, scalePrims, rotatePrims90, nest, nestFill, runJob, ANGLE_SETS, exportDxf, placedPrims } from "./plasma.js?v=20261226072621";
import { download } from "./pdf.js?v=20261226072621";
import { esc } from "./draw2d.js?v=20261226072621";

const $ = (id) => document.getElementById(id);
// คำนวณหนักในเธรดแยก (หน้าไม่ค้าง) • ใช้ไม่ได้ก็คำนวณในหน้าเดิม
let activeWorker = null;
const strip = (d, qty) => { const { _d, ...p } = d.part || d; return { ...p, qty: qty === undefined ? d.qty : qty }; };
function runWorker(kind, data) {
  return new Promise((resolve, reject) => {
    let w; try { w = new Worker(new URL("./plasma-worker.js" + new URL(import.meta.url).search, import.meta.url), { type: "module" }); }
    catch (e) { try { resolve(runJob(kind, data)); } catch (er) { reject(er); } return; }
    activeWorker = w;
    w.onmessage = (e) => { w.terminate(); activeWorker = null; $("plCancel").hidden = true; e.data.ok ? resolve(e.data) : reject(new Error(e.data.err)); };
    w.onerror = (e) => { w.terminate(); activeWorker = null; $("plCancel").hidden = true; try { resolve(runJob(kind, data)); } catch (er) { reject(er); } };
    $("plCancel").hidden = false; w.postMessage({ kind, data });
  });
}
function cancelCompute() { if (activeWorker) { activeWorker.terminate(); activeWorker = null; } $("plCancel").hidden = true; $("plRun").disabled = $("plFill").disabled = false; setMsg("ยกเลิกการคำนวณแล้ว"); busyToken++; }
let busyToken = 0;
const COLORS = ["#4f8fd8", "#e08a3c", "#5fb37a", "#b36fc9", "#d65f6b", "#c9b43b", "#4bb5b5", "#8c8c99"];
let started = false, designs = [], result = null, cur = 0, uid = 0, curJobId = null, editingName = false, editing = false, baseFp = "";

const num = (id, def) => { const v = parseFloat($(id).value); return Number.isFinite(v) ? v : def; };
const fmt = (v, d = 0) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const setMsg = (t, bad) => { const m = $("plMsg"); m.textContent = t || ""; m.className = bad ? "hint warn" : "hint"; };

function addDesign(name, part, qty, note) { designs.push({ id: ++uid, name, part, qty, note: note || "" }); }

async function loadFiles(files) {
  const sc = 1, warns = [];
  for (const f of files) {
    try {
      const { prims, warns: w } = parseDxf(await f.text()); w.forEach((x) => warns.push(`${f.name}: ${x}`));
      if (!prims.length) { warns.push(`${f.name}: ไม่พบเส้นตัด (LINE/ARC/CIRCLE/POLYLINE)`); continue; }
      const base = f.name.replace(/\.dxf$/i, ""), sp = splitParts(scalePrims(prims, sc), { sheetW: num("plSW", 6096), sheetH: num("plSH", 1524), margin: num("plMargin", 6) });
      if (sp.open) warns.push(`${f.name}: มีเส้นไม่ปิดวง ${sp.open} สาย (ไม่นำมาจัดวาง) — ตรวจแบบให้เส้นต่อกันสนิท`);
      if (!sp.designs.length) { const p = makePart(base, rotatePrims90(prims), sc); if (p) addDesign(base, p, 1, "ไม่พบวงปิด ใช้กรอบสี่เหลี่ยมของแบบแทน"); continue; }
      sp.designs.forEach((d, i) => { const p = makePart(sp.designs.length > 1 ? `${base} #${i + 1}` : base, rotatePrims90(d.prims), 1); if (p) addDesign(p.name, p, d.qty, sp.frames ? `ไฟล์มีกรอบแผ่น ${sp.frames} เส้นและวางไว้แล้ว ${d.qty} ชิ้น — ตัดกรอบทิ้ง นับจำนวนเดิมให้` : ""); });
    } catch (e) { warns.push(`${f.name}: อ่านไม่ได้ (${e.message})`); }
  }
  result = null; renderParts(); renderResult(); setMsg(warns.join(" • "), warns.length > 0);
  if (designs.length) {
    try { // แสดงชิ้นงานที่นำเข้าบนแผ่นก่อนทันที (วางเร็ว) แล้วค่อยคำนวณให้เต็มแผ่น
      const act = designs.filter((d) => d.qty > 0), parts = act.map((d) => ({ ...d.part, qty: d.qty, _d: d }));
      if (parts.length) { result = nest(parts, { ...opts(), autoAngle: false, timeMs: 300, maxSheets: 1 }); result.parts = parts; cur = 0; renderResult(); }
    } catch (e) { result = null; }
    if (!warns.length) setMsg("แสดงชิ้นงานตามจำนวนที่ตั้งไว้แล้ว — กด \"วางให้เต็มแผ่น (อัตโนมัติ)\" เพื่อหาจำนวนสูงสุด");
  }
}

function stale(why) { if (activeWorker) cancelCompute(); if (!result) return; result = null; renderResult(); setMsg(why + " — ผังเดิมถูกล้าง กด \"จัดวางตามจำนวนที่ใส่\" หรือ \"วางให้เต็มแผ่น\" เพื่อคำนวณใหม่"); }

function askChoice(title, text, buttons) {
  return new Promise((resolve) => {
    const ov = document.createElement("div"); ov.className = "modal";
    ov.innerHTML = '<div class="modal__box" role="dialog" aria-modal="true"><h3></h3><p></p><div class="modal__btns"></div></div>';
    ov.querySelector("h3").textContent = title; ov.querySelector("p").textContent = text;
    const done = (v) => { document.removeEventListener("keydown", onKey); ov.remove(); resolve(v); };
    const onKey = (e) => { if (e.key === "Escape") done("cancel"); };
    buttons.forEach((b) => { const el = document.createElement("button"); el.type = "button"; el.textContent = b.t; if (b.pri) el.className = "pri"; if (b.danger) el.className = "danger"; el.onclick = () => done(b.v); ov.querySelector(".modal__btns").appendChild(el); });
    ov.addEventListener("click", (e) => { if (e.target === ov) done("cancel"); });
    document.addEventListener("keydown", onKey); document.body.appendChild(ov); ov.querySelector("button.pri, button").focus();
  });
}
// งานที่ยังไม่เคยบันทึก (มีชิ้นงานอยู่): ถามก่อนทิ้ง — บันทึก / ไม่บันทึก / ยกเลิก • งานที่บันทึกไว้แล้วบันทึกอัตโนมัติ จึงไม่ถาม
async function guardUnsaved() {
  if (!designs.length) return true;
  if (curJobId) {
    if (!isDirty()) return true;
    const jb = readJobs().find((x) => x.id === curJobId), c = await askChoice('งาน "' + (jb ? jb.name : "") + '" มีการแก้ไขที่ยังไม่ได้บันทึก', "ต้องการทำอย่างไรก่อนไปต่อ?", [{ v: "save", t: "บันทึกการแก้ไข", pri: true }, { v: "discard", t: "ไม่บันทึก (ทิ้งการแก้ไข)", danger: true }, { v: "cancel", t: "ยกเลิก (กลับไปแก้ต่อ)" }]);
    if (c === "save") return saveJob();
    return c === "discard";
  }
  const canSave = !!(result && result.sheets && result.sheets.length), btns = [];
  if (canSave) btns.push({ v: "save", t: "บันทึกงาน", pri: true });
  btns.push({ v: "discard", t: "ไม่บันทึก (ทิ้งข้อมูล)", danger: true }, { v: "cancel", t: "ยกเลิก (กลับไปแก้ต่อ)" });
  const c = await askChoice("งานนี้ยังไม่ได้บันทึก", canSave ? "ต้องการทำอย่างไรก่อนไปต่อ?" : "ยังไม่มีผังที่วางแล้ว จึงบันทึกไม่ได้ — ทิ้งข้อมูลหรือกลับไปแก้ต่อ?", btns);
  if (c === "save") return saveJob();
  return c === "discard";
}
// โหมดงานที่บันทึกไว้: เปิดมา = ดูอย่างเดียว • กด "แก้ไข" ที่แถวงานถึงจะแก้ได้ • ออกโดยมีการแก้ = ถาม บันทึก/ไม่บันทึก/ยกเลิก
const fp = () => JSON.stringify([designs.map((d) => [d.name, d.qty, Math.round(d.part.area)]), result && result.sheets ? result.sheets.map((s) => s.placements.map((p) => [p.part, Math.round(p.x), Math.round(p.y), p.ang].join(",")).join(";")) : null, num("plSW", 0), num("plSH", 0), num("plMargin", 0), num("plGap", 0), $("plJobName").value.trim()]);
const isDirty = () => !!curJobId && editing && fp() !== baseFp;
function applyMode() {
  const view = !!curJobId && !editing;
  ["plFile", "plClear", "plRun", "plFill", "plJobName"].forEach((id) => { $(id).disabled = view; });
  document.querySelectorAll("#plParts input, #plParts button, #plSettings input, #plSettings select").forEach((e) => { e.disabled = view; });
}
function renderSaveBox() {
  const job = curJobId ? readJobs().find((x) => x.id === curJobId) : null;
  $("plSavedBar").hidden = true; $("plNameForm").hidden = !(!job || editing); $("plSave").hidden = true;
  const canNew = !job && result && result.sheets && result.sheets.length; $("plBar").hidden = !designs.length; $("plBarSave").hidden = !(editing || canNew); $("plBarSave").textContent = editing ? "บันทึกการแก้ไข" : "บันทึกงาน";
  $("plBarEdit").hidden = !(job && !editing); $("plBarExit").hidden = !(job && editing);
  $("plBarExp").hidden = !(result && result.sheets && result.sheets.length);
  const ot = $("plOpenTxt"); ot.hidden = !job; if (job) ot.innerHTML = "<b>" + (editing ? "✎ กำลังแก้ไขงาน: " : "● เปิดงานอยู่: ") + esc(job.name) + "</b>" + (editing ? " — เสร็จแล้วกด \"บันทึกการแก้ไข\" หรือ \"ออก\"" : " (ดูอย่างเดียว — กด \"แก้ไข\" ด้านบน)");
  if (job) $("plSavedTxt").textContent = editing ? "✎ กำลังแก้ไข: " + job.name + " — แก้ชื่อได้ที่ช่องด้านล่าง เสร็จแล้วกด \"บันทึก\" หรือ \"ออก\" ที่งานนี้ในรายการ \"งานที่บันทึกไว้\"" : "✓ บันทึกแล้ว: " + job.name + " (ดูอย่างเดียว — กด \"แก้ไข\" ที่งานนี้ในรายการ \"งานที่บันทึกไว้\")";
}
function renderParts() { renderParts0(); applyMode(); }
function renderParts0() {
  renderSaveBox();
  renderJobs(); // ปุ่ม "เติมด้วยงานนี้" โผล่เมื่อมีชิ้นงานแล้ว
  $("plClear").parentElement.hidden = !designs.length;
  $("plWork").hidden = !designs.length; // ส่วนจัดวาง/บันทึก แสดงเมื่อมีชิ้นงานแล้วเท่านั้น
  const box = $("plParts");
  if (!designs.length) { box.innerHTML = '<p class="hint">ยังไม่มีชิ้นงาน — เลือกไฟล์ DXF</p>'; return; }
  box.innerHTML = designs.map((d) => { const p = d.part, ci = designs.indexOf(d) % COLORS.length; return `<div class="plrow" data-id="${d.id}"><i class="plsw" style="background:${COLORS[ci]}"></i><div class="plnm"><b>${esc(d.name)}</b><small>${fmt(p.bbox.w, 1)} × ${fmt(p.bbox.h, 1)} มม. • เนื้อ ${fmt(p.area / 100, 1)} ตร.ซม.${p.open ? " • เส้นไม่ปิด " + p.open : ""}${d.note ? "<br>" + esc(d.note) : ""}</small></div><label>จำนวน<input type="number" min="0" step="1" value="${d.qty}" data-q="${d.id}"></label><button type="button" class="iconbtn" data-del="${d.id}" aria-label="ลบ">✕</button></div>`; }).join("");
  box.querySelectorAll("[data-q]").forEach((i) => { i.onchange = () => { const d = designs.find((x) => x.id == i.dataset.q); d.qty = Math.max(0, Math.floor(+i.value || 0)); i.value = d.qty; stale("แก้จำนวนแล้ว"); }; });
  box.querySelectorAll("[data-del]").forEach((b) => { b.onclick = () => { designs = designs.filter((x) => x.id != b.dataset.del); result = null; renderParts(); renderResult(); }; });
}

function opts() { return { autoAngle: true, sheetW: num("plSW", 6096), sheetH: num("plSH", 1524), margin: Math.max(0, num("plMargin", 6)), gap: Math.max(1, num("plGap", 5)), angles: ANGLE_SETS.r90, grid: 1, timeMs: 9000 }; }

async function fill() {
  const act = designs.filter((d) => d.qty > 0 || designs.length === 1);
  if (!act.length) { setMsg("ยังไม่มีชิ้นงาน", true); return; }
  const o = { ...opts(), maxSheets: 1 }, bt = $("plFill"), tok = ++busyToken; bt.disabled = $("plRun").disabled = true; setMsg("กำลังหาจำนวนสูงสุดที่ใส่ลงแผ่นเดียว… (อาจใช้เวลาสักครู่ — หน้ายังใช้งานได้)");
  try {
    const out = await runWorker("fill", { parts: act.map((d) => strip(d)), opt: o }); if (tok !== busyToken) return;
    const parts = act.map((d, i) => ({ ...d.part, qty: out.qtys[i], _d: d })), res = out.res;
    act.forEach((d, i) => { d.qty = parts[i].qty; }); res.parts = parts; result = res; cur = 0; renderParts();
    setMsg(res.sheets.length ? "วางเต็มแผ่นแล้ว: " + parts.map((p) => `${p.name} ${p.qty} ชิ้น`).join(", ") : "วางไม่ได้", !res.sheets.length);
  } catch (e) { if (tok !== busyToken) return; result = null; setMsg("ไม่สำเร็จ: " + e.message, true); }
  bt.disabled = $("plRun").disabled = false; renderResult();
}

// เอาชิ้นงานจากงานที่บันทึกไว้ มาเติมช่องว่างที่เหลือบนแผ่นที่วางอยู่ (ชิ้นเดิมวางตามจำนวนก่อน)
function fillFromJob(j) {
  const src = j.designs.find((x) => x.qty > 0) || j.designs[0];
  if (!src) { setMsg("งานนี้ไม่มีชิ้นงาน", true); return; }
  if (!designs.some((d) => d.qty > 0)) { setMsg("ใส่จำนวนชิ้นงานที่จะวางก่อน (จำนวน > 0) แล้วค่อยเติม", true); return; }
  const part = makePart(src.name, src.prims, 1); if (!part) { setMsg("อ่านชิ้นงานจากงานนี้ไม่ได้", true); return; }
  let fd = designs.find((d) => d.name === src.name && d.part.area === part.area);
  if (!fd) { addDesign(src.name, part, 0, "เติมจากงาน: " + j.name); fd = designs[designs.length - 1]; }
  renderParts(); fillWith(fd);
}

async function fillWith(fd) {
  const act = designs.filter((d) => d === fd || d.qty > 0), o = { ...opts(), grid: 2, maxSheets: 30 }, bt = $("plFill"), tok = ++busyToken; bt.disabled = $("plRun").disabled = true; setMsg("กำลังวางชิ้นอื่นตามจำนวน แล้วเติม \"" + fd.name + "\" ให้เต็มแผ่น… (ราว 20 วินาที — หน้ายังใช้งานได้)");
  try {
    const fi = act.indexOf(fd), out = await runWorker("fillWith", { parts: act.map((d) => strip(d)), fi, opt: o }); if (tok !== busyToken) return;
    const parts = act.map((d, i) => ({ ...d.part, qty: out.qtys[i], _d: d })), res = out.res;
    fd.qty = parts[fi].qty; res.parts = parts; result = res; cur = 0; renderParts();
    setMsg("เติมแล้ว: " + parts.map((p) => `${p.name} ${p.qty} ชิ้น`).join(", "), !res.sheets.length);
  } catch (e) { if (tok !== busyToken) return; result = null; setMsg("ไม่สำเร็จ: " + e.message, true); }
  bt.disabled = $("plRun").disabled = false; renderResult();
}

async function run() {
  const act = designs.filter((d) => d.qty > 0);
  if (!act.length) { setMsg("ยังไม่มีชิ้นงานที่จำนวน > 0", true); return; }
  const o = opts(), bt = $("plRun"), tok = ++busyToken; bt.disabled = $("plFill").disabled = true; setMsg("กำลังคำนวณการวาง… (ชิ้นเยอะอาจใช้เวลาหลายวินาที — หน้ายังใช้งานได้)");
  try {
    const t0 = performance.now(), out = await runWorker("nest", { parts: act.map((d) => strip(d)), opt: o }); if (tok !== busyToken) return;
    result = out.res; result.parts = act.map((d, i) => ({ ...d.part, qty: out.qtys[i], _d: d })); cur = 0;
    setMsg(`คำนวณเสร็จใน ${((performance.now() - t0) / 1000).toFixed(1)} วินาที`);
  } catch (e) { if (tok !== busyToken) return; result = null; setMsg("จัดวางไม่สำเร็จ: " + e.message, true); }
  bt.disabled = $("plFill").disabled = false; renderResult();
}

function pathOf(loops) { return loops.map((l) => "M" + l.map((p) => p[0].toFixed(1) + " " + p[1].toFixed(1)).join("L") + "Z").join(""); }
function rotL(l, a) { const c = Math.cos((a * Math.PI) / 180), s = Math.sin((a * Math.PI) / 180); return l.map((p) => [c * p[0] - s * p[1], s * p[0] + c * p[1]]); }

function renderResult() {
  renderSaveBox();
  $("plSaveBox").hidden = !(result && result.sheets && result.sheets.length); // บันทึก/ส่งออก ต้องมีผังที่วางแล้วเท่านั้น
  const box = $("plOut");
  if (!result) { box.innerHTML = ""; return; }
  const r = result, o = r.opt, parts = r.parts;
  if (!r.sheets.length) { box.innerHTML = '<p class="hint warn">ไม่มีชิ้นใดวางลงแผ่นได้ (ชิ้นงานอาจใหญ่เกินพื้นที่ใช้ได้)</p>'; return; }
  const sh = r.sheets[cur] || r.sheets[0], total = parts.reduce((a, p) => a + p.qty, 0), placed = r.sheets.reduce((a, s) => a + s.placements.length, 0), last = r.sheets[r.sheets.length - 1];
  const fail = r.failed.length ? `<p class="hint warn">วางไม่ได้ ${r.failed.length} ชิ้น (ใหญ่เกินแผ่น หรือเกินจำนวนแผ่นสูงสุด)</p>` : "";
  const tabs = r.sheets.length > 1 ? `<div class="reqchips">${r.sheets.map((s, i) => `<button type="button" data-sh="${i}" aria-selected="${i === cur}">แผ่น ${s.index} (${s.placements.length})</button>`).join("")}</div>` : "";
  const W = o.sheetW, H = o.sheetH, sw = Math.max(W, H) / 700;
  const shapes = sh.placements.map((pl) => { const pt = parts[pl.part], ci = designs.indexOf(pt._d) % COLORS.length, loops = pt.loops.map((l) => rotL(l, pl.ang).map((p) => [p[0] + pl.dx, p[1] + pl.dy])); return `<path d="${pathOf(loops)}" fill="${COLORS[ci < 0 ? 0 : ci]}" fill-opacity=".55" fill-rule="evenodd" stroke="#1d3557" stroke-width="${sw}"/>`; }).join("");
  const svg = `<svg viewBox="-20 -20 ${H + 40} ${W + 40}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="ผังวางบนแผ่น (แนวตั้ง)" style="height:78vh;width:auto;max-width:100%;margin:0 auto"><g transform="matrix(0 -1 -1 0 ${H} ${W})"><rect x="0" y="0" width="${W}" height="${H}" fill="#fff" stroke="#222" stroke-width="${sw * 1.4}"/><rect x="${o.margin}" y="${o.margin}" width="${W - 2 * o.margin}" height="${H - 2 * o.margin}" fill="none" stroke="#c0392b" stroke-width="${sw}" stroke-dasharray="${sw * 6} ${sw * 4}"/>${shapes}${sh.usedLen < W - 1 ? `<line x1="${sh.usedLen}" y1="0" x2="${sh.usedLen}" y2="${H}" stroke="#2a9d8f" stroke-width="${sw}" stroke-dasharray="${sw * 3} ${sw * 3}"/>` : ""}</g></svg>`;
  const rows = parts.map((p) => { const n = r.sheets.reduce((a, s) => a + s.placements.filter((q) => parts[q.part] === p).length, 0); return `<tr><td><i class="plsw" style="background:${COLORS[designs.indexOf(p._d) % COLORS.length]}"></i>${esc(p.name)}</td><td>${n} / ${p.qty}</td></tr>`; }).join("");
  box.innerHTML = `${fail}${tabs}<div class="plsvg">${svg}</div>
  <div class="plstats"><div><b>${r.sheets.length}</b><span>แผ่นที่ใช้ (${fmt(W)}×${fmt(H)} มม.)</span></div><div><b>${fmt(r.util * 100, 1)}%</b><span>เนื้อชิ้นงานต่อพื้นที่แผ่นรวม</span></div><div><b>${fmt((1 - r.util) * 100, 1)}%</b><span>เศษรวม (รวมเศษที่เหลือเป็นแถบ)</span></div><div><b>${placed}/${total}</b><span>ชิ้นที่วางได้</span></div></div>
  <table class="pltab"><tr><th>แผ่น ${sh.index}</th><th></th></tr><tr><td>ชิ้นบนแผ่นนี้</td><td>${sh.placements.length}</td></tr><tr><td>ใช้ความยาว (เส้นประเขียว)</td><td>${fmt(sh.usedLen)} มม. จาก ${fmt(W)}</td></tr><tr><td>เนื้อชิ้นงาน ต่อพื้นที่แผ่นเต็ม</td><td>${fmt(sh.util * 100, 1)}%</td></tr><tr><td>เนื้อชิ้นงาน ต่อพื้นที่ส่วนที่ใช้</td><td>${fmt(sh.utilUsed * 100, 1)}%</td></tr><tr><td>เศษแถบที่เหลือ (ใช้ต่อได้)</td><td>${fmt(Math.max(0, sh.remnantLen))} × ${fmt(H)} มม.</td></tr></table>
  <table class="pltab"><tr><th>ชิ้นงาน</th><th>วางแล้ว / ต้องการ</th></tr>${rows}</table>${last !== sh && last.remnantLen > 0 ? `<p class="hint">แผ่นสุดท้ายเหลือแถบ ${fmt(last.remnantLen)} มม. ที่เก็บไว้ใช้งานต่อได้</p>` : ""}`;
  box.querySelectorAll("[data-sh]").forEach((b) => { b.onclick = () => { cur = +b.dataset.sh; renderResult(); }; });
}

const safeName = (s) => String(s || "plasma").replace(/[\\/:*?"<>|]/g, "_");
// ส่งออก DXF ทุกแผ่นของผังหนึ่ง: แนวตั้ง มีกรอบแผ่น+ออฟเซ็ต ไม่ใส่เลขลำดับ
async function exportResult(res, parts, name) {
  const c = await askChoice("ส่งออก DXF", "เลือกรูปแบบไฟล์", [{ v: "f", t: "มีกรอบแผ่น", pri: true }, { v: "n", t: "ไม่มีกรอบ (เฉพาะชิ้นงาน)" }, { v: "cancel", t: "ยกเลิก" }]);
  if (c === "cancel") return false;
  const frames = c === "f";
  res.sheets.forEach((_, i) => setTimeout(() => download(`${safeName(name)}${res.sheets.length > 1 ? "-แผ่น" + (i + 1) : ""}.dxf`, new Blob([exportDxf(res, parts, i, { frames, labels: false, vertical: true })], { type: "application/dxf" })), i * 400));
  return true;
}
function exportJob(j) {
  if (!j.result || !j.result.sheets.length) { setMsg("งานนี้ยังไม่มีผังที่วางแล้ว", true); return; }
  const ds = j.designs.map((x) => ({ name: x.name, part: makePart(x.name, x.prims, 1) })), parts = j.act.map((i, k) => ({ ...ds[i].part, qty: j.partQty[k] }));
  exportResult(j.result, parts, j.name).then((ok) => { if (ok) setMsg("ส่งออก DXF ของงาน \"" + j.name + "\" แล้ว"); });
}

// ───── บันทึก/เปิดงาน (เก็บในเครื่อง + ดาวน์โหลดเป็นไฟล์ได้) ─────
const JKEY = "rmc-plasma-jobs";
const readJobs = () => { try { return JSON.parse(localStorage.getItem(JKEY) || "[]"); } catch (e) { return []; } };
function snapshot(name, id) {
  const act = designs.map((d, i) => i).filter((i) => result && result.parts && result.parts.some((p) => p._d === designs[i]));
  return {
    v: 1, id: id || "j" + Date.now().toString(36), name, ts: Date.now(),
    set: { sw: num("plSW", 6096), sh: num("plSH", 1524), margin: num("plMargin", 6), gap: num("plGap", 5) },
    designs: designs.map((d) => ({ name: d.name, qty: d.qty, note: d.note, prims: d.part.prims })),
    act, partQty: result ? act.map((i) => result.parts.find((p) => p._d === designs[i]).qty) : [],
    result: result ? { opt: { ...result.opt }, sheets: result.sheets, failed: result.failed, partsArea: result.partsArea, sheetArea: result.sheetArea, util: result.util } : null,
  };
}
function restore(j) {
  designs = j.designs.map((x) => ({ id: ++uid, name: x.name, qty: x.qty, note: x.note || "", part: makePart(x.name, x.prims, 1) }));
  const s = j.set || {}; [["plSW", s.sw], ["plSH", s.sh], ["plMargin", s.margin], ["plGap", s.gap]].forEach(([id, v]) => { if (v != null) $(id).value = v; }); $("plSW").dispatchEvent(new Event("input"));
  result = null; cur = 0;
  if (j.result) { const parts = j.act.map((i, k) => ({ ...designs[i].part, qty: j.partQty[k], _d: designs[i] })); result = { ...j.result, parts }; }
  curJobId = j.id; editing = false; $("plJobName").value = j.name || ""; renderParts(); renderResult(); baseFp = fp(); setMsg("เปิดงานแล้ว (ดูอย่างเดียว): " + (j.name || "") + " — กดปุ่ม \"แก้ไข\" ด้านบนเพื่อแก้");
}
function jobSummary(j) {
  const tot = j.result ? j.result.sheets.reduce((s, sh) => s + sh.placements.length, 0) : 0;
  return j.result ? tot + " ชิ้น" : "ยังไม่ได้วาง";
}
function renderJobs() {
  const box = $("plJobs"), jobs = readJobs().sort((x, y) => y.ts - x.ts);
  const fillMode = editing || (!curJobId && designs.some((d) => d.qty > 0));
  const hint = fillMode ? "คลิกที่งาน = เอามาเติมช่องว่างที่เหลือบนแผ่น" : "คลิกที่งาน = เปิดดู";
  box.innerHTML = jobs.length ? `<p class="hint">${hint}</p>` + jobs.map((j) => {
    const mine = j.id === curJobId;
    return `<div class="plrow" data-j="${j.id}"${mine ? ' style="background:rgba(80,140,220,.22);border-left:4px solid #4f8fd8;padding-left:8px"' : ""}><div class="plnm"><b>${esc(j.name)}</b><small>${new Date(j.ts).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" })}<br>${esc(jobSummary(j))}${mine ? (editing ? " • ✎ กำลังแก้ไข" : " • ● เปิดอยู่") : ""}</small></div><button type="button" class="iconbtn" data-rm="${j.id}" aria-label="ลบงานนี้" title="ลบงานนี้">✕</button></div>`;
  }).join("") : '<p class="hint">ยังไม่มีงานที่บันทึก</p>';
  const job = (id) => readJobs().find((x) => x.id === id);
  box.querySelectorAll(".plrow[data-j]").forEach((row) => { row.style.cursor = "pointer"; row.onclick = (e) => { if (e.target.closest("button")) return; const j = job(row.dataset.j); if (!j || j.id === curJobId) return; if (fillMode) fillFromJob(j); else guardUnsaved().then((ok) => { if (ok) restore(j); }); }; });
  box.querySelectorAll("[data-ex]").forEach((x) => { x.onclick = () => { const j = job(x.dataset.ex); if (j) exportJob(j); }; });
  box.querySelectorAll("[data-rm]").forEach((x) => { x.onclick = () => { const j = job(x.dataset.rm); if (j && confirm("ลบงาน \"" + j.name + "\" ?")) { localStorage.setItem(JKEY, JSON.stringify(readJobs().filter((y) => y.id !== j.id))); if (curJobId === j.id) { curJobId = null; editing = false; } renderJobs(); renderParts(); } }; });
}
function startEdit() { if (!curJobId) return; editing = true; baseFp = fp(); renderParts(); renderResult(); setMsg("แก้ไขได้แล้ว — เสร็จแล้วกด \"บันทึกการแก้ไข\" หรือ \"ออก\" ด้านบน"); }
async function exitEdit() {
  if (!editing) return;
  if (isDirty()) {
    const jb = readJobs().find((x) => x.id === curJobId), c = await askChoice('งาน "' + (jb ? jb.name : "") + '" มีการแก้ไขที่ยังไม่ได้บันทึก', "ต้องการทำอย่างไรก่อนออก?", [{ v: "save", t: "บันทึกการแก้ไข", pri: true }, { v: "discard", t: "ไม่บันทึก (ทิ้งการแก้ไข)", danger: true }, { v: "cancel", t: "ยกเลิก (กลับไปแก้ต่อ)" }]);
    if (c === "cancel") return;
    if (c === "save") { await saveJob(); return; }
    if (jb) { restore(jb); return; }
  }
  editing = false; renderParts(); renderResult(); renderJobs(); setMsg("");
}
async function saveJob() {
  if (!designs.length) { setMsg("ยังไม่มีชิ้นงานให้บันทึก", true); return false; }
  if (!result || !result.sheets || !result.sheets.length) { setMsg("ยังไม่มีผังที่วางแล้ว — กดวางก่อนแล้วค่อยบันทึก", true); return false; }
  const name = $("plJobName").value.trim() || (designs[0].name + " " + new Date().toLocaleDateString("th-TH")), jobs = readJobs();
  const curJob = curJobId ? jobs.find((x) => x.id === curJobId) : null, same = jobs.find((x) => x.name === name && (!curJob || x.id !== curJob.id));
  let id = null, drop = null;
  if (curJob && curJob.name !== name) { // เปลี่ยนชื่องานที่บันทึกไว้
    const c = await askChoice("เปลี่ยนชื่องาน", 'เปลี่ยนชื่อ "' + curJob.name + '" เป็น "' + name + '" และบันทึกทับงานเดิม?' + (same ? ' (มีงานชื่อ "' + name + '" อยู่แล้ว จะถูกแทนที่)' : ""), [{ v: "over", t: "ทับงานเดิม (เปลี่ยนชื่อ)", pri: true }, { v: "new", t: "บันทึกเป็นงานใหม่" }, { v: "cancel", t: "ยกเลิก" }]);
    if (c === "cancel") return false;
    if (c === "over") { id = curJob.id; if (same) drop = same.id; }
    else if (same) { const c2 = await askChoice("ชื่อซ้ำ", 'มีงานชื่อ "' + name + '" อยู่แล้ว ทับหรือไม่?', [{ v: "ok", t: "ทับงานนั้น", danger: true }, { v: "cancel", t: "ยกเลิก" }]); if (c2 !== "ok") return false; drop = same.id; }
  } else if (curJob) id = curJob.id; // ชื่อเดิม = บันทึกทับตัวเอง
  else if (same) { const c = await askChoice("ชื่อซ้ำ", 'มีงานชื่อ "' + name + '" อยู่แล้ว ทับหรือไม่?', [{ v: "ok", t: "ทับงานเดิม", danger: true }, { v: "cancel", t: "ยกเลิก" }]); if (c !== "ok") return false; drop = same.id; }
  const j = snapshot(name, id), out = jobs.filter((x) => x.id !== j.id && x.id !== drop); out.push(j);
  try { localStorage.setItem(JKEY, JSON.stringify(out)); curJobId = j.id; editing = false; $("plJobName").value = name; baseFp = fp(); renderParts(); renderJobs(); setMsg("บันทึกงาน \"" + name + "\" แล้ว — ส่งออก DXF ได้ที่ปุ่ม \"ส่งออก DXF\" เหนือรายการงาน"); }
  catch (e) { setMsg("บันทึกไม่ได้ (พื้นที่เบราว์เซอร์เต็ม) — ใช้ปุ่มดาวน์โหลดเป็นไฟล์แทน", true); return false; }
  return true;
}

export function initPlasma() {
  if (started) return; started = true;
  $("plFile").onchange = (e) => { const fs = [...e.target.files]; e.target.value = ""; if (fs.length) loadFiles(fs); };
  $("plCancel").onclick = cancelCompute; $("plRun").onclick = run; $("plFill").onclick = fill;
  const syncPreset = () => { const k = num("plSW", 6096) + "x" + num("plSH", 1524), p = $("plPreset"); p.value = [...p.options].some((o) => o.value === k) ? k : ""; };
  $("plPreset").onchange = (e) => { if (!e.target.value) return; const [l, w] = e.target.value.split("x"); $("plSW").value = l; $("plSH").value = w; stale("เปลี่ยนขนาดแผ่น"); };
  ["plSW", "plSH"].forEach((id) => $(id).addEventListener("input", syncPreset)); syncPreset();
  $("plCfgBtn").onclick = () => { const s = $("plSettings"), show = s.hidden; s.hidden = !show; $("plCfgBtn").textContent = show ? "⚙ ซ่อนการตั้งค่า" : "⚙ ตั้งค่า (แสดง/ซ่อน)"; };
  ["plSW", "plSH", "plMargin", "plGap"].forEach((id) => { $(id).addEventListener("change", () => stale("เปลี่ยนค่าตั้ง")); });
  $("plSave").onclick = saveJob; $("plBarSave").onclick = saveJob; $("plBarEdit").onclick = startEdit; $("plBarExit").onclick = exitEdit; $("plBarExp").onclick = () => { if (!result || !result.sheets || !result.sheets.length) return; const jb = curJobId ? readJobs().find((x) => x.id === curJobId) : null; exportResult(result, result.parts, (jb && jb.name) || $("plJobName").value.trim() || designs[0].name).then((ok) => { if (ok) setMsg("ส่งออก DXF ของผังที่แสดงอยู่แล้ว"); }); }; renderJobs();
  $("plSaveFile").onclick = () => { if (!designs.length) { setMsg("ยังไม่มีชิ้นงานให้บันทึก", true); return; } const name = $("plJobName").value.trim() || designs[0].name, j = snapshot(name); download(name.replace(/[\\/:*?"<>|]/g, "_") + ".plasma.json", new Blob([JSON.stringify(j)], { type: "application/json" })); };
  $("plOpenFileBtn").onclick = () => $("plOpenFile").click();
  $("plOpenFile").onchange = async (e) => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; try { const j = JSON.parse(await f.text()); if (!j.designs) throw new Error("ไม่ใช่ไฟล์งานตัดพลาสม่า"); if (await guardUnsaved()) restore(j); } catch (err) { setMsg("เปิดไฟล์ไม่ได้: " + err.message, true); } };
  const clearAll = async () => { if (!(await guardUnsaved())) return; curJobId = null; editing = false; designs = []; result = null; $("plJobName").value = ""; $("plAuto").textContent = ""; renderParts(); renderResult(); setMsg(""); };
  $("plClear").onclick = clearAll; $("plClear2").onclick = clearAll;
  renderParts(); renderResult();
}
