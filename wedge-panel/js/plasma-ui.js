// © 2569 นุกูล ยอดเทียน — สร้างเพื่อบริษัท ร่วมมิตรคอนกรีต(บางเลน) จำกัด สงวนลิขสิทธิ์
// หน้าจอแท็บ "ตัดพลาสม่า": นำเข้า DXF → จัดวางบนแผ่น 5x20 ฟุต → ดูผัง/% ใช้งาน → ส่งออก DXF
import { parseDxf, makePart, rectPart, splitParts, scalePrims, nest, ANGLE_SETS, exportDxf, placedPrims } from "./plasma.js?v=20261224035130";
import { download } from "./pdf.js?v=20261224035130";
import { esc } from "./draw2d.js?v=20261224035130";

const $ = (id) => document.getElementById(id);
const COLORS = ["#4f8fd8", "#e08a3c", "#5fb37a", "#b36fc9", "#d65f6b", "#c9b43b", "#4bb5b5", "#8c8c99"];
let started = false, designs = [], result = null, cur = 0, uid = 0;

const num = (id, def) => { const v = parseFloat($(id).value); return Number.isFinite(v) ? v : def; };
const fmt = (v, d = 0) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const setMsg = (t, bad) => { const m = $("plMsg"); m.textContent = t || ""; m.className = bad ? "hint warn" : "hint"; };

function addDesign(name, part, qty, note) { designs.push({ id: ++uid, name, part, qty, note: note || "" }); }

async function loadFiles(files) {
  const sc = num("plUnit", 1), warns = [];
  for (const f of files) {
    try {
      const { prims, warns: w } = parseDxf(await f.text()); w.forEach((x) => warns.push(`${f.name}: ${x}`));
      if (!prims.length) { warns.push(`${f.name}: ไม่พบเส้นตัด (LINE/ARC/CIRCLE/POLYLINE)`); continue; }
      const base = f.name.replace(/\.dxf$/i, ""), sp = splitParts(scalePrims(prims, sc), { sheetW: num("plSW", 6096), sheetH: num("plSH", 1524), margin: num("plMargin", 6) });
      if (sp.open) warns.push(`${f.name}: มีเส้นไม่ปิดวง ${sp.open} สาย (ไม่นำมาจัดวาง) — ตรวจแบบให้เส้นต่อกันสนิท`);
      if (!sp.designs.length) { const p = makePart(base, prims, sc); if (p) addDesign(base, p, 1, "ไม่พบวงปิด ใช้กรอบสี่เหลี่ยมของแบบแทน"); continue; }
      sp.designs.forEach((d, i) => { const p = makePart(sp.designs.length > 1 ? `${base} #${i + 1}` : base, d.prims, 1); if (p) addDesign(p.name, p, d.qty, sp.frames ? `ไฟล์มีกรอบแผ่น ${sp.frames} เส้นและวางไว้แล้ว ${d.qty} ชิ้น — ตัดกรอบทิ้ง นับจำนวนเดิมให้` : ""); });
    } catch (e) { warns.push(`${f.name}: อ่านไม่ได้ (${e.message})`); }
  }
  result = null; renderParts(); renderResult(); setMsg(warns.join(" • "), warns.length > 0);
}

function renderParts() {
  const box = $("plParts");
  if (!designs.length) { box.innerHTML = '<p class="hint">ยังไม่มีชิ้นงาน — เลือกไฟล์ DXF หรือเพิ่มสี่เหลี่ยมด้านล่าง</p>'; return; }
  box.innerHTML = designs.map((d) => { const p = d.part, ci = designs.indexOf(d) % COLORS.length; return `<div class="plrow" data-id="${d.id}"><i class="plsw" style="background:${COLORS[ci]}"></i><div class="plnm"><b>${esc(d.name)}</b><small>${fmt(p.bbox.w, 1)} × ${fmt(p.bbox.h, 1)} มม. • เนื้อ ${fmt(p.area / 100, 1)} ตร.ซม.${p.open ? " • เส้นไม่ปิด " + p.open : ""}${d.note ? "<br>" + esc(d.note) : ""}</small></div><label>จำนวน<input type="number" min="0" step="1" value="${d.qty}" data-q="${d.id}"></label><button type="button" class="iconbtn" data-del="${d.id}" aria-label="ลบ">✕</button></div>`; }).join("");
  box.querySelectorAll("[data-q]").forEach((i) => { i.onchange = () => { const d = designs.find((x) => x.id == i.dataset.q); d.qty = Math.max(0, Math.floor(+i.value || 0)); i.value = d.qty; }; });
  box.querySelectorAll("[data-del]").forEach((b) => { b.onclick = () => { designs = designs.filter((x) => x.id != b.dataset.del); result = null; renderParts(); renderResult(); }; });
}

function opts() { const rot = $("plRot").value; return { sheetW: num("plSW", 6096), sheetH: num("plSH", 1524), margin: Math.max(0, num("plMargin", 6)), gap: Math.max(1, num("plGap", 6)), angles: ANGLE_SETS[rot] || ANGLE_SETS.r90, grid: +$("plQ").value || 2, timeMs: +$("plQ").dataset.t || 3000 }; }

function fill() {
  const act = designs.filter((d) => d.qty > 0 || designs.length === 1);
  if (!act.length) { setMsg("ยังไม่มีชิ้นงาน", true); return; }
  const o = { ...opts(), maxSheets: 1 }, bt = $("plFill"); bt.disabled = true; setMsg("กำลังหาจำนวนสูงสุดที่ใส่ลงแผ่นเดียว… (อาจใช้เวลาสักครู่)");
  setTimeout(() => {
    try {
      const base = act.map((d) => Math.max(1, d.qty)), mk = (k) => act.map((d, i) => ({ ...d.part, qty: base[i] * k, _d: d })), sheetA = o.sheetW * o.sheetH;
      let k, res, parts;
      if (act.length === 1) { parts = [{ ...act[0].part, qty: Math.ceil(sheetA / act[0].part.area) + 5, _d: act[0] }]; res = nest(parts, o); const n = res.sheets.length ? res.sheets[0].placements.length : 0; parts[0].qty = n; res.failed = []; }
      else {
        const per = act.reduce((a, d, i) => a + d.part.area * base[i], 0); let lo = 0, hi = Math.max(1, Math.floor(sheetA / per) + 1), best = null;
        while (lo < hi) { const mid = Math.ceil((lo + hi) / 2), ps = mk(mid), r = nest(ps, { ...o, timeMs: 1500 }); if (!r.failed.length) { lo = mid; best = { r, ps }; } else hi = mid - 1; }
        if (!best) { const ps = mk(1); best = { r: nest(ps, o), ps }; } res = best.r; parts = best.ps;
      }
      act.forEach((d, i) => { d.qty = parts[i].qty; }); res.parts = parts; result = res; cur = 0; renderParts();
      setMsg(res.sheets.length ? "วางเต็มแผ่นแล้ว: " + parts.map((p) => `${p.name} ${p.qty} ชิ้น`).join(", ") : "วางไม่ได้", !res.sheets.length);
    } catch (e) { result = null; setMsg("ไม่สำเร็จ: " + e.message, true); }
    bt.disabled = false; renderResult();
  }, 30);
}

function run() {
  const act = designs.filter((d) => d.qty > 0);
  if (!act.length) { setMsg("ยังไม่มีชิ้นงานที่จำนวน > 0", true); return; }
  const rot = $("plRot").value, o = { sheetW: num("plSW", 6096), sheetH: num("plSH", 1524), margin: Math.max(0, num("plMargin", 6)), gap: Math.max(1, num("plGap", 6)), angles: ANGLE_SETS[rot] || ANGLE_SETS.r90, grid: +$("plQ").value || 2, timeMs: +$("plQ").dataset.t || 3000 };
  const bt = $("plRun"); bt.disabled = true; setMsg("กำลังคำนวณการวาง… (ชิ้นเยอะอาจใช้เวลาหลายวินาที)");
  setTimeout(() => {
    try {
      const parts = act.map((d) => ({ ...d.part, qty: d.qty, _d: d }));
      const t0 = performance.now(); result = nest(parts, o); result.parts = parts; cur = 0;
      setMsg(`คำนวณเสร็จใน ${((performance.now() - t0) / 1000).toFixed(1)} วินาที`);
    } catch (e) { result = null; setMsg("จัดวางไม่สำเร็จ: " + e.message, true); }
    bt.disabled = false; renderResult();
  }, 30);
}

function pathOf(loops) { return loops.map((l) => "M" + l.map((p) => p[0].toFixed(1) + " " + p[1].toFixed(1)).join("L") + "Z").join(""); }
function rotL(l, a) { const c = Math.cos((a * Math.PI) / 180), s = Math.sin((a * Math.PI) / 180); return l.map((p) => [c * p[0] - s * p[1], s * p[0] + c * p[1]]); }

function renderResult() {
  const box = $("plOut"), exp = $("plExp"), expAll = $("plExpAll");
  if (!result) { box.innerHTML = ""; exp.disabled = expAll.disabled = true; return; }
  const r = result, o = r.opt, parts = r.parts; exp.disabled = expAll.disabled = !r.sheets.length;
  if (!r.sheets.length) { box.innerHTML = '<p class="hint warn">ไม่มีชิ้นใดวางลงแผ่นได้ (ชิ้นงานอาจใหญ่เกินพื้นที่ใช้ได้)</p>'; return; }
  const sh = r.sheets[cur] || r.sheets[0], total = parts.reduce((a, p) => a + p.qty, 0), placed = r.sheets.reduce((a, s) => a + s.placements.length, 0), last = r.sheets[r.sheets.length - 1];
  const fail = r.failed.length ? `<p class="hint warn">วางไม่ได้ ${r.failed.length} ชิ้น (ใหญ่เกินแผ่น หรือเกินจำนวนแผ่นสูงสุด)</p>` : "";
  const tabs = r.sheets.length > 1 ? `<div class="reqchips">${r.sheets.map((s, i) => `<button type="button" data-sh="${i}" aria-selected="${i === cur}">แผ่น ${s.index} (${s.placements.length})</button>`).join("")}</div>` : "";
  const W = o.sheetW, H = o.sheetH, sw = Math.max(W, H) / 700;
  const shapes = sh.placements.map((pl) => { const pt = parts[pl.part], ci = designs.indexOf(pt._d) % COLORS.length, loops = pt.loops.map((l) => rotL(l, pl.ang).map((p) => [p[0] + pl.dx, p[1] + pl.dy])); return `<path d="${pathOf(loops)}" fill="${COLORS[ci < 0 ? 0 : ci]}" fill-opacity=".55" fill-rule="evenodd" stroke="#1d3557" stroke-width="${sw}"/>`; }).join("");
  const svg = `<svg viewBox="-20 -20 ${W + 40} ${H + 40}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="ผังวางบนแผ่น"><g transform="translate(0 ${H}) scale(1 -1)"><rect x="0" y="0" width="${W}" height="${H}" fill="#fff" stroke="#222" stroke-width="${sw * 1.4}"/><rect x="${o.margin}" y="${o.margin}" width="${W - 2 * o.margin}" height="${H - 2 * o.margin}" fill="none" stroke="#c0392b" stroke-width="${sw}" stroke-dasharray="${sw * 6} ${sw * 4}"/>${shapes}${sh.usedLen < W - 1 ? `<line x1="${sh.usedLen}" y1="0" x2="${sh.usedLen}" y2="${H}" stroke="#2a9d8f" stroke-width="${sw}" stroke-dasharray="${sw * 3} ${sw * 3}"/>` : ""}</g></svg>`;
  const rows = parts.map((p) => { const n = r.sheets.reduce((a, s) => a + s.placements.filter((q) => parts[q.part] === p).length, 0); return `<tr><td><i class="plsw" style="background:${COLORS[designs.indexOf(p._d) % COLORS.length]}"></i>${esc(p.name)}</td><td>${n} / ${p.qty}</td></tr>`; }).join("");
  box.innerHTML = `${fail}${tabs}<div class="plsvg">${svg}</div>
  <div class="plstats"><div><b>${r.sheets.length}</b><span>แผ่นที่ใช้ (${fmt(W)}×${fmt(H)} มม.)</span></div><div><b>${fmt(r.util * 100, 1)}%</b><span>เนื้อชิ้นงานต่อพื้นที่แผ่นรวม</span></div><div><b>${fmt((1 - r.util) * 100, 1)}%</b><span>เศษรวม (รวมเศษที่เหลือเป็นแถบ)</span></div><div><b>${placed}/${total}</b><span>ชิ้นที่วางได้</span></div></div>
  <table class="pltab"><tr><th>แผ่น ${sh.index}</th><th></th></tr><tr><td>ชิ้นบนแผ่นนี้</td><td>${sh.placements.length}</td></tr><tr><td>ใช้ความยาว (เส้นประเขียว)</td><td>${fmt(sh.usedLen)} มม. จาก ${fmt(W)}</td></tr><tr><td>เนื้อชิ้นงาน ต่อพื้นที่แผ่นเต็ม</td><td>${fmt(sh.util * 100, 1)}%</td></tr><tr><td>เนื้อชิ้นงาน ต่อพื้นที่ส่วนที่ใช้</td><td>${fmt(sh.utilUsed * 100, 1)}%</td></tr><tr><td>เศษแถบที่เหลือ (ใช้ต่อได้)</td><td>${fmt(Math.max(0, sh.remnantLen))} × ${fmt(H)} มม.</td></tr></table>
  <table class="pltab"><tr><th>ชิ้นงาน</th><th>วางแล้ว / ต้องการ</th></tr>${rows}</table>${last !== sh && last.remnantLen > 0 ? `<p class="hint">แผ่นสุดท้ายเหลือแถบ ${fmt(last.remnantLen)} มม. ที่เก็บไว้ใช้งานต่อได้</p>` : ""}`;
  box.querySelectorAll("[data-sh]").forEach((b) => { b.onclick = () => { cur = +b.dataset.sh; renderResult(); }; });
}

function dxfName(i) { const base = (designs[0] ? designs[0].name : "plasma").replace(/[\\/:*?"<>|]/g, "_"); return `${base}-nest-แผ่น${i + 1}.dxf`; }
function expSheet(i) { download(dxfName(i), new Blob([exportDxf(result, result.parts, i, { frames: $("plFrames").checked, labels: $("plLabels").checked })], { type: "application/dxf" })); }

export function initPlasma() {
  if (started) return; started = true;
  $("plFile").onchange = (e) => { const fs = [...e.target.files]; e.target.value = ""; if (fs.length) loadFiles(fs); };
  $("plRectAdd").onclick = () => { const w = num("plRW", 0), h = num("plRH", 0), q = Math.max(1, Math.floor(num("plRQ", 1))); if (w <= 0 || h <= 0) { setMsg("กรอกกว้าง/ยาวของสี่เหลี่ยม", true); return; } const p = rectPart(w, h); addDesign(p.name, p, q); result = null; renderParts(); renderResult(); setMsg(""); };
  $("plRun").onclick = run; $("plFill").onclick = fill; $("plExp").onclick = () => { if (result && result.sheets[cur]) expSheet(cur); };
  $("plExpAll").onclick = () => { if (result) result.sheets.forEach((_, i) => setTimeout(() => expSheet(i), i * 400)); };
  $("plClear").onclick = () => { designs = []; result = null; renderParts(); renderResult(); setMsg(""); };
  renderParts(); renderResult();
}
