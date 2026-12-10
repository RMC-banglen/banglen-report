// © 2569 นุกูล ยอดเทียน — สร้างเพื่อบริษัท ร่วมมิตรคอนกรีต(บางเลน) จำกัด สงวนลิขสิทธิ์ ใช้ภายในบริษัทเท่านั้น ห้ามคัดลอกหรือเผยแพร่โดยไม่ได้รับอนุญาต
// หน้าจอ: ฟอร์ม ผลคำนวณ แท็บ บันทึกโครงการ ส่งออก — ตรรกะคำนวณอยู่ใน calc.js ทั้งหมด
import { STD, HS, MAX_STACK, PILES } from "./standards.js?v=20261210071827";
import {
  calcProject, calcDirect, allocateTables, productionPlan, nf, splitSpans, stackOptions, stackCountTxt, suggestHeights, STDH, standardSpec, fmt, f2, f3,
} from "./calc.js?v=20261210071827";
import { barName as NM, PIPE_NAME as PN, DEFAULT_TRUCK_KG } from "./standards.js?v=20261210071827";
import { panelSheet, jointSvg, remark3d, shoulderRemark, esc } from "./draw2d.js?v=20261210071827";
import { createViews } from "./view3d.js?v=20261210071827";
import { initPile } from "./pile-ui.js?v=20261210071827";
import { makePdf } from "./pdf.js?v=20261210071827";
import { getSession, showLogin, logout, canUse, canEdit, syncSession } from "./auth.js?v=20261210071827";
import { listProjects, getProject, saveProject, deleteProject } from "./db.js?v=20261210071827";

const $ = (id) => document.getElementById(id);
// ช่องจำนวนเต็มที่แสดงลูกน้ำคั่นหลักพัน (class "thou"): โฟกัส = ตัดลูกน้ำให้แก้ง่าย ออกจากช่อง = ใส่ลูกน้ำ
const toInt = (v) => Math.floor(Number(String(v).replace(/,/g, "")) || 0);
document.addEventListener("focusin", (e) => { const t = e.target; if (t.matches && t.matches("input.thou")) t.value = t.value.replace(/,/g, ""); });
document.addEventListener("focusout", (e) => { const t = e.target; if (t.matches && t.matches("input.thou") && t.value !== "") t.value = toInt(t.value).toLocaleString("th-TH"); });
let STATE = null, spans = [{ cc: 0, n: 0 }], stackSel = 0, curId = null, user = null, editable = false;
// รายการหน้าตัดเสาเข็มไอ ดึงจาก PILES (ซึ่งดึงจากแท็บเขียนแบบเสาเข็ม)
(function fillPileSelect() {
  const sel = document.getElementById("pt"); if (!sel) return;
  [["มาตรฐานโรงงาน", true], ["มอก.", false]].forEach(([lb, fac]) => {
    const g = document.createElement("optgroup"); g.label = lb;
    Object.entries(PILES).filter(([, p]) => p.fac === fac).forEach(([k, p]) => { const o = document.createElement("option"); o.value = k; o.textContent = p.n; g.appendChild(o); });
    sel.appendChild(g);
  });
})();
let orderRows = [{ WT: 0, wall: 0, ss: 0, qty: 0 }];
let listRows = []; // รายการโครงการที่โหลดมา
let orderAllowance = 20; // มม. ค่าเผื่อทำงานข้างละ (มาตรฐาน 20) ไม่มีช่องให้แก้ ใช้คำนวณระยะกลาง/กลางเสาในหมายเหตุ
let views = null, cur = "view3d";
const PANES = ["view3d", "drawing", "production", "table"];

// ---------------- ช่วงเสา (กรอกเอง) ----------------
function renderSpans() {
  const box = $("spans"); box.innerHTML = "";
  spans.forEach((s, i) => {
    const d = document.createElement("div"); d.className = "sr";
    d.innerHTML = `<div><label>ระยะ กลาง/กลางเสา (ม.)</label><input type="number" step="0.01" min="0.6" max="6" value="${s.cc ? (s.cc / 1000).toFixed(2) : ""}"></div><div><label>จำนวนช่วง</label><input type="number" step="1" min="1" value="${s.n || ""}"></div><button type="button" class="iconbtn" aria-label="ลบช่วงนี้">✕</button>`;
    const [a, b] = d.querySelectorAll("input");
    a.oninput = () => { s.cc = Math.round(+a.value * 1000); sched(); };
    b.oninput = () => { s.n = Math.floor(+b.value) || 0; sched(); };
    d.querySelector("button").onclick = () => { if (spans.length > 1) { spans.splice(i, 1); renderSpans(); run(); } };
    box.appendChild(d);
  });
}
// แถวรายการสั่ง: { WT, wall (ความสูงกำแพง มม.), ss (ลำดับตัวเลือกการแบ่งแผ่น), qty }
// ความสูงกำแพง > แผ่นเดียว → ระบบแบ่งแผ่นซ้อนให้ (qty = จำนวนช่วง) • แผ่นเดียว → qty = จำนวนแผ่น
const WALLH = STDH.filter((h) => h <= 3000);
const stackOfRow = (r) => { const o = r.wall ? stackOptions(r.wall) : []; return o.length ? o[Math.min(r.ss || 0, o.length - 1)] : null; };
const rowSum = (r) => { const sk = stackOfRow(r); return sk && sk.length > 1 && r.qty ? `ซ้อน ${sk.length} แผ่น/ช่วง • รวม ${fmt(r.qty * sk.length)} แผ่น` : ""; };
function renderRows() {
  const box = $("orows"); box.innerHTML = "";
  orderRows.forEach((r, i) => {
    const d = document.createElement("div"); d.className = "oitem";
    const op = r.wall ? stackOptions(r.wall) : [], sk = stackOfRow(r), multi = !!sk && sk.length > 1;
    d.innerHTML = `<div class="orow"><div><label>กว้างรวม (ม.)</label><input type="number" step="0.01" min="0.1" value="${r.WT ? (r.WT / 1000).toFixed(2) : ""}"></div><div><label>สูงกำแพง (ม.)</label><select><option value="" ${r.wall ? "" : "selected"}>เลือก</option>${WALLH.map((h) => `<option value="${h}" ${h === r.wall ? "selected" : ""}>${(h / 1000).toFixed(2)}</option>`).join("")}</select></div><div><label>${multi ? "จำนวน (ช่วง)" : "จำนวน (แผ่น)"}</label><input class="thou" type="text" inputmode="numeric" value="${r.qty ? r.qty.toLocaleString("th-TH") : ""}"></div><button type="button" class="iconbtn" aria-label="ลบรายการนี้">✕</button></div>${sk ? `<div class="orow2"><label>แบ่งแผ่น${multi ? "ซ้อน" : ""}</label>${op.length > 1 ? `<select class="ss">${op.map((o, k) => `<option value="${k}" ${o === sk ? "selected" : ""}>${o.map((h) => (h / 1000).toFixed(2)).join(" + ")} ม. (${o.length} แผ่น/ช่วง)</option>`).join("")}</select>` : `<b>${sk.map((h) => (h / 1000).toFixed(2)).join(" + ")} ม.</b>`}</div>` : ""}<p class="hint osum" style="margin:2px 0 0">${rowSum(r)}</p>`;
    if (barSets.length) {
      const bs = document.createElement("div"); bs.className = "orow2 bsRow"; bs.hidden = !setsOn();
      bs.innerHTML = `<label>ชุดเหล็ก</label><select class="bsel">${["A", ...barSets.map((_, k) => SET_LET[k + 1])].map((L, k) => `<option value="${k}" ${(r.set || 0) === k ? "selected" : ""}>ชุด ${L}</option>`).join("")}</select>`;
      d.insertBefore(bs, d.querySelector(".osum")); bs.querySelector("select").onchange = (e) => { r.set = +e.target.value; run(); };
    }
    const [w, q] = d.querySelectorAll("input"), h = d.querySelector(".orow select"), ss = d.querySelector("select.ss");
    w.oninput = () => { r.WT = Math.round(+w.value * 1000); sched(); };
    h.onchange = () => { r.wall = +h.value || 0; r.ss = 0; renderRows(); run(); };
    if (ss) ss.onchange = () => { r.ss = +ss.value; renderRows(); run(); };
    q.oninput = () => { r.qty = toInt(q.value); d.querySelector(".osum").textContent = rowSum(r); sched(); };
    d.querySelector("button").onclick = () => { if (orderRows.length > 1) { orderRows.splice(i, 1); renderRows(); run(); } };
    box.appendChild(d);
  });
}
$("addRow").onclick = () => { const l = orderRows[orderRows.length - 1] || { wall: 0 }; orderRows.push({ WT: 0, wall: l.wall, ss: l.ss || 0, qty: 0 }); renderRows(); run(); };
// แสดง/ซ่อนส่วนของแต่ละโหมด
function applyModeUi(direct) {
  $("wallBox").hidden = direct; $("spanFs").hidden = direct; $("rowsFs").hidden = !direct;
  $("lgPile").textContent = direct ? "หน้าตัดเสาเข็มไอ" : "เสาเข็มและความสูงกำแพง";
  $("omHint").textContent = direct ? "ใส่ความกว้างรวม ความสูงมาตรฐาน และจำนวนแผ่นเอง เหมาะกับสั่งขาดหรือสั่งเพิ่ม" : "ใส่ความยาวกำแพงและระยะเสา ระบบคำนวณความกว้างและจำนวนแผ่นให้";
}
$("addSpan").onclick = () => { spans.push({ cc: spans[spans.length - 1].cc, n: 0 }); renderSpans(); run(); };

// ---------------- ความสูงกำแพงและการซ้อนแผ่น ----------------
function setWh(h) { $("wh").value = (h / 1000).toFixed(2); stackSel = 0; run(); }
function renderStdChips(Ht) {
  const box = $("whStd");
  if (!box.dataset.done) {
    box.dataset.done = "1";
    box.innerHTML = STDH.filter((h) => h <= 3000).map((h) => `<button type="button" data-h="${h}">${(h / 1000).toFixed(2)}</button>`).join("");
    box.querySelectorAll("button").forEach((b) => (b.onclick = () => setWh(+b.dataset.h)));
  }
  box.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.h === Ht ? "true" : "false"));
}
// ข้อความความสูงของกลุ่มในโหมดสั่งตามจำนวนแผ่น: แผ่นเดียว = "สูง 1.00 ม." / ซ้อน = "ซ้อน 2 แผ่น สูงรวม 2.00 ม."
const stkTxt = (gr) => (gr.stk.length > 1 ? `ซ้อน ${gr.stk.length} แผ่น (${gr.stk.map(f2).join(" + ")}) สูงรวม ${f2(gr.stk.reduce((a, b) => a + b, 0))} ม.` : `สูง ${f2(gr.stk[0])} ม.`);
function drawStackVis(a) {
  const v = $("stkVis");
  if (!a) { v.innerHTML = ""; return; }
  const tot = a.reduce((p, q) => p + q, 0), k = Math.min(0.04, 100 / tot);
  v.innerHTML = `<small>กำแพงที่เลือก</small><b>${(tot / 1000).toFixed(2)}</b><div class="col" role="img" aria-label="ซ้อนแผ่น ${a.map((h) => (h / 1000).toFixed(2)).join(" + ")} เมตร">${a.map((h) => `<i style="height:${Math.max(15, h * k)}px">${(h / 1000).toFixed(2)}</i>`).join("")}</div>`;
}
function renderStack() {
  const Ht = Math.round(+$("wh").value * 1000);
  $("whE").textContent = ""; $("whSug").innerHTML = ""; renderStdChips(Ht); $("stkVis").innerHTML = "";
  const box = $("stk"); box.innerHTML = "";
  if ($("wh").value === "") return [];
  if (!(Ht >= 500 && Ht <= 4800)) { $("whE").textContent = "ใส่ความสูงกำแพงระหว่าง 0.50 ถึง 4.80 ม."; return []; }
  const op = stackOptions(Ht);
  if (!op.length) {
    const { up, down } = suggestHeights(Ht);
    $("whE").textContent = `ความสูง ${(Ht / 1000).toFixed(2)} ม. ไม่ตรงกับการซ้อนแผ่นมาตรฐาน`;
    $("whSug").innerHTML = `<div class="sug">${up ? `<button type="button" class="pri" data-h="${up}">ปรับขึ้นเป็น ${(up / 1000).toFixed(2)} ม.</button>` : ""}${down ? `<button type="button" data-h="${down}">ปรับลงเป็น ${(down / 1000).toFixed(2)} ม.</button>` : ""}</div><p class="hint">แนะนำปรับขึ้น กำแพงจะสูงไม่ต่ำกว่าที่ต้องการ ส่วนที่เกินฝังลงดินหรือถมดินเพิ่ม</p>`;
    $("whSug").querySelectorAll("button").forEach((b) => (b.onclick = () => setWh(+b.dataset.h)));
    return [];
  }
  if (stackSel >= op.length) stackSel = 0;
  drawStackVis(op[stackSel]);
  op.forEach((a, i) => {
    const l = document.createElement("label");
    l.innerHTML = `<input type="radio" name="stk" value="${i}" ${i === stackSel ? "checked" : ""}> ${a.map((h) => (h / 1000).toFixed(2)).join(" + ")} ม. <span style="color:var(--faint);font-size:12px;margin-left:auto">${a.length} แผ่น/ช่วง${a.over ? ` • สูงรวม ${fmt(a.sum)}` : ""}</span>`;
    l.querySelector("input").onchange = () => { stackSel = i; run(); };
    box.appendChild(l);
  });
  return op;
}

// ---------------- อ่านฟอร์ม ----------------
const radio = (name) => document.querySelector(`input[name="${name}"]:checked`).value;
// สเปกสั่งพิเศษจากค่าที่กรอก (ชุดเหล็ก A ในฟอร์มหลัก และชุดเหล็กเพิ่ม B–D)
function specFrom(v) {
  return { sp: true, dv: +v.dv, sv: v.svm === "n" ? 200 : Math.round(+v.sv * 1000), nvc: v.svm === "n" ? Math.floor(+v.sv) || 0 : 0, dh: +v.dh, sh: v.shm === "n" ? 200 : Math.round(+v.sh * 1000), nhc: v.shm === "n" ? Math.floor(+v.sh) || 0 : 0, cv: STD.cv, oh: STD.oh, pd: +v.pd, pr: +v.pr, pc: +v.pc, cbd: +v.cbd || 0, cbl: Math.round((+v.cbl || 0) * 1000), note: $("nt").value.trim() };
}
const mainSetVals = () => ({ dv: $("dv").value, svm: $("svm").value, sv: $("sv").value, dh: $("dh").value, shm: $("shm").value, sh: $("sh").value, pd: $("pd").value, pr: $("pr").value, pc: $("pc").value, cbd: $("cbd").value, cbl: $("cbl").value });
function spec() {
  if (radio("md") !== "sp") return standardSpec();
  return specFrom(mainSetVals());
}

// ---------------- ชุดเหล็ก (แต่ละรายการใช้เหล็กต่างกัน) ----------------
// ชุด A = ฟอร์มหลัก • ชุด B–D = barSets[0..2] แต่ละรายการเลือกชุดได้ (r.set: 0 = A, 1 = B …)
const SET_LET = "ABCD";
let barSets = [];
const BAR_LIST = [[6, "RB6"], [9, "RB9"], [10, "DB10"], [12, "DB12"], [16, "DB16"]];
const barOpt = (sel, skip6) => BAR_LIST.filter(([v]) => !(skip6 && v === 6)).map(([v, t]) => `<option value="${v}" ${+sel === v ? "selected" : ""}>${t}</option>`).join("");
const pipeOpt = (sel) => [[0, "ไม่มี"], [34, '1"'], [42, '1¼"'], [48, '1½"'], [60, '2"'], [76, '2½"'], [89, '3"']].map(([v, t]) => `<option value="${v}" ${+sel === v ? "selected" : ""}>${t}</option>`).join("");
const setDefaults = () => ({ dv: "9", svm: "at", sv: "0.200", dh: "12", shm: "at", sh: "0.200", pd: "48", pr: "2", pc: "0", cbd: "0", cbl: "0.30" });
const setsOn = () => radio("md") === "sp" && barSets.length > 0 && radio("om") === "direct";
function syncSets() {
  const direct = radio("om") === "direct", sp = radio("md") === "sp";
  $("barSets").hidden = !(direct && sp);
  $("addSet").hidden = !(direct && sp) || barSets.length >= 3;
  document.querySelectorAll(".bsRow").forEach((e) => { e.hidden = !setsOn(); });
}
function renderSets() {
  const box = $("barSets"); box.innerHTML = "";
  barSets.forEach((v, i) => {
    const L = SET_LET[i + 1], d = document.createElement("div"); d.className = "bset";
    const mode = (k) => `<select data-k="${k}m"><option value="at" ${v[k + "m"] !== "n" ? "selected" : ""}>ระยะ @</option><option value="n" ${v[k + "m"] === "n" ? "selected" : ""}>จำนวนเส้น</option></select>`;
    const lab = (k) => (v[k + "m"] === "n" ? "จำนวนเส้น" : "@ (ม.)");
    d.innerHTML = `<div class="bsh"><b>ชุดเหล็ก ${L}</b><button type="button" class="iconbtn" aria-label="ลบชุดเหล็ก ${L}">✕</button></div>
<div class="row3"><div><label>เหล็กแกนตั้ง</label><select data-k="dv">${barOpt(v.dv)}</select></div><div><label>ระบุเป็น</label>${mode("sv")}</div><div><label>${lab("sv")}</label><input data-k="sv" type="number" step="${v.svm === "n" ? 1 : 0.001}" value="${v.sv}"></div></div>
<div class="row3"><div><label>เหล็กแกนนอน</label><select data-k="dh">${barOpt(v.dh)}</select></div><div><label>ระบุเป็น</label>${mode("sh")}</div><div><label>${lab("sh")}</label><input data-k="sh" type="number" step="${v.shm === "n" ? 1 : 0.001}" value="${v.sh}"></div></div>
<div class="row3"><div><label>ท่อ PVC</label><select data-k="pd">${pipeOpt(v.pd)}</select></div><div><label>แถว</label><input data-k="pr" type="number" min="1" max="6" value="${v.pr}"></div><div><label>คอลัมน์</label><input data-k="pc" type="number" min="0" max="10" value="${v.pc}"></div></div>
<div class="row2"><div><label>เหล็กกันแตกมุม</label><select data-k="cbd"><option value="0" ${+v.cbd ? "" : "selected"}>ไม่มี</option>${barOpt(v.cbd, true)}</select></div><div><label>ขาละ (ม.)</label><input data-k="cbl" type="number" step="0.05" min="0.1" value="${v.cbl}"></div></div>`;
    d.querySelectorAll("[data-k]").forEach((el) => {
      el.addEventListener("input", () => { v[el.dataset.k] = el.value; sched(); });
      el.addEventListener("change", () => {
        v[el.dataset.k] = el.value;
        if (el.dataset.k === "svm" || el.dataset.k === "shm") { const k = el.dataset.k.slice(0, 2); v[k] = el.value === "n" ? "8" : "0.200"; renderSets(); }
        run();
      });
    });
    d.querySelector(".bsh button").onclick = () => { barSets.splice(i, 1); orderRows.forEach((r) => { if ((r.set || 0) === i + 1) r.set = 0; else if ((r.set || 0) > i + 1) r.set--; }); renderSets(); renderRows(); run(); };
    box.appendChild(d);
  });
  syncSets();
}
function currentSpans(al) {
  if (radio("sm") !== "len") return spans.filter((s) => s.cc && s.n); // แถวที่ยังกรอกไม่ครบไม่นำไปคำนวณ (ไม่ขึ้นเตือนแดง)
  const method = $("lmt").value === "eq" ? "eq" : "rest";
  const r = splitSpans(Math.round(+$("lm").value * 1000), Math.round(+$("cmx").value * 1000), method);
  $("lenOut").textContent = "";
  r.errors.forEach((e) => al.push(["d", e]));
  r.warnings.forEach((w) => al.push(w));
  if (r.spans.length) {
    const s = Math.round(+$("cmx").value * 1000);
    const txt = r.spans.map((o, i) => (method === "rest" && i === r.spans.length - 1 && o.cc !== s ? `ช่วงสุดท้าย ${f2(o.cc)} ม.` : `เสาห่างกัน ${f2(o.cc)} ม. ${o.n} ช่วง`)).join(" และ ");
    $("lenOut").innerHTML = `<b>${txt}</b><br>ใช้เสาเข็มไอ ${r.pileCount} ต้น`;
  }
  return r.spans;
}

// ---------------- คำนวณและแสดงผล ----------------
function syncBarMode() {
  [["sv", "แนวตั้ง"], ["sh", "แนวนอน"]].forEach(([id, nm]) => {
    const n = $(id + "m").value === "n", el = $(id);
    $(id + "l").textContent = n ? "จำนวนเส้น (" + nm + ")" : "@ " + nm + " (ม.)";
    el.step = n ? "1" : "0.001"; el.min = n ? "2" : "0.03";
  });
}
function run() {
  syncBarMode();
  syncSets();
  const direct = radio("om") === "direct";
  applyModeUi(direct);
  syncShoulder();
  const S = spec();
  $("stdBox").hidden = S.sp; $("spBox").hidden = !S.sp;
  const truck = toInt($("tk").value) || DEFAULT_TRUCK_KG;
  let r;
  if (direct) {
    if (!$("pt").value || !orderRows.some((x) => x.WT > 0 && x.qty >= 1 && stackOfRow(x))) return showEmpty();
    r = calcDirect({ pile: $("pt").value, allowance: orderAllowance, rows: orderRows.filter((r) => r.WT || r.qty).map((r) => { const o = { WT: r.WT, stack: stackOfRow(r) ? [...stackOfRow(r)] : [], qty: r.qty }; if (setsOn()) { const k = Math.min(r.set || 0, barSets.length); o.letter = SET_LET[k]; o.spec = k === 0 ? S : specFrom(barSets[k - 1]); } return o; }), spec: S, truckKg: truck, div: "ch" });
    r.ref = $("rf").value.trim();
  } else {
    const op = renderStack();
    const lenMode = radio("sm") === "len";
    $("lenBox").hidden = !lenMode; $("manBox").hidden = lenMode;
    const spanAl = [];
    const sp = currentSpans(spanAl);
    const stk = op[stackSel] ? [...op[stackSel]] : [];
    if (!$("pt").value || !stk.length || !sp.some((x) => x.cc >= 600 && x.n >= 1)) return showEmpty();
    r = calcProject({ pile: $("pt").value, allowance: Math.round(+$("gp").value * 1000), spans: sp, stack: stk, spec: S, truckKg: truck, div: "ch" });
    r.al = [...r.al.filter((a) => a[1].startsWith("งานสั่งพิเศษ")), ...spanAl, ...r.al.filter((a) => !a[1].startsWith("งานสั่งพิเศษ"))];
  }
  STATE = r;
  $("results").hidden = false; $("emptyMsg").hidden = true; setActions(true);
  const { p, G, list, nPile, nSpan, wLen, totQ, totV, totS, totW, trips } = r;
  $("cards").innerHTML = `<div class="card"><div class="k">หัวลิ่ม</div><div class="v">แบบ ${p.ty}</div><div class="s">${G.d} • ${p.n}</div></div>
${direct ? `<div class="card"><div class="k">วิธีสั่ง</div><div class="v">ตามจำนวนแผ่น</div><div class="s">${esc(r.ref || "ไม่มีข้อมูลระยะเสา")}</div></div>` : `<div class="card"><div class="k">เสาเข็มไอ</div><div class="v">${fmt(nPile)} ต้น</div><div class="s">${fmt(nSpan)} ช่วง • กำแพงยาว ${nf(wLen / 1000, 2)} ม.</div></div>`}
<div class="card"><div class="k">แผ่นทั้งโครงการ</div><div class="v">${fmt(totQ)} แผ่น</div><div class="s">${list.length} รหัส • <span class="stamp ${S.sp ? "sp" : "std"}">${S.sp ? "สั่งพิเศษ" : "มาตรฐานบริษัท"}</span></div></div>
<div class="card"><div class="k">น้ำหนักขนส่ง</div><div class="v">${nf(totW / 1000, 1)} ตัน</div><div class="s">รถ ${fmt(truck)} กก. ≈ ${trips} เที่ยว</div></div>`;
  $("alerts").innerHTML = r.al.map((a) => `<div class="al ${a[0]}">${esc(a[1])}</div>`).join("");
  $("sched").querySelector("tbody").innerHTML = list.map((i) => `<tr><td class="code">${i.code}</td><td style="text-align:left">${i.name.replace(/\d+-(?:RB|DB)\d+/g, (m) => `<span style="white-space:nowrap">${m}</span>`)}</td><td>${f2(i.WT)}</td><td>${f2(i.H)}</td><td>${[...i.cc].map(f2).join(", ") || "-"}</td><td>${fmt(i.qty)}</td><td>${fmt(i.P.wt)}</td><td>${i.P.vol.toFixed(3)}</td><td>${i.P.kg.toFixed(1)}</td></tr>`).join("") || `<tr><td colspan="9">ใส่ระยะเสาและความสูงกำแพงเพื่อดูรายการแผ่น</td></tr>`;
  fillSelect("sel3", r.groups.map((gr, i) => [String(i), gr.stk ? `กลาง/กลางเสา ${f2(gr.cc)} ม. • กว้างแผ่น ${f2(gr.F.WT)} ม. • หนา ${f2(r.G.T)} ม. • ${stkTxt(gr)} • ${stackCountTxt(gr)}` : `กลาง/กลางเสา ${f2(gr.cc)} ม. • กว้างแผ่น ${f2(gr.F.WT)} ม. • ${fmt(gr.n)} ช่วง`]));
  const optItem = list.map((i) => [i.code, `${i.code} • สูง ${(i.H / 1000).toFixed(2)} × กว้าง ${f2(i.WT)}`]);
  fillSelect("selD", optItem); fillSelect("selT", optItem);
  renderProd(); drawJoint(); drawPanel();
  if (cur === "view3d") views.buildWall(+$("sel3").value || 0);
  if (cur === "table") views.table.build();
  saveDraft();
}
// ยังใส่ข้อมูลไม่ครบ: ซ่อนแบบและผลคำนวณ แสดงข้อความรอ และปิดปุ่มที่ต้องมีแบบ
function showEmpty() {
  STATE = null;
  $("results").hidden = true; $("emptyMsg").hidden = false; setActions(false);
  saveDraft();
}
function setActions(on) {
  $("bSave").disabled = !(on && editable);
  ["bPdf", "bPdfC", "bAdd"].forEach((id) => { $(id).disabled = !on; });
}
function fillSelect(id, opts) {
  const s = $(id), k = s.value;
  s.innerHTML = opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join("");
  if (k && opts.some(([v]) => v === k)) s.value = k;
}
// จำนวนโต๊ะต่อรหัสที่ผู้ใช้กำหนดเอง (ว่าง = ให้ระบบจัดให้) — เก็บในโครงการด้วย
let tableAlloc = null;
function renderProd() {
  const st = STATE, tn = Math.max(1, Math.floor(+$("tn").value) || 1);
  const auto = allocateTables(st.list, tn);
  const alloc = {};
  st.list.forEach((i) => { const v = tableAlloc && tableAlloc[i.code]; alloc[i.code] = Number.isInteger(v) && v >= 0 ? v : auto[i.code]; });
  let used = 0;
  const warn = [];
  $("prod").querySelector("tbody").innerHTML = st.list.map((i) => {
    const t = alloc[i.code], pl = productionPlan(i, t), per = pl.per;
    used += t;
    if (!per) warn.push("รหัส " + i.code + " วางบนโต๊ะไม่ได้");
    else if (!t) warn.push("รหัส " + i.code + " ยังไม่ได้จัดโต๊ะ");
    return `<tr><td class="code">${i.code}</td><td>${fmt(i.qty)}</td><td>${per ? `${fmt(per)} แผ่น` : "วางไม่ได้"}</td><td>${per ? fmt(t) : "-"}</td><td>${per && t ? fmt(pl.perDay) : "-"}</td><td>${pl.days || "-"}</td><td>${fmt(i.P.wt)}</td></tr>`;
  }).join("");
  if (used > tn) warn.push("จัดโต๊ะรวม " + fmt(used) + " โต๊ะ เกินจำนวนโต๊ะที่มี (" + fmt(tn) + " โต๊ะ)");
  $("prodWarn").innerHTML = warn.map((w) => '<div class="al w">' + esc(w) + "</div>").join("");
  // ช่องกรอกจำนวนโต๊ะต่อรหัส อยู่ในฟอร์ม (หน้ากรอก) — ตารางผลิตฝั่งผลลัพธ์แสดงเป็นตัวเลขเท่านั้น
  $("allocBox").hidden = !st.list.length;
  $("allocRows").innerHTML = st.list.map((i) => {
    const per = i.tf.R * i.tf.n;
    return `<div class="arow"><span class="code">${i.code}</span><small>${per ? "1 โต๊ะ = " + fmt(per) + " แผ่น/วัน" : "วางไม่ได้"}</small><input type="number" class="tbA" data-code="${esc(i.code)}" min="0" max="99" value="${alloc[i.code]}" ${per ? "" : "disabled"} aria-label="จำนวนโต๊ะ ${esc(i.code)}"><span>โต๊ะ</span></div>`;
  }).join("");
  $("allocRows").querySelectorAll(".tbA").forEach((x) => (x.onchange = () => {
    tableAlloc = {}; $("allocRows").querySelectorAll(".tbA").forEach((y) => { tableAlloc[y.dataset.code] = Math.max(0, Math.floor(+y.value) || 0); });
    renderProd(); saveDraft();
  }));
  $("bAuto").onclick = () => { tableAlloc = null; renderProd(); saveDraft(); };
  // ตารางวัสดุต่อแผ่น (ให้ผู้ตีราคาอ่านง่าย): แต่ละช่อง = จำนวน ขนาด ความยาว และน้ำหนักในช่องเดียว
  const nw = (s) => `<span style="white-space:nowrap">${s}</span>`;
  $("mat").querySelector("tbody").innerHTML = st.list.map((i) => {
    const P = i.P, S = i.S || st.S, bar = (n, d, len, kg) => `${nw(n + " เส้น " + NM(d))}<br>ยาว ${f2(len)} ม. • ${kg.toFixed(2)} กก.`;
    const cb = P.cb && P.cb.n ? `${nw(P.cb.n + " ตัว " + NM(P.cb.d))}<br>ขาละ ${f2(P.cb.leg)} ม. • ${P.cb.kg.toFixed(2)} กก.` : "-";
    const pv = S.pd && P.pipe.P.length ? `${nw(P.pipe.P.length + " ท่อน Ø" + PN[S.pd])}<br>ยาว ${f2(P.T)} ม.` : "-";
    return `<tr><td class="code">${i.code}</td><td style="text-align:left">${bar(P.nv, S.dv, P.lv, P.kv)}</td><td style="text-align:left">${bar(P.nh, S.dh, P.lh, P.kh)}</td><td style="text-align:left">${cb}</td><td style="text-align:left">${pv}</td><td><b>${P.kg.toFixed(2)}</b></td><td>${P.vol.toFixed(3)}</td></tr>`;
  }).join("");
  // สรุปวัสดุทั้งโครงการ แยกชนิดเหล็ก (ใช้ภายใน คิดราคา)
  const m = st.mat, S2 = st.S;
  const rows = [];
  m.bars.forEach((b) => {
    const ls = m.lines.filter((l) => l.d === b.d);
    ls.forEach((l) => rows.push(`<tr><td style="text-align:left">${l.cb ? "เหล็กกันแตกมุม" : "เหล็ก"} ${NM(l.d)}</td><td>${f2(l.each)}</td><td>${fmt(l.n)} เส้น</td><td>${nf(l.len, 2)}</td><td>${nf(l.kg, 1)} กก.</td></tr>`));
    if (ls.length > 1) rows.push(`<tr><td style="text-align:left"><i>รวมเหล็ก ${NM(b.d)}</i></td><td>-</td><td><i>${fmt(b.n)} เส้น</i></td><td><i>${nf(b.len, 2)}</i></td><td><i>${nf(b.kg, 1)} กก.</i></td></tr>`);
  });
  rows.push(`<tr><td style="text-align:left"><b>เหล็กรวม</b></td><td>-</td><td>-</td><td>-</td><td><b>${nf(st.totS, 1)} กก.</b></td></tr>`);
  rows.push(`<tr><td style="text-align:left">คอนกรีต</td><td>-</td><td>-</td><td>-</td><td>${nf(st.totV, 2)} ลบ.ม.</td></tr>`);
  (m.pipes || []).forEach((e) => rows.push(`<tr><td style="text-align:left">ท่อ PVC Ø${PN[e.pd]}</td><td>${f2(e.each)}</td><td>${fmt(e.count)} ท่อน</td><td>${nf(e.len, 2)}</td><td>-</td></tr>`));
  $("matTot").querySelector("tbody").innerHTML = st.list.length ? rows.join("") : "";
}
function drawJoint() {
  const gr = STATE.groups[+$("sel3").value || 0], j = jointSvg(STATE, gr);
  $("sJ").outerHTML = j.svg ? j.svg.replace("<svg ", '<svg id="sJ" ') : '<svg id="sJ" viewBox="0 0 680 20"></svg>';
  updateNote3d();
}
function drawPanel() {
  const st = STATE, it = st.list.find((i) => i.code === $("selD").value) || st.list[0];
  $("dwg").innerHTML = it ? panelSheet(it, st, $("cu").value.trim()) : '<p class="hint">ยังไม่มีรายการแผ่น</p>';
}

// บ่ารองรับแผ่น (ภาพ 3 มิติ): เปิด/ปิด + ด้านบนแผ่นเสมอหัวเข็ม หรือ ลงมาจากหัวเข็ม ___ ม.
function syncShoulder() {
  const on = $("shOn").checked, drop = on && $("shMode").value === "drop";
  $("shMode").hidden = !on; $("shDrop").hidden = !drop; $("shDropU").hidden = !drop;
  views.setShoulder(on, drop ? Math.max(0, Math.round((+$("shDrop").value || 0) * 1000)) : 0);
}
function updateNote3d() {
  const gr = STATE.groups[+$("sel3").value || 0];
  $("n3").innerHTML = remark3d(STATE, gr) + shoulderRemark(STATE, gr, collect());
}

let tmr; function sched() { clearTimeout(tmr); tmr = setTimeout(run, 220); }

// ---------------- แท็บ ----------------
function show(name) {
  if (!PANES.includes(name)) name = "view3d";
  cur = name;
  PANES.forEach((n) => { $("p-" + n).hidden = n !== name; $("t-" + n).setAttribute("aria-selected", n === name ? "true" : "false"); });
  if (name === "view3d" && STATE) views.buildWall(+$("sel3").value || 0);
  if (name === "table" && STATE) { views.table.refresh(); views.table.build(); }
}
document.querySelectorAll("nav.tabs button").forEach((b) => (b.onclick = () => { show(b.dataset.p); try { if (!location.hash.startsWith("#p-")) history.replaceState(null, "", "#" + b.dataset.p); } catch (e) {} }));
window.addEventListener("hashchange", () => { const h = location.hash.slice(1); if (PANES.includes(h)) show(h); else if (/^p-[a-z0-9]+$/.test(h)) loadProject(h); });

// ---------------- เก็บ/โหลดข้อมูลฟอร์ม (JSON) ----------------
const FIELDS = ["rf", "pj", "cu", "sa", "pt", "wh", "gp", "dv", "sv", "svm", "dh", "sh", "shm", "pd", "pr", "pc", "cbd", "cbl", "nt", "tn", "tk", "lm", "cmx", "lmt"];
function collect() {
  const o = { stackSel, spans: spans.map((s) => ({ ...s })), md: radio("md"), sm: radio("sm"), om: radio("om"), rows: orderRows.map((r) => ({ ...r })), sets: barSets.map((v) => ({ ...v })), shOn: $("shOn").checked ? 1 : 0, shMode: $("shMode").value, shDrop: Math.round((+$("shDrop").value || 0) * 1000) };
  FIELDS.forEach((k) => { o[k] = $(k).value; });
  o.tk = toInt(o.tk);
  o.wh = +o.wh; // บันทึกค่าที่เป็นความยาวเล็กๆ เป็นมม. เสมอ (ช่องกรอกเป็นเมตร)
  ['gp', 'sv', 'sh'].forEach((k) => { o[k] = Math.round(+o[k] * 1000); });
  o.ga = orderAllowance;
  o.ta = tableAlloc ? { ...tableAlloc } : null;
  return o;
}
function apply(d) {
  if (!d) return;
  (d.sm === "man" ? $("smM") : $("smL")).checked = true;
  (d.om === "direct" ? $("omD") : $("omW")).checked = true;
  $("shOn").checked = !!d.shOn; if (d.shMode) $("shMode").value = d.shMode; if (d.shDrop !== undefined) $("shDrop").value = (+d.shDrop / 1000).toFixed(2);
  if (Array.isArray(d.rows) && d.rows.length) orderRows = d.rows.map((r) => { // แถวเก่า {H, qty, st}: qty = จำนวนแผ่นรวม ซ้อน st แผ่น → แปลงเป็น ความสูงกำแพง + จำนวนช่วง
    if (+r.wall > 0) return { WT: +r.WT || 0, wall: +r.wall, ss: +r.ss || 0, qty: +r.qty || 0, set: +r.set || 0 };
    const H = HS.includes(+r.H) ? +r.H : 0, st = Math.min(MAX_STACK, Math.max(1, Math.floor(+r.st) || 1)), wall = H * st, o = H ? stackOptions(wall) : [], k = o.findIndex((x) => x.every((v) => v === H));
    return { WT: +r.WT || 0, wall: H ? wall : 0, ss: Math.max(0, k), qty: st > 1 ? Math.round((+r.qty || 0) / st) : +r.qty || 0 };
  });
  barSets = Array.isArray(d.sets) ? d.sets.slice(0, 3).map((v) => ({ ...setDefaults(), ...v })) : []; renderSets();
  orderAllowance = +d.ga > 0 ? +d.ga : 20;
  tableAlloc = d.ta && typeof d.ta === "object" ? { ...d.ta } : null;
  FIELDS.forEach((k) => { if (d[k] !== undefined && $(k)) $(k).value = d[k]; });
  if (Array.isArray(d.spans) && d.spans.length) spans = d.spans.map((s) => ({ cc: +s.cc || 0, n: +s.n || 0 }));
  ["gp", "sv", "sh"].forEach((k) => { if (d[k] !== undefined) { const v = +d[k]; $(k).value = (v >= 1 ? v / 1000 : v).toFixed(3); } });
  if (!+d.wh) $("wh").value = "";
  if (d.tk !== undefined) $("tk").value = (toInt(d.tk) || DEFAULT_TRUCK_KG).toLocaleString("th-TH");
  stackSel = +d.stackSel || 0;
  (d.md === "sp" ? $("mdP") : $("mdS")).checked = true;
  renderSpans(); renderRows(); run();
}
// ร่างในเครื่องจำด้วยว่าเป็นโครงการที่บันทึกไว้แล้วไหม (_id) และสถานะ ณ ตอนบันทึกล่าสุด (_saved) เพื่อไม่ให้กู้ร่างแล้วกลายเป็นโครงการใหม่ซ้ำ
function saveDraft() { try { localStorage.setItem("wp-draft", JSON.stringify({ ...collect(), _id: curId, _saved: lastSaved })); } catch (e) {} }

const msg = (t) => { $("saveMsg").textContent = t; $("bLink").hidden = !curId; renderList(); $("bSave").textContent = curId ? "บันทึกการแก้ไข" : "บันทึกโครงการ"; };
// วาดรายการโครงการ: แถวที่เปิดอยู่ไฮไลต์ และมีไอคอนถังขยะ (เฉพาะผู้ที่แก้ไขได้) กดแล้วต้องยืนยันก่อนลบ
const TRASH_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/><path d="M10 11v6M14 11v6"/></svg>';
function renderList() {
  $("plist").innerHTML = listRows.map((r) => {
    const cur = r.id === curId;
    return '<div class="prow' + (cur ? " cur" : "") + '"><button type="button" class="pbtn" data-id="' + esc(r.id) + '">' + esc(r.name || "ไม่มีชื่อโครงการ") + ' <span style="color:var(--faint)">• ' + esc(r.customer || "") + " • " + new Date(r.updated_at || 0).toLocaleDateString("th-TH") + "</span></button>" +
      (cur && editable ? '<button type="button" class="ptrash" title="ลบโครงการนี้" aria-label="ลบโครงการนี้">' + TRASH_SVG + "</button>" : "") + "</div>";
  }).join("");
  $("plist").querySelectorAll(".pbtn").forEach((b) => (b.onclick = async () => { if (!(await guardUnsaved())) return; location.hash = "#" + b.dataset.id; }));
  const t = $("plist").querySelector(".ptrash"); if (t) t.onclick = deleteCurrent;
}
async function refreshList() {
  try { listRows = await listProjects(15); } catch (e) { listRows = []; }
  renderList();
}
async function loadProject(id) {
  try {
    const row = await getProject(id);
    if (!row) { msg("ไม่พบโครงการนี้"); return; }
    apply(row.data); curId = id; lastSaved = snapshot(); saveDraft(); msg("เปิดโครงการแล้ว");
  } catch (e) { msg("เปิดโครงการไม่ได้ ลองใหม่อีกครั้ง"); }
}
async function saveCurrent() {
  if (!editable) { msg("บัญชีนี้ดูได้อย่างเดียว บันทึกไม่ได้"); return false; }
  if (!$("pj").value.trim()) { msg("ใส่ชื่อโครงการก่อนบันทึก"); $("pj").focus(); return false; }
  const wasNew = !curId;
  try {
    curId = await saveProject({ id: curId, form: collect(), user });
    try { history.replaceState(null, "", "#" + curId); } catch (e) {}
    lastSaved = snapshot(); saveDraft();
    msg(wasNew ? "บันทึกแล้ว • กด \"คัดลอกลิงก์โครงการ\" เพื่อส่งให้ทีมเปิดดู (ต้องล็อกอินก่อน)" : "บันทึกการแก้ไขแล้ว");
    refreshList();
    return true;
  } catch (e) { msg("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง"); return false; }
}
$("bSave").onclick = saveCurrent;
async function deleteCurrent() {
  if (!curId || !editable) return;
  const name = $("pj").value.trim() || "(ไม่มีชื่อ)";
  if (!window.confirm('ลบโครงการ "' + name + '" ออกจากระบบถาวรใช่ไหม?\n\nลบแล้วกู้คืนไม่ได้ และคนที่เปิดลิงก์โครงการนี้จะเปิดไม่ได้อีก')) return;
  try {
    await deleteProject(curId);
    resetAll(); // ล้างหน้าจอกลับเป็นโครงการเปล่า
    msg('ลบโครงการ "' + name + '" แล้ว'); refreshList();
  } catch (e) { msg("ลบไม่สำเร็จ ลองใหม่อีกครั้ง"); }
}
$("bLink").onclick = async () => {
  if (!curId) return;
  const url = location.origin + location.pathname + "#" + curId;
  try { await navigator.clipboard.writeText(url); msg("คัดลอกลิงก์โครงการแล้ว • ส่งให้ทีมเปิดดูได้ (ต้องล็อกอินก่อน)"); }
  catch (e) { window.prompt("คัดลอกลิงก์นี้", url); }
};
// เริ่มโครงการใหม่: ล้างทุกช่อง (เก็บชื่อผู้ขายไว้) ช่องเสาเข็มกลับเป็นว่าง และไม่แสดงแบบจนกว่าจะเลือกและใส่ขนาด
const snapshot = () => JSON.stringify(collect());
let lastSaved = null; // snapshot ล่าสุดที่บันทึก/เปิด/เริ่มใหม่ ใช้ถามยืนยันเมื่อมีงานค้าง
const isDirty = () => ($("pj").value.trim() || $("pt").value) && snapshot() !== lastSaved;
function resetAll() {
  const seller = $("sa").value;
  $("f").reset(); $("sa").value = seller;
  spans = [{ cc: 0, n: 0 }]; orderRows = [{ WT: 0, wall: 0, ss: 0, qty: 0 }]; barSets = []; renderSets();
  stackSel = 0; curId = null; orderAllowance = 20;
  try { localStorage.removeItem("wp-draft"); } catch (e) {}
  try { history.replaceState(null, "", "#view3d"); } catch (e) {}
  renderSpans(); renderRows(); show("view3d"); run();
  lastSaved = snapshot();
  msg("เริ่มโครงการใหม่แล้ว");
}
// หน้าต่างให้เลือกหลายทาง คืนค่า v ของปุ่มที่กด (Esc / กดพื้นหลัง = cancel)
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
    document.addEventListener("keydown", onKey);
    document.body.appendChild(ov);
    ov.querySelector("button.pri, button").focus();
  });
}
// มีงานที่ยังไม่บันทึกไหม: ถามว่าจะ บันทึก / ไม่บันทึก(ทิ้ง) / ยกเลิก คืน true เมื่อไปต่อได้
async function guardUnsaved() {
  if (!isDirty()) return true;
  const name = $("pj").value.trim() || "(ยังไม่มีชื่อ)", saved = !!curId;
  const btns = [];
  if (editable) btns.push({ v: "save", t: saved ? "บันทึกการแก้ไข" : "บันทึกโครงการ", pri: true });
  btns.push({ v: "discard", t: saved ? "ไม่บันทึก (ทิ้งการแก้ไข)" : "ไม่บันทึก (ทิ้งข้อมูล)", danger: true }, { v: "cancel", t: "ยกเลิก (กลับไปแก้ต่อ)" });
  const c = await askChoice(saved ? 'โครงการ "' + name + '" มีการแก้ไขที่ยังไม่ได้บันทึก' : 'โครงการ "' + name + '" ยังไม่ได้บันทึก', "จะทำอย่างไรกับข้อมูลนี้?", btns);
  if (c === "save") return await saveCurrent();
  return c === "discard";
}
$("bNew").onclick = async () => {
  if (!(await guardUnsaved())) return;
  resetAll();
};
$("bAdd").onclick = () => {
  if (!editable) { msg("บัญชีนี้ดูได้อย่างเดียว"); return; }
  if (!STATE || !STATE.list.length) { msg("ยังไม่มีรายการแผ่นให้คัดลอก"); return; }
  const base = $("pj").value.trim() || "โครงการ";
  // เอารายการแผ่นของโครงการเดิมมาเป็นแถวตั้งต้น ให้แก้จำนวนที่ต้องสั่งเพิ่ม
  orderRows = STATE.list.map((i) => ({ WT: i.WT, wall: i.H, ss: 0, qty: i.qty }));
  orderAllowance = STATE.direct ? STATE.g : Math.round(+$("gp").value * 1000); // ใช้ค่าเผื่อเดียวกับโครงการเดิม
  $("omD").checked = true; $("rf").value = "สั่งเพิ่มจากโครงการ " + base;
  $("pj").value = base.replace(/ (สั่งเพิ่ม)$/, "") + " (สั่งเพิ่ม)";
  curId = null; try { history.replaceState(null, "", "#drawing"); } catch (e) {}
  renderRows(); run(); msg("ทำใบสั่งเพิ่มจากโครงการนี้แล้ว • แก้จำนวนแผ่นแล้วกดบันทึกโครงการ (จะบันทึกเป็นโครงการใหม่)");
};
// ส่งออก PDF: ภายใน = มีหน้าสรุป (น้ำหนัก วัสดุ การผลิต) / ส่งลูกค้า = เฉพาะภาพ 3 มิติและแบบแผ่น
async function exportPdf(customer) {
  if (!STATE || !STATE.list.length) { msg("ยังไม่มีรายการแผ่นให้ส่งออก"); return; }
  const btns = [$("bPdf"), $("bPdfC")]; btns.forEach((b) => (b.disabled = true)); msg("กำลังสร้าง PDF…");
  try {
    await makePdf({ st: STATE, d: collect(), $, views, onStatus: msg, customer });
    msg(customer ? "ดาวน์โหลด PDF สำหรับลูกค้าแล้ว • มีเฉพาะภาพ 3 มิติและแบบแผ่นทุกรหัส" : "ดาวน์โหลด PDF ภายในแล้ว • หน้าแรกสรุปโครงการ หน้าถัดไปเป็นภาพ 3 มิติและแบบแผ่นทุกรหัส");
  } catch (e) { msg(e && e.message ? e.message : "สร้าง PDF ไม่สำเร็จ ลองใหม่อีกครั้ง"); }
  finally { btns.forEach((b) => (b.disabled = false)); views.buildWall(+$("sel3").value || 0); }
}
$("bPdf").onclick = () => exportPdf(false);
$("bPdfC").onclick = () => exportPdf(true);

// ---------------- เริ่มทำงาน ----------------
function wire() {
  views = createViews({ $, getState: () => STATE });
  $("sel3").onchange = () => { drawJoint(); views.buildWall(+$("sel3").value || 0); };
  $("selD").onchange = drawPanel;
  ["shOn", "shMode", "shDrop"].forEach((id) => { $(id).addEventListener("input", sched); $(id).addEventListener("change", sched); });
  $("addSet").onclick = () => { if (barSets.length < 3) { barSets.push({ ...mainSetVals() }); renderSets(); renderRows(); run(); } };
  ["sv", "sh"].forEach((id) => $(id + "m").addEventListener("change", () => { $(id).value = $(id + "m").value === "n" ? "8" : "0.200"; })); // เปลี่ยนโหมด: ตั้งค่าเริ่มต้นใหม่ (8 เส้น / @0.200)
  FIELDS.forEach((id) => { $(id).addEventListener("input", sched); $(id).addEventListener("change", sched); });
  document.querySelectorAll('input[name="md"],input[name="sm"],input[name="om"]').forEach((x) => x.addEventListener("change", run));
}

function enter(u) {
  user = u;
  if (!canUse(u)) { $("app").hidden = true; $("deny").hidden = false; return; }
  $("deny").hidden = true; $("app").hidden = false;
  editable = canEdit(u);
  $("uName").textContent = u.name; $("roTag").hidden = editable;
  setActions(!!STATE);
  renderSpans(); renderRows(); lastSaved = snapshot(); run();
  try { localStorage.removeItem("wp-draft"); } catch (e) {} // เข้าหน้าแผ่นกันดินทุกครั้งเริ่มใหม่ ไม่กู้งานค้าง (เปิดงานที่บันทึกไว้จากรายการโครงการ หรือลิงก์โครงการ)
  let h0 = location.hash.slice(1);
  if (/^p-[a-z0-9]+$/.test(h0) && (() => { try { return performance.getEntriesByType("navigation")[0].type === "reload"; } catch (e) { return false; } })()) { h0 = ""; try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {} } // รีเฟรช = เริ่มใหม่ (ลิงก์โครงการที่คัดลอกไว้ยังเปิดตามเดิม)
  show(PANES.includes(h0) ? h0 : "view3d");
  refreshList();
  if (/^p-[a-z0-9]+$/.test(h0)) loadProject(h0);
  initPile();
}
function boot() {
  wire();
  const out = () => { logout(); location.reload(); };
  $("bOut").onclick = out; $("bDenyOut").onclick = out;
  const s = getSession();
  if (s) { enter(s); syncSession(s).then((fresh) => { if (fresh !== s && JSON.stringify(fresh) !== JSON.stringify(s)) { user = fresh; editable = canEdit(fresh); $("roTag").hidden = editable; setActions(!!STATE); if (!canUse(fresh)) enter(fresh); } }); }
  else showLogin($("login"), enter);
}
boot();
