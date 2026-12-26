// © 2569 นุกูล ยอดเทียน — สร้างเพื่อบริษัท ร่วมมิตรคอนกรีต(บางเลน) จำกัด สงวนลิขสิทธิ์ ใช้ภายในบริษัทเท่านั้น ห้ามคัดลอกหรือเผยแพร่โดยไม่ได้รับอนุญาต
// หน้าจอแท็บ "แบบเสาเข็ม": ฟอร์ม → พรีวิวแบบ → ส่งออก PDF A4 (ไม่เก็บลงฐานข้อมูล จำร่างในเครื่อง)
import { planPile, autoSplit, m2, cwNorm, cwText } from "./pile-calc.js?v=20261226072819";
import { pileSheet } from "./pile-draw.js?v=20261226072819";
import { PILE_SECTIONS } from "./pile-data.js?v=20261226072819";
import { download } from "./pdf.js?v=20261226072819";
import { esc } from "./draw2d.js?v=20261226072819";
import { getSession, canEdit } from "./auth.js?v=20261226072819";
import { nextPileCode, savePileJob, listPileJobs, deleteProject, getProject, markRequestDrawn, newRequestData, createRequest, setRequestStatus, deleteRequest, updateRequest, reqSpecTxt, REQ_NEXT, REQ_BACK } from "./db.js?v=20261226072819";
import { db } from "./db.js?v=20261226072819";
import { structCalc, calcPage1, calcPage2, dividerPage, coverPage, sortPiles, pieceLensOf, exTxt, cwOpts } from "./pile-struct.js?v=20261226072819";
import { askList, parseRequest, parseExtras, TEMPLATE, blowSheet, jobLabel } from "./pile-req.js?v=20261226072819";

const $ = (id) => document.getElementById(id);
const DKEY = "wp-pile-draft", MKEY = "wp-mode";
const DB_SIZES = [10, 12, 16, 20, 25];
let extras = [], splits = [], started = false, queue = [], active = null, curJobId = null, curCode = null, curReq = null; // curReq = แถวคำขอในหน้าติดตามที่งานนี้มาจาก (บันทึกแบบแล้วเลื่อนสถานะเป็น drawn)

const num = (id) => { const v = parseFloat($(id).value); return v > 0 ? v : 0; };
const isMicro = () => !!($("pMicro") && $("pMicro").checked && radio("pt") !== "full");
const microN = () => Math.max(2, Math.min(30, Math.round(num("pL") / 1.5))); // ไมโครไพล์: จำนวนท่อน = ความยาวรวม ÷ 1.5
// จำนวนท่อนเริ่มต้นตามความยาวเสา: เกิน 14 ม. = 2 ท่อนต่อเชื่อม • 14 ม. ลงมา = ท่อนเดี่ยว (ยกเว้นผู้ใช้เลือกจำนวนท่อนเองแล้ว หรือเป็นไมโครไพล์)
let pnManual = false;
const autoPieces = () => { if (pnManual || isMicro() || radio("pt") === "full") return; const L = parseFloat($("pL").value) || 0, mx = (PILE_SECTIONS[$("psec").value] || {}).maxL || 14, want = String(Math.min(4, Math.max(1, Math.ceil(L / mx - 1e-9)))); if ($("pnS").value !== want) $("pnS").value = want; };
const pnVal = () => (isMicro() ? microN() : Math.min(4, Math.max(1, +$("pnS").value || 1)));
const radio = (n) => (document.querySelector(`input[name="${n}"]:checked`) || {}).value;

function read() {
  const full = radio("pt") === "full", pieces = pnVal();
  const sp = isMicro() ? Array(pieces).fill(1.5) : splits.slice(0, pieces).map((v) => (parseFloat(v) > 0 ? parseFloat(v) : 0));
  return {
    section: $("psec").value, wires: $("pWires") ? $("pWires").value : "", full, L: num("pL"), pieces, joint: full || pieces >= 2, // 2 ท่อนขึ้นไป = มีหัวต่อ, ท่อนเดี่ยว = ไม่มีหัวต่อ (แบบเต็มแสดงหัวต่อ)
   
    split: pieces >= 2 && sp.length === pieces && sp.every((v) => v > 0) ? sp : null,
    extras: extras.map((e) => ({ ...e })),
    shoulder: $("psh").checked ? num("pshAt") : 0,
    cw: $("psh").checked && $("pcwOn").checked ? cwNorm({ t4: num("pcw4t"), b4: num("pcw4b"), t5: num("pcw5t"), b5: num("pcw5b") }) : null,
    blow: { W: num("pW"), Qa: num("pQa"), H: num("pH"), W2: num("pW2"), H2: num("pH2") },
    project: { pj: $("ppj").value.trim(), ow: $("pow").value.trim(), lo: $("plo").value.trim() },
    _raw: { micro: isMicro(), splits: splits.slice(0, pieces), shOn: $("psh").checked, shAt: $("pshAt").value, pt: radio("pt"), pn: String(pnVal()) },
  };
}

// ความยาวแต่ละท่อนตามที่ใส่เอง หรือแบ่งอัตโนมัติ (ใช้แสดงในตัวเลือกท่อน และหาท่อนสั้นที่สุด)
function pieceLens() {
  const n = pnVal(); if (n < 2) return [num("pL")]; if (isMicro()) return Array(n).fill(1.5);
  const sp = splits.slice(0, n).map((v) => parseFloat(v)), L = num("pL");
  return sp.length === n && sp.every((v) => v > 0) ? sp : L ? autoSplit(L, n) : Array(n).fill(0);
}
const shortestIdx = (lens) => lens.reduce((bi, v, i) => (v > 0 && (lens[bi] <= 0 || v < lens[bi]) ? i : bi), 0) + 1;

function renderExtras() {
  const box = $("pxs"); box.innerHTML = "";
  extras.forEach((e, i) => {
    const multi = pnVal() > 1, showSel = multi, lens = pieceLens(), sIdx = shortestIdx(lens); // ท่อนเดี่ยว: ไม่ต้องเลือก • ระบุความยาวสั้นกว่าเสา: ท่อนบนเสมอ • ไม่ระบุ(เต็มท่อน): เลือกท่อนบน/ทุกท่อน
    if (!multi) e.pieces = 0;
    const d = document.createElement("div"); d.className = "pxrow" + (showSel ? "" : " nosel");
    d.innerHTML = `<div><label>ขนาด</label><select>${DB_SIZES.map((s) => `<option value="${s}" ${s === e.d ? "selected" : ""}>DB${s}</option>`).join("")}</select></div><div><label>ยาว (ม.)</label><input type="number" step="0.01" min="0" value="${e.len || ""}" placeholder="เต็มท่อน"></div><div><label>จำนวน (เส้น)</label><input type="number" step="1" min="1" max="8" value="${e.n || ""}"></div>${showSel ? `<div><label>ใช้กับท่อน</label><select class="xp" ${e.pieces === -1 ? "disabled" : ""}>${lens.map((l, q) => `<option value="${q + 1}" ${e.pieces !== -1 && (e.pieces > 0 ? e.pieces : sIdx) === q + 1 ? "selected" : ""}>ท่อนที่ ${q + 1}${l ? ` (${m2(l)} ม.)` : ""}</option>`).join("")}</select></div>` : ""}<button type="button" class="iconbtn" aria-label="ลบเหล็กเสริมนี้">✕</button>${multi && !(e.len > 0) ? `<label class="pxall"><input type="checkbox" ${e.pieces === -1 ? "checked" : ""}> เหล็กเต็มความยาวเสา (ขึ้นเต็มทั้ง ${pnVal()} ท่อน)</label>` : ""}`;
    const [sel, xp] = d.querySelectorAll("select"), [len, n] = d.querySelectorAll("input");
    const ck = d.querySelector(".pxall input");
    if (ck) ck.onchange = () => { e.pieces = ck.checked ? -1 : 0; renderExtras(); render(); };
    if (xp) xp.onchange = () => { e.pieces = +xp.value; render(); };
    sel.onchange = () => { e.d = +sel.value; render(); };
    len.oninput = () => { const had = e.len > 0; e.len = parseFloat(len.value) || 0; let ch = (e.len > 0) !== had;
      if (e.len > 0 && e.pieces === -1) { e.pieces = 0; ch = true; } // ระบุความยาวแล้ว = ไม่ใช่เหล็กเต็มเสา
      if (ch) { renderExtras(); const nl = $("pxs").querySelectorAll(".pxrow")[extras.indexOf(e)]?.querySelectorAll("input[type=number]")[0]; if (nl) { nl.focus(); try { nl.setSelectionRange(nl.value.length, nl.value.length); } catch (er) {} } } render(); };
    n.oninput = () => { e.n = Math.floor(+n.value) || 0; render(); };
    d.querySelector("button").onclick = () => { extras.splice(i, 1); renderExtras(); render(); };
    box.appendChild(d);
  });
}

function syncUi() {
  const full = radio("pt") === "full", two = pnVal() === 2;
  const mc = isMicro(); $("pmBox").hidden = full; $("pLbox").hidden = full; $("pnBox").hidden = full || mc; $("plSplit").hidden = full || mc || pnVal() < 2;
  if ($("pmHint")) { const L0 = num("pL"), n0 = Math.round(L0 / 1.5), ok = L0 > 0 && Math.abs(n0 * 1.5 - L0) < 1e-6; $("pmHint").style.color = mc && L0 > 0 && !ok ? "#c00000" : ""; $("pmHint").textContent = !mc ? "ติ๊กเมื่อเสาเป็นท่อนสั้นละ 1.5 ม. ต่อกัน (ความยาวรวมต้องหาร 1.5 ลงตัว)" : !(L0 > 0) ? "ใส่ความยาวรวม" : ok ? `${L0} ม. = ${n0} ท่อน × 1.5 ม.` : `${L0} ม. หาร 1.5 ไม่ลงตัว — ใกล้สุด ${Math.max(3, Math.floor(L0 / 1.5) * 1.5)} หรือ ${Math.ceil(L0 / 1.5) * 1.5} ม.`; } renderSplitRows(); $("pjHint").textContent = full ? "" : (pnVal() >= 2 ? "เสา 2 ท่อนขึ้นไป มีหัวต่อเชื่อม (แผ่นเหล็กและเหล็กเดือย) ทุกรอยต่อ" : "ท่อนเดี่ยว ไม่มีหัวต่อเชื่อม");
  const sc = PILE_SECTIONS[$("psec").value], noSh = !(sc && sc.shoulder); if (noSh) $("psh").checked = false; $("pshBox").hidden = full || noSh; // บ่ามีเฉพาะหน้าตัดที่มีแบบบ่า
  $("pxBox").hidden = full || (sc && sc.extras === false); $("pshAtBox").hidden = !$("psh").checked || full || noSh; $("pcwBox").hidden = !$("psh").checked || full || noSh; $("pcwFields").hidden = !$("pcwOn").checked;
  if (mc) $("pxBox").hidden = true; // ไมโครไพล์ (ท่อนสั้น 1.5 ม.) ไม่มีเหล็กเสริมพิเศษ • เสาโรงงานใส่ได้เหมือน มอก.
  if ($("pwBox")) { const hasW = !!(sc && sc.rules.some((x) => x.wires)); $("pwBox").hidden = full || !hasW; if (!hasW) $("pWires").value = ""; } // I-15 โรงงาน: เลือกลวด 3 หรือ 4 เส้น
  const L = num("pL");
}

// ช่องความยาวแต่ละท่อน (ว่าง = แบ่งอัตโนมัติ) สร้างตามจำนวนท่อน ค่าอัตโนมัติแสดงเป็น placeholder
function renderSplitRows() {
  const n = pnVal(), box = $("plRows"), L = num("pL"), auto = n >= 2 && L ? autoSplit(L, n) : [];
  if (box.dataset.n !== String(n)) {
    box.dataset.n = String(n); box.innerHTML = "";
    for (let i = 0; i < n; i++) {
      const d = document.createElement("div"); d.className = "splr";
      d.innerHTML = `<label>ท่อนที่ ${i + 1}${i === 0 ? " (บน)" : i === n - 1 ? " (ล่าง)" : ""} (ม.)</label><input type="number" step="0.01" min="0" value="${splits[i] || ""}">`;
      const inp = d.querySelector("input"); inp.oninput = () => { splits[i] = inp.value; renderExtras(); sched(); };
      box.appendChild(d);
    }
  }
  [...box.querySelectorAll("input")].forEach((inp, i) => { inp.placeholder = auto[i] ? m2(auto[i]) : ""; });
}

let tmr; const sched = () => { clearTimeout(tmr); tmr = setTimeout(render, 150); };
// แท็บสลับ "แบบเสา / ใบ blow": ดูใบ blow บนหน้าจอได้เลย (มีเมื่อใส่ตุ้ม Qa ยก ครบ • ตุ้ม 2 ตัว = 2 ใบ)
let pView = "draw";
function renderViewTabs(inp) {
  const tabs = $("pViewTabs"), bx = $("pileBlow");
  const bl = !inp.section || inp.full || !(inp.L > 0) ? [] : blowItems(inp).filter((b) => b.W > 0 && b.H > 0 && b.Qa > 0);
  tabs.hidden = !bl.length; $("pTabB2").hidden = bl.length < 2; $("pTabB1").textContent = bl.length > 1 ? "ใบ blow ตุ้มที่ 1" : "ใบ blow";
  if (!bl.length || (pView === "blow2" && bl.length < 2)) pView = bl.length ? "blow1" : "draw";
  tabs.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", b.dataset.v === pView ? "true" : "false"));
  const drawing = pView === "draw";
  $("pileSheet").hidden = !drawing; bx.hidden = drawing;
  if (!drawing) {
    const bi = bl[pView === "blow2" ? 1 : 0];
    bx.innerHTML = '<div class="blz">' + blowSheet(bi, secName(inp.section), inp.project, pieceLensOf(inp)) + "</div>";
    const z = Math.min(1, Math.max(0.3, (bx.clientWidth - 12) / 794)), el = bx.firstChild; el.style.zoom = String(z);
  }
}
function render() {
  syncUi();
  const inp = read();
  if (!inp.section) { // ยังไม่เลือกหน้าตัดเสา (เช่นเริ่มงานใหม่) ไม่แสดงแบบ
    $("pileSheet").innerHTML = ""; $("pileWarn").innerHTML = '<div class="al w">เลือกหน้าตัดเสาและใส่ความยาว เพื่อเขียนแบบ</div>';
    $("bPilePdf").disabled = true; $("bPileDraw").disabled = true; $("bPileBook").disabled = true;
    try { localStorage.setItem(DKEY, JSON.stringify({ ...inp, _job: curJobId })); } catch (e) {}
    pView = "draw"; renderViewTabs(inp);
    return;
  }
  const plan = planPile(inp);
  $("pileSheet").innerHTML = pileSheet(plan);
  const empty = !inp.full && !inp.L;
  $("pileWarn").innerHTML = empty ? '<div class="al w">ใส่ความยาวเสา (ม.) เพื่อเขียนแบบ</div>' : plan.warn.map((w) => `<div class="al w">${esc(w)}</div>`).join("");
  $("bPilePdf").disabled = empty; $("bPileDraw").disabled = empty; $("bPileBook").disabled = empty;
  try { localStorage.setItem(DKEY, JSON.stringify({ ...inp, _job: curJobId })); } catch (e) {}
  renderViewTabs(inp);
}

// ตรา: html2canvas วาดรูปที่อ้างไฟล์ใน SVG ไม่ได้ ต้องฝังเป็น data URL ตอนส่งออก PDF
let logoCache = null;
async function logoData() {
  if (logoCache) return logoCache;
  try {
    const blob = await (await fetch("assets/logo.png")).blob();
    logoCache = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(blob); });
  } catch (e) { logoCache = "assets/logo.png"; }
  return logoCache;
}
async function addPage(doc, html, first, portrait, rotate) {
  const host = document.createElement("div");
  host.style.cssText = "position:absolute;left:-12000px;top:0;background:#fff;" + (portrait ? "width:794px;height:1123px" : "width:1188px;height:840px");
  host.innerHTML = html; document.body.appendChild(host);
  let cv = await window.html2canvas(host, { scale: 3, backgroundColor: "#ffffff", useCORS: true });
  host.remove();
  if (rotate) { const rc = document.createElement("canvas"); rc.width = cv.height; rc.height = cv.width; const cx = rc.getContext("2d"); cx.translate(0, rc.height); cx.rotate(-Math.PI / 2); cx.drawImage(cv, 0, 0); cv = rc; } // แบบแนวนอนหมุนทวนเข็ม 90° ให้เต็มหน้า A4 แนวตั้ง
  const por = portrait || rotate;
  if (!first) doc.addPage("a4", por ? "portrait" : "landscape");
  doc.addImage(cv.toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, por ? 595.28 : 841.89, por ? 841.89 : 595.28);
}
const secName = (k) => { const s = PILE_SECTIONS[k]; return (s.menu || s.label) + (s.fac ? " โรงงาน" : " มอก."); };
const blowItem = (inp) => ({ section: inp.section, L: inp.L, W: inp.blow.W, Qa: inp.blow.Qa, H: inp.blow.H, ex: exTxt(inp).trim(), fac: !!PILE_SECTIONS[inp.section].fac });
// เสาต้นเดียวกันตอกด้วยตุ้ม 2 ตัว (ปั่นจั่น 2 ตัว): ใบ blow แยก 2 ใบ ใช้รายการคำนวณและแบบชุดเดียวกัน
const blowItems = (inp) => { const b = inp.blow, base = blowItem(inp), two = b.W2 > 0 && b.H2 > 0; return [{ ...base, rig: two ? "1" : "" }, ...(two ? [{ ...base, W: b.W2, H: b.H2, rig: "2" }] : [])]; };

// ---- วางข้อความคำขอ → รายการเสา → PDF ทั้งชุด ----
function pileInputOf(p, project) {
  return { section: p.section, wires: p.wires || "", full: false, L: p.L, pieces: p.pieces, joint: p.pieces >= 2, split: p.split, extras: (p.extras || []).map((e) => ({ ...e })), shoulder: p.shoulder || 0, cw: p.cw || null, project, blow: { W: p.W, Qa: p.Qa, H: p.H, W2: p.W2, H2: p.H2 } };
}
function loadPile(p, project) {
  const mic = p.pieces > 1 && Array.isArray(p.split) && p.split.length === p.pieces && p.split.every((v) => Math.abs(v - 1.5) < 1e-9); if ($("pMicro")) $("pMicro").checked = mic;
  pnManual = true; $("psec").value = p.section; $("pL").value = p.L; $("pnS").value = mic ? "1" : String(Math.min(4, p.pieces)); if ($("pWires")) $("pWires").value = p.wires ? String(p.wires) : "";
  const pt = document.querySelector('input[name="pt"][value="len"]'); if (pt) pt.checked = true;
  splits = p.split ? p.split.map(String) : []; extras = (p.extras || []).map((e) => ({ d: +e.d || 12, n: +e.n || 4, len: +e.len || 0, pieces: +e.pieces || 0 })); active = p;
  $("psh").checked = (p.shoulder || 0) > 0; $("pshAt").value = p.shoulder > 0 ? p.shoulder : ""; { const c = cwNorm(p.cw); $("pcwOn").checked = !!c; $("pcw4t").value = c ? c.t4 : ""; $("pcw4b").value = c ? c.b4 : ""; $("pcw5t").value = c ? c.t5 : ""; $("pcw5b").value = c ? c.b5 : ""; }
  $("pW").value = p.W || ""; $("pQa").value = p.Qa || ""; $("pH").value = p.H || ""; $("pW2").value = p.W2 || ""; $("pH2").value = p.H2 || ""; $("pRig2").hidden = !(p.W2 > 0 || p.H2 > 0); $("pRig2Add").hidden = !$("pRig2").hidden;
  $("ppj").value = project.pj; $("pow").value = project.ow; $("plo").value = project.lo;
  $("plRows").dataset.n = ""; renderExtras(); render();
}
// งานที่ยังไม่บันทึก: อ่านข้อความใหม่ได้เลย ไม่ถาม • งานที่บันทึกแล้วและมีการแก้ไข: ถามก่อน (บันทึก/ทิ้ง/ยกเลิก) แล้วยังเป็นงานเดิม แก้แล้วกด บันทึกการแก้ไข ได้
async function readReq() { const r = parseRequest($("preq").value, PILE_SECTIONS); if (!(await guardUnsaved())) return; showQueue(r); jmsg(curJobId ? "อ่านข้อความใหม่แล้ว กดบันทึกการแก้ไขเพื่อเก็บทับงานเดิม" : ""); }

// รายการคำขอจากหน้า "ติดตามรายการคำนวณเสาเข็ม" (อ่านอย่างเดียว ไม่แก้สถานะในระบบนั้น)
async function loadTracker() {
  const msg = $("preqMsg"), box = $("preqList"); msg.textContent = "กำลังดึงรายการขอ…"; box.innerHTML = "";
  try {
    const { data, error } = await db().from("pile_calc_requests").select("id,data,updated_at").order("updated_at", { ascending: false }).limit(60);
    if (error) throw error;
    const rows = (data || []).filter((x) => x.data && x.data.status === "received" && Array.isArray(x.data.items)).map((x) => ({ ...x.data, _rowId: x.id }));
    msg.textContent = rows.length ? "คำขอที่ยังไม่ได้เขียนแบบ " + rows.length + " งาน กดเลือกงาน" : "ไม่มีคำขอที่รอเขียนแบบ";
    rows.forEach((r) => {
      const b = document.createElement("button"); b.type = "button"; b.style.cssText = "display:block;width:100%;text-align:left;margin:3px 0";
      b.textContent = (r.code ? r.code + " " : "") + (r.project || "(ไม่มีชื่อโครงการ)") + " — " + r.items.length + " รายการ";
      b.onclick = () => pickRequest(r); box.appendChild(b);
    });
  } catch (e) { msg.textContent = "ดึงรายการขอไม่สำเร็จ: " + (e.message || e); }
}
// เลือกคำขอมาเขียนแบบ (ใช้ทั้งปุ่ม "ดึงจากรายการขอ" และแท็บ "คำขอ")
async function pickRequest(r) {
  if (!(await guardUnsaved())) return;
  setMode("pile");
  curJobId = null; curCode = r.code ? String(r.code).replace(/^RMC_/, "") : null; curReq = r._rowId || null; lastSaved = ""; showQueue(fromTracker(r)); jmsg("");
}
// ---- แท็บ "คำขอ": ดูว่ามีคำขอไหนเข้ามา อันไหนยังไม่ได้เขียนแบบ (อ่านอย่างเดียว) ----
const REQ_ST = { received: "รอเขียนแบบ", drawn: "เขียนแบบเสร็จ รอส่ง PDF ให้ สย.", sent: "ส่ง PDF ให้ สย. แล้ว รอเอกสารตัวจริง", pdf_back: "ส่ง PDF ให้ สย. แล้ว (ได้ PDF กลับ)", revise: "ส่ง PDF ให้ สย. แล้ว (ส่งแก้)", pdf_ok: "ส่ง PDF ให้ สย. แล้ว (ตรวจผ่าน)", original: "ได้เอกสารตัวจริง (จบงาน)", cancel: "ยกเลิก" };
const REQ_GROUPS = [["received", "รอเขียนแบบ", ["received"]], ["drawn", "รอส่ง PDF ให้ สย.", ["drawn"]], ["sy", "ส่ง สย. แล้ว", ["sent", "pdf_back", "revise", "pdf_ok"]], ["done", "จบงาน", ["original"]], ["cancel", "ยกเลิก", ["cancel"]], ["all", "ทั้งหมด", null]];
let reqRows = [], reqFilter = "received", reqJobs = new Map();
async function loadReqTab() {
  const msg = $("reqMsg"); msg.textContent = "กำลังโหลดคำขอ…";
  try {
    const { data, error } = await db().from("pile_calc_requests").select("id,data,updated_at").order("updated_at", { ascending: false }).limit(300);
    if (error) throw error;
    reqRows = (data || []).filter((x) => x.data && Array.isArray(x.data.items)).map((x) => ({ ...x.data, _rowId: x.id, _upd: x.updated_at }));
    try { reqJobs = new Map((await listPileJobs(200)).filter((j) => j.data && j.data.req).map((j) => [j.data.req, j.id])); } catch (e) { reqJobs = new Map(); }
    renderReqTab();
  } catch (e) { msg.textContent = "โหลดคำขอไม่สำเร็จ: " + (e.message || e); }
}
function reqItemTxt(i, r) {
  const hammer = i.hammer || (r && r.hammer) || "", drop = i.drop || (r && r.drop) || "", blow = [hammer ? "ตุ้ม " + hammer : "", i.qa ? "Qa " + i.qa : "", drop ? "ยก " + drop : ""].filter(Boolean);
  return reqSpecTxt([i]) + (blow.length ? " • " + blow.join(" ") : " • ไม่มีค่าใบ blow");
}
// บรรทัดล่าสุดของประวัติ: "เปลี่ยนเป็น … โดย … เมื่อ …" (ไม่แสดงถ้ามีแค่ขั้นรับคำขอ)
function reqLast(r) {
  const h = Array.isArray(r.history) ? r.history : [], l = h[h.length - 1];
  if (!l || h.length < 2) return "";
  const t = +l.t ? new Date(+l.t).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
  return '<div class="rs">' + esc("ล่าสุด: " + (l.note || REQ_ST[l.status] || l.status) + (l.by ? " • โดย " + l.by : "") + (t ? " • " + t : "")) + "</div>";
}
// ลบคำขอถาวร: ถามยืนยันชัดเจนก่อน (กู้คืนไม่ได้ ไม่แจ้งเทเลแกรม) งานเขียนแบบที่บันทึกไว้ไม่ถูกลบ
async function reqDelete(r) {
  const name = (r.code ? r.code + " " : "") + (r.project || "(ไม่มีชื่อโครงการ)").slice(0, 60);
  if (!window.confirm('ลบคำขอนี้ถาวร?\n\n"' + name + '"\nสถานะ: ' + (REQ_ST[r.status] || r.status) + "\n\nลบแล้วกู้คืนไม่ได้ และหายจากรายการคำขอ (ไม่แจ้งเทเลแกรม)\nงานเขียนแบบที่บันทึกไว้ในโปรแกรมไม่ถูกลบ")) return;
  $("reqMsg").textContent = "กำลังลบ…";
  try { await deleteRequest(r._rowId); await loadReqTab(); $("reqMsg").textContent = 'ลบคำขอ "' + name + '" แล้ว'; }
  catch (e) { $("reqMsg").textContent = "ลบไม่สำเร็จ: " + (e.message || e); }
}
// เปลี่ยนสถานะคำขอ (ถามยืนยันก่อนเสมอ เพราะส่งแจ้งเตือนเทเลแกรมเข้ากลุ่มด้วย)
async function reqChange(r, status, note, notify) {
  const name = (r.code ? r.code + " " : "") + (r.project || "").slice(0, 50);
  if (!window.confirm((notify ? "" : "(ไม่แจ้งเตือนเทเลแกรม)\n") + 'เปลี่ยนสถานะ\n"' + name + '"\nเป็น "' + (REQ_ST[status] || status) + '" ใช่ไหม?' + (notify ? "\n\nจะแจ้งเตือนเข้ากลุ่มเทเลแกรมด้วย" : ""))) return;
  $("reqMsg").textContent = "กำลังเปลี่ยนสถานะ…";
  try { await setRequestStatus(r._rowId, status, (getSession() || {}).name, { note, notify }); await loadReqTab(); $("reqMsg").textContent = 'เปลี่ยนสถานะเป็น "' + (REQ_ST[status] || status) + '" แล้ว'; }
  catch (e) { $("reqMsg").textContent = "เปลี่ยนสถานะไม่สำเร็จ: " + (e.message || e); }
}
function renderReqTab() {
  const cnt = (g) => reqRows.filter((r) => !g[2] || g[2].includes(r.status)).length, wait = reqRows.filter((r) => r.status === "received").length;
  $("reqBadge").hidden = !wait; $("reqBadge").textContent = String(wait);
  $("reqChips").innerHTML = "";
  REQ_GROUPS.forEach((g) => { const b = document.createElement("button"); b.type = "button"; b.setAttribute("aria-selected", reqFilter === g[0] ? "true" : "false"); b.textContent = g[1] + " (" + cnt(g) + ")"; b.onclick = () => { reqFilter = g[0]; renderReqTab(); }; $("reqChips").appendChild(b); });
  const grp = REQ_GROUPS.find((g) => g[0] === reqFilter) || REQ_GROUPS[0];
  let rows = reqRows.filter((r) => !grp[2] || grp[2].includes(r.status));
  const when = (r) => (r.history && r.history[0] && +r.history[0].t) || Date.parse(r._upd) || 0;
  rows = grp[0] === "received" ? rows.sort((a, b) => when(a) - when(b)) : rows; // รอเขียนแบบ: เก่าสุดขึ้นก่อน (ค้างนานสุด)
  $("reqMsg").textContent = grp[0] === "received" ? (rows.length ? "คำขอที่ยังไม่ได้เขียนแบบ " + rows.length + " งาน (เรียงจากค้างนานสุด)" : "ไม่มีคำขอที่รอเขียนแบบ") : rows.length + " งาน";
  const box = $("reqList"); box.innerHTML = "";
  rows.forEach((r) => {
    const d = document.createElement("div"); d.className = "reqrow";
    const t = when(r), dt = t ? new Date(t).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" }) : "", items = r.items.map((x, k) => '<div class="rs' + (k ? " rit" : "") + '">' + (k ? "" : '<span class="rk">เสา</span>') + '<span class="rv">' + (r.items.length > 1 ? (k + 1) + ". " : "") + esc(reqItemTxt(x, r)) + "</span></div>").join("");
    const kv = (k, v, strong) => '<div class="rs"><span class="rk">' + k + '</span>' + (v ? (strong ? '<b class="rv">' + esc(v) + "</b>" : '<span class="rv">' + esc(v) + "</span>") : '<span class="rv none">-</span>') + "</div>";
    d.innerHTML = '<div class="rmain"><div class="rs rhead"><span class="rst' + (r.status === "received" ? " wait" : "") + '">' + esc(REQ_ST[r.status] || r.status || "-") + "</span>" + esc([r.code, r.requester ? "ผู้ขอ: " + r.requester : "", dt].filter(Boolean).join(" • ")) + "</div>" + kv("โครงการ", r.project || "(ไม่มีชื่อโครงการ)", true) + kv("เจ้าของโครงการ", r.owner) + kv("สถานที่", r.location) + items + reqLast(r) + "</div>";
    const jid = reqJobs.get(r._rowId), acts = document.createElement("div"); acts.className = "ract";
    const mk = (txt, fn, pri) => { const x = document.createElement("button"); x.type = "button"; if (pri) x.className = "pri"; x.textContent = txt; x.onclick = fn; acts.appendChild(x); return x; };
    if (r.status === "received") mk("เขียนแบบ", () => pickRequest(r), true);
    if (REQ_NEXT[r.status]) mk(REQ_NEXT[r.status] === "sent" ? "ส่ง PDF ให้ สย. แล้ว" : "ได้เอกสารตัวจริง (จบงาน)", () => reqChange(r, REQ_NEXT[r.status], REQ_NEXT[r.status] === "sent" ? "ส่ง PDF ให้ สย." : "ได้เอกสารตัวจริงแล้ว", true), true);
    mk("แก้ไข", () => nrOpenEdit(r));
    if (jid && r.status !== "received") mk("เปิดงานที่เขียนแล้ว", async () => { if (!(await guardUnsaved())) return; openJob(jid); });
    if (r.status !== "cancel" && r.status !== "original") mk("ยกเลิก", () => reqChange(r, "cancel", "ยกเลิกคำขอ", true));
    if (REQ_BACK[r.status]) mk(r.status === "cancel" ? "กู้คืน" : "ย้อนสถานะ", () => reqChange(r, REQ_BACK[r.status], r.status === "cancel" ? "กู้คืนคำขอ" : "ย้อนสถานะ", false));
    { const x = mk("ลบ", () => reqDelete(r), false); x.classList.add("danger"); } // ลบถาวร: ทุกคนที่มีสิทธิ์ใช้โปรแกรมนี้ (ต้องล็อกอิน) มีกล่องยืนยันก่อนเสมอ
    d.appendChild(acts);
    box.appendChild(d);
  });
}
// ---- ฟอร์ม "กรอกคำขอใหม่" ในแท็บคำขอ: สร้างแถวใหม่ในตาราง pile_calc_requests (รูปแบบเดียวกับที่หน้าติดตามสร้าง) ----
let nrItems = [];
const nrNew = () => ({ sec: "", L: "", qty: "1", jt: "single", dw: "", W: "", Qa: "", H: "", seg: "", jtManual: false });
const nrSecOpts = () => {
  const ks = Object.keys(PILE_SECTIONS).filter((k) => !PILE_SECTIONS[k].draft && PILE_SECTIONS[k].geo && /^[TFSQ]/.test(k)), one = (k) => '<option value="' + k + '">' + esc(secName(k)) + "</option>";
  return '<option value="">— เลือกหน้าตัด —</option><optgroup label="มอก.">' + ks.filter((k) => !PILE_SECTIONS[k].fac).map(one).join("") + '</optgroup><optgroup label="มาตรฐานโรงงาน">' + ks.filter((k) => PILE_SECTIONS[k].fac).map(one).join("") + "</optgroup>";
};
function renderNr() {
  const box = $("nrItems"); box.innerHTML = "";
  if (!nrItems.length) nrItems.push(nrNew());
  nrItems.forEach((it, i) => {
    const d = document.createElement("div"); d.className = "nrrow";
    d.innerHTML = '<div class="nrh"><b>เสาที่ ' + (i + 1) + "</b>" + (nrItems.length > 1 ? '<button type="button" class="iconbtn" aria-label="ลบเสาที่ ' + (i + 1) + '">✕</button>' : "") + "</div>" +
      '<div class="row2"><div><label>หน้าตัด</label><select data-k="sec">' + nrSecOpts() + '</select></div><div><label>ความยาว (ม.)</label><input data-k="L" type="number" step="0.01" min="0"></div></div>' +
      '<div class="row2"><div><label>ท่อน</label><select data-k="jt"><option value="single">ท่อนเดี่ยว</option><option value="joined">2 ท่อนต่อเชื่อม</option><option value="joined3">3 ท่อนต่อเชื่อม</option><option value="joined4">4 ท่อนต่อเชื่อม</option><option value="micro">ไมโครไพล์</option></select></div><div><label>เหล็กเสริม</label><input data-k="dw" type="text" placeholder="เช่น 4DB12x3ม"></div></div>' +
      '<div class="row3"><div><label>ตุ้ม (ตัน)</label><input data-k="W" type="number" step="0.01" min="0"></div><div><label>Qa (ตัน)</label><input data-k="Qa" type="number" step="0.1" min="0"></div><div><label>ยกตุ้ม (ซม.)</label><input data-k="H" type="number" step="1" min="0"></div></div>';
    d.querySelectorAll("[data-k]").forEach((el) => {
      el.value = it[el.dataset.k];
      const on = () => {
        it[el.dataset.k] = el.value;
        if (el.dataset.k === "jt") it.jtManual = true;
        if (el.dataset.k === "L" && !it.jtManual) { it.jt = (parseFloat(el.value) || 0) > 14 ? "joined" : "single"; d.querySelector('[data-k="jt"]').value = it.jt; } // เกิน 14 ม. = 2 ท่อนต่อเชื่อม (เหมือนฟอร์มเขียนแบบ)
      };
      el.addEventListener("input", on); el.addEventListener("change", on);
    });
    const del = d.querySelector(".nrh button"); if (del) del.onclick = () => { nrItems.splice(i, 1); renderNr(); };
    box.appendChild(d);
  });
}
// วางข้อความจากไลน์ → ตัวอ่านข้อความเดียวกับหน้าเขียนแบบ → เติมลงฟอร์มให้ตรวจก่อนบันทึก
function readNrText() {
  const msg = $("nrReadMsg"), txt = $("nrText").value.trim();
  if (!txt) { msg.textContent = "วางข้อความคำขอก่อน"; return; }
  const r = parseRequest(txt, PILE_SECTIONS);
  if (!r.piles.length) { msg.textContent = "ไม่พบรายการเสาในข้อความ (ต้องมีบรรทัดแบบ I26x21ม. ฯลฯ) ลองกรอกในฟอร์มด้านล่างแทน"; return; }
  $("nrPj").value = r.project.pj || ""; $("nrOw").value = r.project.ow || ""; $("nrLo").value = r.project.lo || "";
  nrItems = r.piles.map((p) => {
    const micro = p.pieces > 1 && p.split && p.split.every((v) => Math.abs(v - 1.5) < 1e-9);
    return { ...nrNew(), sec: PILE_SECTIONS[p.section] ? p.section : "", L: String(p.L || ""), qty: "", jt: micro ? "micro" : p.pieces >= 4 ? "joined4" : p.pieces === 3 ? "joined3" : p.pieces === 2 ? "joined" : "single", jtManual: true, seg: !micro && p.split ? p.split.join("+") : "", dw: (p.extras || []).map((e) => e.n + "DB" + e.d + (e.len ? "x" + e.len + "ม" : "")).join(" "), W: p.W ? String(p.W) : "", Qa: p.Qa ? String(p.Qa) : "", H: p.H ? String(p.H) : "" };
  });
  renderNr();
  const warn = r.piles.flatMap((p, i) => p.errs.map((e) => "เสาที่ " + (i + 1) + ": " + e)).concat((r.notes || []));
  msg.textContent = "อ่านได้ " + r.piles.length + " รายการ — ตรวจในฟอร์มด้านล่างแล้วกด บันทึกคำขอ" + (warn.length ? " • ข้อควรตรวจ: " + warn.join(" • ") : "");
}
const nrId = () => Math.random().toString(36).slice(2, 9);
// ---- แก้ไขคำขอ: ใช้หน้าต่างฟอร์มเดียวกับ "ขอใหม่" เติมค่าเดิมให้ ----
let nrEditId = null;
const nrTitle = (edit) => { const h = document.querySelector("#nrDlg .nrtop h2"); if (h) h.textContent = edit ? "แก้ไขคำขอ" : "ขอรายการคำนวณใหม่"; $("nrSave").textContent = edit ? "บันทึกการแก้ไข" : "บันทึกคำขอ"; };
function nrResetNew() { // กด "ขอใหม่" หลังเคยเปิดแก้ไข → ล้างฟอร์มเป็นคำขอใหม่
  if (!nrEditId) return;
  nrEditId = null; nrItems = []; $("nrText").value = ""; ["nrPj", "nrOw", "nrLo", "nrBy"].forEach((k) => { $(k).value = ""; }); $("nrBy").value = (getSession() || {}).name || ""; $("nrMsg").textContent = ""; nrTitle(false); renderNr();
}
function itemToNr(i) { // รายการเสาในคำขอ → แถวในฟอร์ม
  const sz = parseFloat(i.size), cm = Math.round(sz < 1 ? sz * 100 : sz), sq = i.section === "S", fac = i.std === "factory", key = (fac ? (sq ? "Q" : "F") : (sq ? "S" : "T")) + cm;
  const micro = !!(i.micro || i.joint === "micro"), jt = micro ? "micro" : i.joint === "joined" ? (String(i.segCount) === "4" ? "joined4" : String(i.segCount) === "3" ? "joined3" : "joined") : "single";
  return { ...nrNew(), sec: PILE_SECTIONS[key] ? key : "", L: String(parseFloat(i.length) || ""), jt, jtManual: true, seg: String(i.segLen || ""), dw: String(i.dowel || ""), W: String(i.hammer || ""), Qa: String(i.qa || ""), H: String(i.drop || ""), id: i.id };
}
function nrOpenEdit(r) {
  nrEditId = r._rowId; nrItems = (r.items || []).map(itemToNr);
  $("nrPj").value = r.project || ""; $("nrOw").value = r.owner || ""; $("nrLo").value = r.location || ""; $("nrBy").value = r.requester || "";
  $("nrText").value = ""; nrTitle(true); renderNr();
  $("nrMsg").textContent = r.status !== "received" ? "คำขอนี้เริ่มทำแล้ว (" + (REQ_ST[r.status] || r.status) + ") แก้ไขนี้ไม่เปลี่ยนแบบที่บันทึกไว้ และไม่แจ้งเทเลแกรม" : "";
  if (window.__nrOpen) window.__nrOpen();
}
async function saveReqNew() {
  const msg = $("nrMsg"), pj = $("nrPj").value.trim();
  if (!pj) { msg.textContent = "ใส่ชื่อโครงการก่อน"; $("nrPj").focus(); return; }
  const items = [], bad = [];
  nrItems.forEach((it, i) => {
    if (!it.sec && !it.L) return; // แถวว่าง ข้าม
    const L = parseFloat(it.L) || 0, s = PILE_SECTIONS[it.sec];
    if (!s || !L) { bad.push("เสาที่ " + (i + 1) + ": เลือกหน้าตัดและใส่ความยาว"); return; }
    if (it.jt === "micro" && (Math.abs(L / 1.5 - Math.round(L / 1.5)) > 1e-6 || L / 1.5 < 2)) { bad.push("เสาที่ " + (i + 1) + ": ไมโครไพล์ ความยาวต้องหาร 1.5 ลงตัว"); return; }
    const cm = s.geo && s.geo.B ? s.geo.B / 10 : +it.sec.slice(1);
    items.push({ id: nrId(), qa: it.Qa || "", qty: "", std: s.fac ? "factory" : "tis", drop: it.H || "", size: String(cm / 100), dowel: it.dw.trim(), joint: it.jt === "joined3" || it.jt === "joined4" ? "joined" : it.jt, micro: it.jt === "micro", hammer: it.W || "", length: String(L), segLen: it.jt === "joined" || it.jt === "joined3" || it.jt === "joined4" ? it.seg || "" : "", section: /^[TF]/.test(it.sec) ? "I" : "S", segCount: it.jt === "joined4" ? "4" : it.jt === "joined3" ? "3" : "" });
  });
  if (bad.length) { msg.textContent = bad.join(" • "); return; }
  if (!items.length) { msg.textContent = "ใส่เสาอย่างน้อย 1 รายการ (หน้าตัดและความยาว)"; return; }
  const by = (getSession() || {}).name || "", id = nrId(), edit = nrEditId;
  if (edit) { // แก้ไขคำขอเดิม
    const bE = $("nrSave"); bE.disabled = true; msg.textContent = "กำลังบันทึกการแก้ไข…";
    try {
      await updateRequest(edit, { project: pj, owner: $("nrOw").value.trim(), location: $("nrLo").value.trim(), requester: $("nrBy").value.trim(), items }, by);
      nrEditId = null; nrItems = []; ["nrPj", "nrOw", "nrLo", "nrBy"].forEach((k) => { $(k).value = ""; }); nrTitle(false); renderNr(); await loadReqTab(); if (window.__nrClose) window.__nrClose(); $("reqMsg").textContent = "แก้ไขคำขอแล้ว (" + items.length + " รายการ)";
    } catch (e) { msg.textContent = "แก้ไขไม่สำเร็จ: " + (e.message || e); }
    bE.disabled = false; return;
  }
  const data = newRequestData({ id, project: pj, owner: $("nrOw").value.trim(), location: $("nrLo").value.trim(), requester: $("nrBy").value.trim(), items, by });
  const b = $("nrSave"); b.disabled = true; msg.textContent = "กำลังบันทึก…";
  try {
    await createRequest(data, by);
    msg.textContent = "บันทึกคำขอแล้ว (" + items.length + " รายการ) อยู่ในรายการทางขวา กด เขียนแบบ ได้เลย";
    nrItems = []; $("nrText").value = ""; ["nrPj", "nrOw", "nrLo", "nrBy"].forEach((k) => { $(k).value = ""; }); renderNr(); reqFilter = "received"; await loadReqTab(); if (window.__nrClose) window.__nrClose(); $("reqMsg").textContent = "บันทึกคำขอแล้ว (" + items.length + " รายการ) กด เขียนแบบ ที่คำขอนั้นได้เลย";
  } catch (e) { msg.textContent = "บันทึกคำขอไม่สำเร็จ: " + (e.message || e); }
  b.disabled = false;
}
function fromTracker(r) {
  const piles = r.items.map((i) => {
    const sz = parseFloat(i.size), size = Math.round(sz < 1 ? sz * 100 : sz), kind = i.section === "S" ? "S" : "T", errs = [];
    const L = parseFloat(i.length) || 0, W = parseFloat(i.hammer) || 0, Qa = parseFloat(i.qa) || 0, H = parseFloat(i.drop) || 0;
    const fac = i.std === "factory" && !!PILE_SECTIONS[(kind === "T" ? "F" : "Q") + size];
    if (i.std === "factory" && !fac) errs.push("มาตรฐานโรงงานขนาดนี้ ยังไม่รองรับ");
    const isMicro = !!(i.micro || i.joint === "micro"); let pieces = i.joint === "joined" ? Math.min(4, Math.max(2, Math.floor(+i.segCount) || 2)) : 1, split = null;
    if (i.joint === "joined" && /\+/.test(String(i.segLen || ""))) { const sp = String(i.segLen).split("+").map(parseFloat); if (sp.length >= 2 && sp.every((v) => v > 0) && Math.abs(sp.reduce((a, b) => a + b, 0) - L) < 0.011) { pieces = sp.length; split = sp; } }
    if (isMicro) { const nm = L / 1.5; if (!(L > 0) || Math.abs(nm - Math.round(nm)) > 1e-6 || nm < 2) errs.push("ไมโครไพล์ ความยาว " + L + " ม. หาร 1.5 ไม่ลงตัว"); else { pieces = Math.round(nm); split = Array(pieces).fill(1.5); } }
    const exr = parseExtras(String(i.dowel || ""), L); errs.push(...exr.errs);
    const key = (fac ? (kind === "T" ? "F" : "Q") : kind) + size;
    if (!PILE_SECTIONS[key]) errs.push("ไม่มีหน้าตัดนี้ในระบบ");
    const noBlow = !W && !Qa && !H; // ไม่มีค่าใบ blow เลย = ขอแค่รายการคำนวณกับแบบ (ไม่เตือน) • มีบางค่าแต่ขาดบางค่า = เตือน
    if (!L) errs.push("ไม่มีความยาว"); if (!noBlow) { if (!W) errs.push("ไม่มีน้ำหนักตุ้ม"); if (!Qa) errs.push("ไม่มี Qa"); if (!H) errs.push("ไม่มีระยะยก"); }
    return { section: key, sizeCm: size, kind, L, pieces, split, W, Qa, H, noBlow, extras: exr.extras, errs, qty: i.qty };
  });
  return { project: { pj: r.project || "", ow: r.owner || "", lo: r.location || "" }, piles };
}
// แจ้งเตือนข้อที่ควรถามกลับฝ่ายที่ขอ + ปุ่มคัดลอกข้อความถามกลับ (วางกลับในไลน์ได้เลย)
function showAsks(notes, project) {
  const box = $("preqAsk"); if (!box) return;
  const asks = askList(project, notes, queue, (p) => { try { return structCalc({ secKey: p.section, pieceLens: pieceLensOf(p), Qa: p.Qa, wires: p.wires, opts: cwOpts(p) }); } catch (e) { return null; } });
  box.innerHTML = "";
  if (!asks.length) return;
  const d = document.createElement("div"); d.className = "al w"; d.style.margin = "6px 0";
  d.innerHTML = "<b>ควรถามฝ่ายที่ขอ</b><br>" + asks.map((t, i) => (i + 1) + ". " + esc(t)).join("<br>");
  const b = document.createElement("button"); b.type = "button"; b.style.marginTop = "6px"; b.textContent = "คัดลอกข้อความถามกลับ";
  b.onclick = async () => {
    const txt = "ขอสอบถามข้อมูลเพิ่มเติมครับ\n" + asks.map((t, i) => (i + 1) + ") " + t).join("\n");
    try { await navigator.clipboard.writeText(txt); b.textContent = "คัดลอกแล้ว"; } catch (e) { window.prompt("คัดลอกข้อความนี้", txt); }
  };
  d.appendChild(document.createElement("br")); d.appendChild(b); box.appendChild(d);
}
function showQueue(r) {
  const msg = $("preqMsg");
  const proj = { pj: r.project.pj || $("ppj").value.trim(), ow: r.project.ow || $("pow").value.trim(), lo: r.project.lo || $("plo").value.trim() };
  queue = r.piles.map((p) => ({ ...p, project: proj }));
  const box = $("preqList"); box.innerHTML = "";
  queue.forEach((p, i) => {
    const pl = p.pieces > 6 ? `ไมโครไพล์ ${p.pieces} ท่อน × ${Math.round((p.L / p.pieces) * 100) / 100} ม.` : p.pieces > 1 ? (p.split || autoSplit(p.L, p.pieces)).join("+") : "ท่อนเดี่ยว";
    const b = document.createElement("button"); b.type = "button"; b.className = "preqrow";
    b.style.cssText = "display:block;width:100%;text-align:left;margin:3px 0";
    b.textContent = (p.errs.length ? "⚠ " : "") + (i + 1) + ". " + (p.kind === "T" ? "I" : "S") + "-" + p.sizeCm + " ยาว " + p.L + " ม. (" + pl + ")" + ((p.extras || []).length ? " เหล็กเสริม " + p.extras.map((e) => e.n + "-DB" + e.d + (e.len ? "x" + e.len + "ม." : "")).join(" ") : "") + (p.noBlow ? " ไม่มีค่าใบ blow" : " ตุ้ม " + p.W + " Qa " + p.Qa + " ยก " + p.H) + (p.errs.length ? " — " + p.errs.join(", ") : "");
    b.onclick = () => { if (!PILE_SECTIONS[p.section]) return; syncActive(); loadPile(p, proj); }; box.appendChild(b);
  });
  msg.textContent = queue.length ? "พบ " + queue.length + " ต้น กดแถวเพื่อดูแบบ" : "ไม่พบรายการเสา (ต้องมีบรรทัดแบบ I 0.22×19.00 ม.)";
  if (queue[0] && PILE_SECTIONS[queue[0].section]) loadPile(queue[0], proj);
  showAsks(r.notes, proj);
}
// ---- บันทึกงาน: ใช้วิธีเดียวกับหน้าแผ่นกันดิน (บันทึก/บันทึกการแก้ไข • รายการงาน • ถังขยะ • คัดลอกลิงก์ • ถามเมื่อมีงานค้าง) ----
let lastSaved = "", listRows = [];
const TRASH_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>';
const editable = () => canEdit(getSession());

// เสาที่เปิดอยู่ในฟอร์ม → เก็บค่าที่แก้ล่าสุดกลับเข้ารายการ
function syncActive() {
  if (!active || !queue.includes(active)) return;
  const i = read();
  Object.assign(active, { section: i.section, wires: i.wires || "", L: i.L, pieces: i.pieces, split: i.split, W: i.blow.W, Qa: i.blow.Qa, H: i.blow.H, W2: i.blow.W2, H2: i.blow.H2, extras: i.extras, shoulder: i.shoulder, cw: i.cw || null, kind: i.section[0], sizeCm: +i.section.slice(1) });
}
const slim = (p) => ({ section: p.section, wires: p.wires || "", L: p.L, pieces: p.pieces, split: p.split || null, W: p.W, Qa: p.Qa, H: p.H, W2: p.W2 || 0, H2: p.H2 || 0, extras: p.extras || [], shoulder: p.shoulder || 0, cw: cwNorm(p.cw) });
const projectNow = () => ({ pj: $("ppj").value.trim(), ow: $("pow").value.trim(), lo: $("plo").value.trim() });
function jobPiles() {
  syncActive();
  if (queue.length) return queue.filter((p) => !p.errs.length && PILE_SECTIONS[p.section]).map(slim);
  const i = read();
  return i.full || !i.L || !i.section ? [] : [slim({ section: i.section, wires: i.wires, L: i.L, pieces: i.pieces, split: i.split, W: i.blow.W, Qa: i.blow.Qa, H: i.blow.H, W2: i.blow.W2, H2: i.blow.H2, extras: i.extras, shoulder: i.shoulder, cw: i.cw })];
}
const jobSnap = () => JSON.stringify({ project: projectNow(), piles: jobPiles() });
const isDirty = () => { const p = projectNow(); return (p.pj || jobPiles().length) && jobSnap() !== lastSaved; };

const jmsg = (t) => {
  $("pjMsg").textContent = t; $("bPjLink").hidden = !curJobId;
  $("bPjSave").textContent = curJobId ? "บันทึกการแก้ไข" : "บันทึกงาน"; renderJobList();
};
function renderJobList() {
  const box = $("pjList"); if (!box) return;
  box.innerHTML = listRows.map((r) => {
    const d = r.data || {}, cur = r.id === curJobId;
    return '<div class="prow' + (cur ? " cur" : "") + '"><button type="button" class="pbtn" data-id="' + esc(r.id) + '">' + esc((d.code || "") + " " + (jobLabel(d.project) || r.name || "ไม่มีชื่อ")) + "</button>" +
      (cur && editable() ? '<button type="button" class="ptrash" title="ลบงานนี้" aria-label="ลบงานนี้">' + TRASH_SVG + "</button>" : "") + "</div>";
  }).join("") || '<p class="hint">ยังไม่มีงานที่บันทึก</p>';
  box.querySelectorAll(".pbtn").forEach((b) => (b.onclick = async () => { if (!(await guardUnsaved())) return; openJob(b.dataset.id); }));
  const t = box.querySelector(".ptrash"); if (t) t.onclick = deleteJob;
}
async function refreshJobs() {
  try { listRows = await listPileJobs(15); } catch (e) { listRows = []; }
  renderJobList();
}
function askChoice(title, text, buttons) {
  return new Promise((resolve) => {
    const ov = document.createElement("div"); ov.className = "modal";
    ov.innerHTML = '<div class="modal__box" role="dialog" aria-modal="true"><h3></h3><p></p><div class="modal__btns"></div></div>';
    ov.querySelector("h3").textContent = title; ov.querySelector("p").textContent = text;
    const done = (v) => { document.removeEventListener("keydown", onKey); ov.remove(); resolve(v); };
    const onKey = (e) => { if (e.key === "Escape") done("cancel"); };
    buttons.forEach((b) => {
      const el = document.createElement("button"); el.type = "button"; el.textContent = b.t;
      if (b.pri) el.className = "pri"; if (b.danger) el.className = "danger";
      el.onclick = () => done(b.v); ov.querySelector(".modal__btns").appendChild(el);
    });
    ov.addEventListener("click", (e) => { if (e.target === ov) done("cancel"); });
    document.addEventListener("keydown", onKey); document.body.appendChild(ov); ov.querySelector("button.pri, button").focus();
  });
}
async function guardUnsaved() {
  if (!curJobId) return true; // งานที่ยังไม่เคยบันทึก แก้ไข/อ่านข้อความใหม่ได้เลย ไม่ถาม
  if (!isDirty()) return true;
  const name = $("pow").value.trim() || $("ppj").value.trim() || "(ยังไม่มีชื่อ)", saved = !!curJobId, btns = [];
  if (editable()) btns.push({ v: "save", t: saved ? "บันทึกการแก้ไข" : "บันทึกงาน", pri: true });
  btns.push({ v: "discard", t: saved ? "ไม่บันทึก (ทิ้งการแก้ไข)" : "ไม่บันทึก (ทิ้งข้อมูล)", danger: true }, { v: "cancel", t: "ยกเลิก (กลับไปแก้ต่อ)" });
  const c = await askChoice(saved ? 'งาน "' + name + '" มีการแก้ไขที่ยังไม่ได้บันทึก' : 'งาน "' + name + '" ยังไม่ได้บันทึก', "ต้องการทำอย่างไรก่อนไปต่อ?", btns);
  if (c === "save") return await saveJob();
  return c === "discard";
}
async function saveJob() {
  if (!editable()) { jmsg("บัญชีนี้ดูได้อย่างเดียว บันทึกไม่ได้"); return false; }
  const project = projectNow();
  if (!project.ow && !project.pj) { jmsg("ใส่ชื่อเจ้าของก่อนบันทึก (ใช้ค้นหางาน)"); $("pow").focus(); return false; }
  const piles = jobPiles();
  if (!piles.length) { jmsg("ยังไม่มีเสาที่ข้อมูลครบให้บันทึก (ใส่ความยาวเสาก่อน)"); return false; }
  const wasNew = !curJobId, b = $("bPjSave"); b.disabled = true;
  try {
    if (!curCode) curCode = await nextPileCode();
    curJobId = await savePileJob({ id: curJobId, job: { code: curCode, project, label: jobLabel(project), piles, ...(curReq ? { req: curReq } : {}) }, user: getSession() });
    try { history.replaceState(null, "", "#" + curJobId); } catch (e) {}
    lastSaved = jobSnap(); saveDraftJob();
    jmsg(wasNew ? "บันทึกแล้ว รหัส " + curCode + " (" + piles.length + ' ต้น) • กด "คัดลอกลิงก์งาน" เพื่อส่งให้ทีมเปิดดู (ต้องล็อกอินก่อน)' : "บันทึกการแก้ไขแล้ว (รหัส " + curCode + ")");
    if (curReq) { // งานนี้มาจากคำขอในหน้าติดตาม: เลื่อนสถานะเป็น drawn + ใส่รหัสงาน (ไม่ถอยสถานะที่ส่งแล้ว)
      try { const r = await markRequestDrawn(curReq, curCode, (getSession() || {}).name); if (r && r !== "same" && r !== "missing") jmsg("บันทึกแล้ว รหัส " + curCode + " • แจ้งหน้าติดตามแล้ว (สถานะ: เขียนแบบแล้ว)"); }
      catch (e) { jmsg("บันทึกงานแล้ว แต่แจ้งสถานะไปหน้าติดตามไม่สำเร็จ (รหัส " + curCode + "): " + (e.message || e) + " • กดบันทึกการแก้ไขอีกครั้งเพื่อลองใหม่"); }
    }
    refreshJobs(); b.disabled = false; return true;
  } catch (e) { jmsg("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง"); b.disabled = false; return false; }
}
function saveDraftJob() { try { const d = JSON.parse(localStorage.getItem(DKEY) || "{}"); d._job = curJobId; localStorage.setItem(DKEY, JSON.stringify(d)); } catch (e) {} }
async function openJob(id) {
  try {
    const row = await getProject(id);
    if (!row || !row.data || row.data.kind !== "pile") { jmsg("ไม่พบงานนี้"); return false; }
    const d = row.data;
    setMode("pile");
    showQueue({ project: d.project || { pj: "", ow: "", lo: "" }, piles: (d.piles || []).map((p) => ({ ...p, kind: /^[TF]/.test(p.section) ? "T" : "S", sizeCm: +p.section.slice(1), errs: [] })) });
    $("preqMsg").textContent = "";
    curJobId = row.id; curCode = d.code || null; curReq = d.req || null; lastSaved = jobSnap(); saveDraftJob();
    try { history.replaceState(null, "", "#" + curJobId); } catch (e) {}
    jmsg("เปิดงานแล้ว"); return true;
  } catch (e) { jmsg("เปิดงานไม่ได้ ลองใหม่อีกครั้ง"); return false; }
}
async function deleteJob() {
  if (!curJobId || !editable()) return;
  const name = $("pow").value.trim() || $("ppj").value.trim() || "(ไม่มีชื่อ)";
  if (!window.confirm('ลบงาน "' + name + '" ออกจากระบบถาวรใช่ไหม?\n\nลบแล้วกู้คืนไม่ได้ และคนที่เปิดลิงก์งานนี้จะเปิดไม่ได้อีก')) return;
  try {
    await deleteProject(curJobId);
    resetJob(); jmsg('ลบงาน "' + name + '" แล้ว'); refreshJobs();
  } catch (e) { jmsg("ลบไม่สำเร็จ ลองใหม่อีกครั้ง"); }
}
// เริ่มงานใหม่: ล้างรายการเสา โครงการ และรหัสที่เปิดอยู่ (ฟอร์มเสาคงไว้)
function resetJob() {
  queue = []; active = null; curJobId = null; curCode = null; curReq = null;
  $("preq").value = ""; $("preqList").innerHTML = ""; $("preqMsg").textContent = "";
  ["ppj", "pow", "plo", "pL", "pW", "pQa", "pH", "pW2", "pH2", "pshAt", "pcw4t", "pcw4b", "pcw5t", "pcw5b"].forEach((id) => { $(id).value = ""; }); $("pcwOn").checked = false; $("pRig2").hidden = true; $("pRig2Add").hidden = false;
  pnManual = false; $("psec").value = ""; $("psh").checked = false; $("pnS").value = "1"; if ($("pMicro")) $("pMicro").checked = false; splits = []; extras = [];
  const pt = document.querySelector('input[name="pt"][value="len"]'); if (pt) pt.checked = true;
  $("plRows").dataset.n = ""; renderExtras(); // ล้างทุกช่อง เริ่มงานใหม่ต้องว่างทั้งหมด
  try { history.replaceState(null, "", "#view3d"); } catch (e) {}
  render(); lastSaved = jobSnap(); saveDraftJob();
}
async function newJob() { if (!(await guardUnsaved())) return; resetJob(); jmsg("เริ่มงานใหม่แล้ว (บันทึกครั้งหน้าจะได้รหัสใหม่)"); }
async function linkJob() {
  if (!curJobId) return;
  const url = location.origin + location.pathname + "#" + curJobId;
  try { await navigator.clipboard.writeText(url); jmsg("คัดลอกลิงก์งานแล้ว • ส่งให้ทีมเปิดดูได้ (ต้องล็อกอินก่อน)"); }
  catch (e) { window.prompt("คัดลอกลิงก์นี้", url); }
}

// ---- PDF รูปเล่ม: ปก • (หน้าคั่น • รายการคำนวณ 2 หน้า • แบบ • ใบ blow) ต่อเสาแต่ละต้น เรียงตามขนาดแล้วตามความยาว ไม่รวมใบ กว. (สย. แนบเอง) ----
async function pdfBook() {
  syncActive();
  const b = $("bPileBook"), msg = $("pileMsg"), project = projectNow();
  let piles = queue.length ? queue.filter((p) => !p.errs.length && PILE_SECTIONS[p.section]) : [];
  if (!queue.length) { const i = read(); if (!i.full && i.L && i.section) piles = [{ section: i.section, wires: i.wires, L: i.L, pieces: i.pieces, split: i.split, W: i.blow.W, Qa: i.blow.Qa, H: i.blow.H, W2: i.blow.W2, H2: i.blow.H2, extras: i.extras, shoulder: i.shoulder, cw: i.cw, errs: [] }]; }
  if (!piles.length) { msg.textContent = "ใส่ข้อมูลเสาก่อน (หน้าตัดและความยาว)"; return; } // Qa ไม่บังคับ: ไม่มีค่า blow = ได้แค่รายการคำนวณกับแบบ
  piles = sortPiles(piles); b.disabled = true;
  try {
    if (!window.html2canvas || !window.jspdf) throw new Error("โหลดตัวสร้าง PDF ไม่สำเร็จ ลองรีเฟรชหน้า");
    await document.fonts.ready;
    const logo = await logoData(), doc = new window.jspdf.jsPDF({ unit: "pt", format: "a4", orientation: "portrait" }), total = 1 + piles.reduce((t, p) => t + (PILE_SECTIONS[p.section].fac ? 4 : 5) + (p.W2 > 0 && p.H2 > 0 && p.Qa > 0 ? 1 : 0), 0);
    let n = 0; const step = () => { msg.textContent = "กำลังสร้างรูปเล่ม… " + (++n) + "/" + total; };
    step(); await addPage(doc, coverPage(piles, project, logo), true, true);
    for (const p of piles) {
      const inp = pileInputOf(p, project), plan = planPile(inp), lens = pieceLensOf(p), c = structCalc({ secKey: p.section, pieceLens: lens, Qa: p.Qa || 0, wires: p.wires, opts: cwOpts(p) });
      step(); await addPage(doc, dividerPage(p), false, true);
      step(); await addPage(doc, calcPage1(p, project, c, logo, { cap: !!($("pShowCap") && $("pShowCap").checked) }), false, true);
      if (!PILE_SECTIONS[p.section].fac) { step(); await addPage(doc, calcPage2(p, project, c, logo), false, true); } // มาตรฐานโรงงาน: ไม่แสดงเหล็กปลอก/หัวเชื่อม
      step(); await addPage(doc, pileSheet(plan, logo).replace('width="100%"', 'width="1188" height="840"'), false, false); // แบบเป็นหน้า A4 แนวนอน เปิดดูตรงๆ ไม่ต้องหมุนหน้า
      for (const bi of blowItems(inp)) if (bi.W > 0 && bi.H > 0 && bi.Qa > 0) { step(); await addPage(doc, blowSheet(bi, secName(inp.section), project, pieceLensOf(inp)), false, true); }
    }
    download(((curCode ? curCode + " " : "") + (jobLabel(project) || "รูปเล่ม") + ".pdf").replace(/[\\/:*?"<>|]/g, ""), doc.output("blob"));
    msg.textContent = "ดาวน์โหลดแล้ว " + piles.length + " ต้น" + "";
  } catch (e) { msg.textContent = "สร้าง PDF ไม่สำเร็จ: " + e.message; }
  b.disabled = false;
}

async function pdfAll(withBlow = true) {
  syncActive();
  const ok = queue.filter((p) => !p.errs.length && PILE_SECTIONS[p.section]), b = $("bPilePdf"), msg = $("pileMsg");
  if (!ok.length) return; b.disabled = true;
  try {
    if (!window.html2canvas || !window.jspdf) throw new Error("โหลดตัวสร้าง PDF ไม่สำเร็จ ลองรีเฟรชหน้า");
    await document.fonts.ready;
    const doc = new window.jspdf.jsPDF({ unit: "pt", format: "a4", orientation: "landscape" });
    let first = true;
    for (let i = 0; i < ok.length; i++) {
      msg.textContent = "กำลังสร้าง PDF… " + (i + 1) + "/" + ok.length;
      const inp = pileInputOf(ok[i], ok[i].project), plan = planPile(inp);
      await addPage(doc, pileSheet(plan, await logoData()).replace('width="100%"', 'width="1188" height="840"'), first); first = false;
      if (withBlow) for (const bi of blowItems(inp)) if (bi.W > 0 && bi.H > 0 && bi.Qa > 0) await addPage(doc, blowSheet(bi, secName(inp.section), inp.project, pieceLensOf(inp)), false, true);
    }
    const pj = jobLabel(ok[0].project).slice(0, 60) || "คำขอ";
    download(((curCode ? curCode + " " : "") + pj + ".pdf").replace(/[\/:*?"<>|]/g, ""), doc.output("blob"));
    msg.textContent = "ดาวน์โหลดแล้ว " + ok.length + " ต้น";
  } catch (e) { msg.textContent = "สร้าง PDF ไม่สำเร็จ: " + e.message; }
  b.disabled = false;
}

// ชื่อไฟล์ครอบคลุมแบบพิเศษ: ไมโครไพล์ / ต่อเชื่อม / เหล็กเสริม / บ่า
function fileTag(inp) {
  let t = "";
  const lens = inp.pieces > 1 ? pieceLensOf(inp) : [], micro = lens.length > 1 && lens.every((v) => Math.abs(v - 1.5) < 1e-9);
  if (micro) t += " ไมโครไพล์ " + lens.length + "ท่อน";
  // เสาต่อเชื่อมธรรมดา (2-3 ท่อน) ไม่ใส่ในชื่อไฟล์ มีเฉพาะไมโครไพล์ • เหล็กเสริมบอกความยาวด้วย เช่น "เหล็กเสริม 4-DB16x11.00ม"
  t += exTxt(inp).split("m.").join("ม");
  if (inp.shoulder > 0) t += " บ่า" + m2(inp.shoulder) + "ม";
  if (inp.shoulder > 0 && cwNorm(inp.cw)) t += " ลวดPCW" + cwText(cwNorm(inp.cw)).replace(/ /g, "");
  return t;
}

async function pdf(withBlow = true) {
  const inp = read(), plan = planPile(inp), b = $("bPilePdf"), msg = $("pileMsg");
  b.disabled = true; msg.textContent = "กำลังสร้าง PDF…";
  try {
    if (!window.html2canvas || !window.jspdf) throw new Error("โหลดตัวสร้าง PDF ไม่สำเร็จ ลองรีเฟรชหน้า");
    await document.fonts.ready;
    const doc = new window.jspdf.jsPDF({ unit: "pt", format: "a4", orientation: "landscape" });
    await addPage(doc, pileSheet(plan, await logoData()).replace('width="100%"', 'width="1188" height="840"'), true);
    if (withBlow && !inp.full) for (const bi of blowItems(inp)) if (bi.W && bi.Qa && bi.H) await addPage(doc, blowSheet(bi, secName(inp.section), inp.project, pieceLensOf(inp)), false, true);
    const name = `${curCode ? curCode + " " : ""}${jobLabel(inp.project) ? jobLabel(inp.project) + " " : ""}แบบเสาเข็ม ${(PILE_SECTIONS[inp.section].menu || PILE_SECTIONS[inp.section].label)}${PILE_SECTIONS[inp.section].fac ? " โรงงาน" : " มอก."} ${inp.full ? "แบบเต็ม" : m2(inp.L) + "ม" + fileTag(inp)}`.replace(/[\\/:*?"<>|]/g, "");
    download(name + ".pdf", doc.output("blob"));
    msg.textContent = "ดาวน์โหลดแล้ว";
  } catch (e) { msg.textContent = "สร้าง PDF ไม่สำเร็จ: " + e.message; }
  b.disabled = false;
}

function setMode(m) {
  const pile = m === "pile", req = m === "req", pla = m === "plasma";
  $("plasmaWrap").hidden = !pla; $("m-plasma").setAttribute("aria-selected", pla ? "true" : "false");
  $("wallWrap").hidden = pile || req || pla; $("pileWrap").hidden = !pile; $("reqWrap").hidden = !req;
  $("m-wall").setAttribute("aria-selected", m === "wall" ? "true" : "false");
  $("m-pile").setAttribute("aria-selected", pile ? "true" : "false");
  $("m-req").setAttribute("aria-selected", req ? "true" : "false");
  $("appTitle").textContent = pile ? "เขียนแบบเสาเข็ม" : req ? "คำขอรายการคำนวณเสาเข็ม" : pla ? "ตัดพลาสม่า – จัดวางบนแผ่นเหล็ก 5x20 ฟุต" : "ออกแบบแผ่นกันดินหัวลิ่ม";
  try { sessionStorage.setItem(MKEY, m); } catch (e) {}
  if (pile) render();
  if (req) loadReqTab();
  if (pla) import("./plasma-ui.js?v=20261226072819").then((x) => x.initPlasma());
}

// เลื่อนล้อเมาส์บนช่องตัวเลขที่โฟกัสอยู่ ห้ามเปลี่ยนค่า
document.addEventListener("wheel", (e) => { const t = e.target; if (t && t.tagName === "INPUT" && t.type === "number" && document.activeElement === t) t.blur(); }, { passive: true });

export function initPile() {
  if (started) return; started = true;
  { // แยกกลุ่มชัดเจน: มอก. / โรงงาน × เสา I / เสาสี่เหลี่ยม (S)
    const all = Object.values(PILE_SECTIONS).filter((x) => !x.draft || /[?&]draft/.test(location.search)).sort((a, b) => a.geo.B - b.geo.B);
    const grp = (fac, sq, title) => { const list = all.filter((x) => !!x.fac === fac && !!x.geo.sq === sq); return list.length ? `<optgroup label="${title}">` + list.map((x) => `<option value="${x.key}">${x.menu || x.label} ${fac ? "โรงงาน" : "มอก."} (${x.size} ม.)</option>`).join("") + "</optgroup>" : ""; };
    $("psec").innerHTML = '<option value="">— เลือกหน้าตัดเสา —</option>' + grp(false, false, "━━ มอก. • เสา I ━━") + grp(false, true, "━━ มอก. • เสาสี่เหลี่ยม (S) ━━") + grp(true, false, "━━ โรงงาน • เสา I ━━") + grp(true, true, "━━ โรงงาน • เสาสี่เหลี่ยม (S) ━━");
  }
  // เข้าหน้าเขียนแบบเสาเข็มทุกครั้ง เริ่มใหม่ ไม่กู้งานค้างจากครั้งก่อน (เปิดงานที่บันทึกไว้ได้จากรายการงาน หรือลิงก์ #pile-… เท่านั้น)
  try { localStorage.removeItem(DKEY); } catch (e) {}
  renderExtras();
  $("pL").addEventListener("input", autoPieces); // ต้องมาก่อน renderExtras/sched ของช่องความยาว
  $("psec").addEventListener("change", autoPieces); // เปลี่ยนหน้าตัด: ยาวเกินท่อนเดียว → แบ่งท่อนให้อัตโนมัติ
  ["pL", "pshAt", "pcw4t", "pcw4b", "pcw5t", "pcw5b", "ppj", "pow", "plo", "pW", "pQa", "pH", "pW2", "pH2"].forEach((id) => $(id).addEventListener("input", sched));
  $("pRig2Add").onclick = () => { $("pRig2").hidden = false; $("pRig2Add").hidden = true; $("pW2").focus(); };
  $("pRig2Del").onclick = () => { $("pW2").value = ""; $("pH2").value = ""; $("pRig2").hidden = true; $("pRig2Add").hidden = false; render(); };
  $("pL").addEventListener("input", renderExtras); // ความยาวท่อนเปลี่ยน → ตัวเลือกท่อนของเหล็กเสริมอัปเดต
  ["psh", "psec", "pWires", "pcwOn"].forEach((id) => { if ($(id)) $(id).addEventListener("change", render); });
  $("pnS").addEventListener("change", () => { pnManual = true; });
  document.querySelectorAll('input[name="pt"],#pnS,#pMicro').forEach((x) => x.addEventListener("change", () => { renderExtras(); render(); }));
  $("pxAdd").onclick = () => { extras.push({ d: 12, n: 4, len: 0, pieces: pnVal() > 1 ? 1 : 0 }); renderExtras(); render(); };
  const exp = (withBlow) => { syncActive(); return queue.some((p) => !p.errs.length && PILE_SECTIONS[p.section]) ? pdfAll(withBlow) : pdf(withBlow); };
  $("bPilePdf").onclick = () => exp(true); $("bPileDraw").onclick = () => exp(false); $("bPileBook").onclick = pdfBook; // มีรายการเสา = ส่งออกทั้งชุด ไม่มี = ส่งออกเสาในฟอร์ม
  $("preqTpl").onclick = () => { $("preq").value = TEMPLATE; $("preqMsg").textContent = "แก้ข้อความตัวอย่างนี้ แล้วกด อ่านข้อความ (หรือส่งตัวอย่างนี้ให้หน้างานกรอก)"; try { navigator.clipboard.writeText(TEMPLATE); } catch (e) {} };
  $("preqGo").onclick = readReq; $("preqDb").onclick = loadTracker; $("bPjSave").onclick = saveJob; $("bPjNew").onclick = newJob; $("bPjLink").onclick = linkJob; jmsg("");
  $("pViewTabs").querySelectorAll("button").forEach((b) => { b.onclick = () => { pView = b.dataset.v; render(); }; });
  $("m-wall").onclick = () => setMode("wall"); $("m-pile").onclick = () => setMode("pile"); $("m-req").onclick = () => setMode("req"); $("m-plasma").onclick = () => setMode("plasma"); $("nrAdd").onclick = () => { nrItems.push(nrNew()); renderNr(); }; const nrOpen = () => { $("nrDlg").hidden = false; document.body.style.overflow = "hidden"; $("nrText").focus(); }, nrClose = () => { $("nrDlg").hidden = true; document.body.style.overflow = ""; };
  $("reqNewBtn").onclick = () => { nrResetNew(); nrOpen(); }; $("nrClose").onclick = nrClose; document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("nrDlg").hidden) nrClose(); });
  window.__nrClose = nrClose; window.__nrOpen = nrOpen;
  $("nrSave").onclick = saveReqNew; $("nrRead").onclick = readNrText; $("nrClear").onclick = () => { nrItems = []; ["nrPj", "nrOw", "nrLo", "nrBy"].forEach((k) => { $(k).value = ""; }); $("nrMsg").textContent = ""; $("nrText").value = ""; $("nrReadMsg").textContent = "อ่านแล้วระบบเติมข้อมูลลงฟอร์มด้านล่างให้ ตรวจแก้ได้ก่อนกดบันทึกคำขอ"; renderNr(); }; renderNr(); $("nrBy").value = (getSession() || {}).name || ""; $("reqRefresh").onclick = loadReqTab;
  loadReqTab(); // จำนวนคำขอที่รอเขียนแบบบนแท็บ (ป้ายแดง)
  // ขึ้นหน้าแบบเสาเข็มก่อนเสมอ (ไม่จำโหมดที่ใช้ครั้งก่อน) ยกเว้นเปิดจากลิงก์โครงการแผ่นกันดิน (#p-...)
  const hh = location.hash.slice(1), m = /^p-[a-z0-9]+$/.test(hh) ? "wall" : hh === "req" ? "req" : hh === "plasma" ? "plasma" : "pile"; // #req = ลิงก์จากข้อความเทเลแกรม เปิดแท็บ "คำขอ" ตรงๆ
  setMode(m);
  lastSaved = jobSnap(); // ค่าที่เปิดมา (จากร่างในเครื่อง) ไม่ถือเป็นงานค้าง
  refreshJobs();
  // รีเฟรชหน้า = เริ่มใหม่ (ไม่เปิดงานเดิมกลับมาจากรหัสท้ายที่อยู่เว็บ) • เปิดจากลิงก์งานที่คัดลอกไว้ ยังเปิดงานนั้นตามเดิม
  let hid = (location.hash || "").slice(1);
  if (/^pile-[a-z0-9]+$/.test(hid) && (() => { try { return performance.getEntriesByType("navigation")[0].type === "reload"; } catch (e) { return false; } })()) { hid = ""; try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {} }
  let draftJob = null; try { draftJob = (JSON.parse(localStorage.getItem(DKEY) || "null") || {})._job || null; } catch (e) {}
  const first = /^pile-[a-z0-9]+$/.test(hid) ? hid : draftJob;
  if (first) openJob(first).then((ok) => { if (!ok) { curJobId = null; curCode = null; curReq = null; jmsg(""); } });
  window.addEventListener("hashchange", () => { const h = location.hash.slice(1); if (/^pile-[a-z0-9]+$/.test(h) && h !== curJobId) openJob(h); });
}
