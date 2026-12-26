// © 2569 นุกูล ยอดเทียน — สร้างเพื่อบริษัท ร่วมมิตรคอนกรีต(บางเลน) จำกัด สงวนลิขสิทธิ์ ใช้ภายในบริษัทเท่านั้น ห้ามคัดลอกหรือเผยแพร่โดยไม่ได้รับอนุญาต
// คำนวณข้อมูลแบบเสาเข็ม (ไม่แตะ DOM): แบ่งท่อน เลือกลวด/เหล็กเดือยตามความยาว ปลอกเกลียว บ่า เหล็กเสริมพิเศษ
import { PILE_SECTIONS, SHOULDER_STD } from "./pile-data.js?v=20261226073350";

const r2 = (v) => Math.round(v * 100) / 100;
export const m2 = (v) => r2(v).toFixed(2);

// กฎลวดตามความยาวท่อน: ช่วงแรกที่ L ≤ to
export function ruleFor(sec, len, wires) {
  const hit = sec.rules.filter((r) => len <= r.to + 1e-9 && !(wires === "mic" && r.solo)), pick = wires ? hit.find((r) => (r.wires === +wires || r.mic === (wires === "mic"))) : null;
  return pick || hit[0] || null;
}

// ตำแหน่งลวด PC ในหน้าตัดไอ (มม. จากศูนย์กลาง): แถวบน y=−75 แถวล่าง y=+75 (ห่างขอบ 35 มม.) ระยะลวดห่างกัน 35 มม. (ตามแบบ AutoCAD: 3.5 ซม. ต่อเนื่อง)
// แถวบนนับจากขอบขวา แถวล่างนับจากขอบซ้าย: ลวดที่ 1, 2, 3 ห่างขอบ 3.5, 7.0, 10.5 ซม. และอีกฝั่งที่เหลือนับจากขอบตรงข้าม (10 เส้น = แถวละ 5: บน −75,−40,+5,+40,+75 ล่าง −75,−40,−5,+40,+75)
// 4mm×4 + 5mm×2 = แบบมาตรฐาน (ลวด 4 มม. ที่มุม ลวด 5 มม. สลับบน/ล่าง) ซึ่งตรงกับกฎเดียวกัน
// ลวดต้องบาลานซ์: ลวด 4 มม. กับ 5 มม. พื้นที่ไม่เท่ากัน จึงจัดขนาดเป็นคู่ที่หมุน 180° ซึ่งกันและกัน (คู่ริมนอกสุดเป็น 4 มม. ก่อน) ให้จุดศูนย์ถ่วงของกลุ่มลวดอยู่กลางหน้าตัดเสมอ (ผู้ใช้สั่ง)
// ถ้าส่วนใหญ่เป็นลวด 5 มม. (w5 > w4) ลวด 4 มม. ที่เป็นส่วนน้อยอยู่ตำแหน่งกลาง (ในสุดก่อน) ไม่ใช่ริมนอก (ผู้ใช้สั่ง 9 พ.ย. 2569)
function balanceSplit(pts, w4, w5 = 0) {
  const used = new Set(), key = (p) => p[0].toFixed(3) + "," + p[1].toFixed(3), pairs = [];
  pts.forEach((p) => { if (used.has(key(p))) return; used.add(key(p)); const q = pts.find((r) => r !== p && !used.has(key(r)) && Math.abs(r[0] + p[0]) < 1e-6 && Math.abs(r[1] + p[1]) < 1e-6); if (q) { used.add(key(q)); pairs.push([p, q]); } else pairs.push([p]); });
  const dist = (pr) => Math.abs(pr[0][0]) + Math.abs(pr[0][1]);
  // ลวด 5 มม. มากกว่า: ลวด 4 มม. อยู่ตรงกลางของกลุ่มลวด (ระหว่างเส้นริมกับเส้นใน) เช่นกลุ่มละ 3 เส้น 4 มม. คือเส้นกลาง
  // กลุ่ม = ลวดแถวเดียวกันที่ห่างกันเท่าระยะชิดสุด; กลุ่มน้อยกว่า 3 เส้นไม่มีเส้นกลาง ใช้ลำดับ ใน→นอก
  const score = new Map();
  if (w5 > w4) {
    const rows = {}; pts.forEach((p) => { (rows[p[1].toFixed(1)] = rows[p[1].toFixed(1)] || []).push(p); });
    Object.values(rows).forEach((row) => {
      row.sort((a, b) => a[0] - b[0]);
      const gaps = row.slice(1).map((p, i) => p[0] - row[i][0]), thr = gaps.length ? Math.min(...gaps) * 1.5 : 0;
      let cl = [row[0]]; const flush = () => { cl.forEach((p, i) => score.set(key(p), cl.length >= 3 ? Math.abs(i - (cl.length - 1) / 2) : 10)); };
      row.slice(1).forEach((p) => { if (p[0] - cl[cl.length - 1][0] <= thr + 1e-6) cl.push(p); else { flush(); cl = [p]; } });
      flush();
    });
  }
  const sc = (pr) => (score.has(key(pr[0])) ? score.get(key(pr[0])) : 10);
  pairs.sort((a, b) => (w5 > w4 ? sc(a) - sc(b) || dist(a) - dist(b) : dist(b) - dist(a)));
  const f4 = [], f5 = []; let n = w4;
  pairs.forEach((pr) => { if (n >= pr.length) { f4.push(...pr); n -= pr.length; } else f5.push(...pr); });
  return { w4: f4, w5: f5 };
}
// เสา 40 (I-40 / S-40): ลวดแถวนอก (ห่างผิว 35) ได้สูงสุด 8 เส้นต่อปีก (ซ้าย 4 ขวา 4 นับทีละ 35 มม. ตามเส้นบอกระยะในแบบ) ส่วนที่เกินเป็นแถวที่สอง (เข้ามาอีก 35) แถวล่างนับจากมุมซ้าย แถวบนหมุน 180° — ตำแหน่งแถวสองและการกระจายเป็นการสมมติ
function twoRow(w4, w5, B) {
  const hb = B / 2, yw = hb - 35, N = w4 + w5, k = Math.max(1, Math.round(N / 2)), m1 = Math.min(k, 8), m2 = k - m1;
  const row = (m, y) => { const bl = Math.ceil(m / 2), br = m - bl; return [...Array(bl)].map((_, i) => [-yw + 35 * i, y]).concat([...Array(br)].map((_, j) => [yw - 35 * j, y])); };
  const bot = row(m1, yw).concat(m2 ? row(m2, yw - 35) : []), all = bot.concat(bot.map(([x, y]) => [-x, -y])).sort((p, q) => Math.abs(q[0]) + Math.abs(q[1]) - Math.abs(p[0]) - Math.abs(p[1]));
  const bl1 = Math.ceil(m1 / 2);
  return { ...balanceSplit(all, w4, w5), n4: w4, n5: w5, std: false, per: k, bl: bl1, br: m1 - bl1, two: true };
}
// เสาสี่เหลี่ยม: ลวดรอบวงปลอก ห่างผิว 35 มม. — 4 มุมก่อน ที่เหลือแบ่งเท่าๆ กันตามด้านบน/ล่าง/ซ้าย/ขวา (ลวด 4 มม. ใช้ที่มุมก่อน) ตำแหน่งจริงในแบบไม่มีระบุ จึงเป็นการจัดเอง
function outerFive(all, w4, w5) {
  if (!(w4 > 0 && w5 > 0) || w5 % 2 || all.length !== w4 + w5) return null;
  const used = new Set(), pairs = [];
  all.forEach((p, i) => { if (used.has(i)) return; const j = all.findIndex((q, k) => k !== i && !used.has(k) && Math.abs(q[0] + p[0]) < 1e-6 && Math.abs(q[1] + p[1]) < 1e-6); if (j < 0) return; used.add(i); used.add(j); pairs.push([p, all[j]]); });
  if (pairs.length * 2 !== all.length) return null;
  pairs.sort((a, b) => Math.hypot(b[0][0], b[0][1]) - Math.hypot(a[0][0], a[0][1]));
  const five = pairs.slice(0, w5 / 2).flat(), four = pairs.slice(w5 / 2).flat();
  return { w4: four, w5: five };
}
function sqLayout(w4, w5, B, pat) {
  if (pat === "two") return twoRow(w4, w5, B);
  const N = w4 + w5, yw = B / 2 - 35;
  const pp = pat && pat[N];
  // เกณฑ์เดียวกับเสา I: ลวดอยู่แถวบน/ล่างแถวละ N/2 เส้น แบ่งสองฝั่งสมดุล (คู่ = ฝั่งละเท่ากัน • คี่ = 3+2 ทั้งสองฝั่งห่าง 3.5 ซม. ช่องว่างกลางแถวเหลือกว้าง) แถวบนหมุน 180° • ลวด 4 มม. อยู่กลางแถวระหว่าง 5 มม.
  rowBlock: if (N >= 6 && N % 2 === 0 && !(pp && pp.extra)) {
    const n = N / 2, nl = Math.ceil(n / 2), nr = n - nl, ps = 35; // เสาสี่เหลี่ยม: ทั้งสองฝั่งห่าง 3.5 ซม. (ช่องว่างกลางแถวกว้างพอสำหรับแย่ไวร์จี้ 60 มม.)
    const xs = [...Array(nl)].map((_, i) => -yw + 35 * i).concat([...Array(nr)].map((_, j) => yw - ps * j)).sort((p, q) => p - q);
    if (xs.some((x, i) => i > 0 && x - xs[i - 1] < 30)) break rowBlock; // แถวแน่นเกิน (ลวดชิด < 3 ซม.) → ใช้การกระจายรอบเสาแบบเดิม
    const mixed = w4 > 0 && w5 > 0 && w4 % 2 === 0, c = mixed ? w4 / 2 : 0, st = Math.floor((n - c) / 2);
    const bot = xs.map((x) => [x, yw]), top = bot.map(([x, y]) => [-x, -y]).sort((p, q) => p[0] - q[0]);
    const f4b = bot.filter((_, i) => mixed && i >= st && i < st + c), f4t = top.filter((p) => f4b.some((q) => Math.abs(q[0] + p[0]) < 1e-6));
    const all = top.concat(bot);
    if (!mixed) return { w4: w4 ? all : [], w5: w5 ? all : [], n4: w4, n5: w5, std: false, per: 0 };
    const f4 = f4b.concat(f4t), is4 = (p) => f4.some((q) => Math.abs(q[0] - p[0]) < 1e-6 && Math.abs(q[1] - p[1]) < 1e-6);
    return { w4: all.filter(is4), w5: all.filter((p) => !is4(p)), n4: w4, n5: w5, std: false, per: 0 };
  }
  if (pp) { // ตำแหน่งตามแบบ AutoCAD (ผู้ใช้ส่ง 7 พ.ย. 2569): แถวล่างตามรายการ L n = นับจากมุมซ้าย n×35 มม., R n = จากมุมขวา; แถวบนหมุน 180°; extra = แถวที่สอง (เข้ามา 35 มม.)
    const X = (t) => (t === "C" ? 0 : t[0] === "L" ? -yw + 35 * +t.slice(1) : yw - 35 * +t.slice(1)), bot = pp.row.map((t) => [X(t), yw]).concat((pp.extra || []).map(([t, r]) => [X(t), yw - 35 * r]));
    const all = bot.concat(bot.map(([x, y]) => [-x, -y])).sort((p, q) => Math.abs(q[0]) + Math.abs(q[1]) - Math.abs(p[0]) - Math.abs(p[1]));
    if (pp.f4 && w4 === pp.f4.length * 2) { // ระบุตำแหน่งลวด 4 มม. ในแถวล่าง (แถวบนหมุน 180°): 4 มม. อยู่กลางระหว่าง 5 มม. สองข้าง
      const f4 = pp.f4.map((t) => [X(t), yw]), f4all = f4.concat(f4.map(([x, y]) => [-x, -y])), is4 = (p) => f4all.some((q) => Math.abs(q[0] - p[0]) < 1e-6 && Math.abs(q[1] - p[1]) < 1e-6);
      return { w4: all.filter(is4), w5: all.filter((p) => !is4(p)), n4: w4, n5: w5, std: false, per: 0 };
    }
    return { ...(outerFive(all, w4, w5) || balanceSplit(all, w4, w5)), n4: w4, n5: w5, std: false, per: 0 };
  }
  const e = Math.max(0, N - 4), cnt = [0, 0, 0, 0]; // บน ล่าง ซ้าย ขวา
  for (let i = 0; i < e; i++) cnt[i % 4]++;
  const along = (m) => Array.from({ length: m }, (_, i) => -yw + ((i + 1) * 2 * yw) / (m + 1));
  const pts = [[-yw, -yw], [yw, yw], [yw, -yw], [-yw, yw]]; // มุม: ซ้ายบน ขวาล่าง ขวาบน ซ้ายล่าง (กระจายแนวทแยง)
  along(cnt[0]).forEach((x) => pts.push([x, -yw])); along(cnt[1]).forEach((x) => pts.push([x, yw]));
  along(cnt[2]).forEach((y) => pts.push([-yw, y])); along(cnt[3]).forEach((y) => pts.push([yw, y]));
  // เสาสี่เหลี่ยม 8 เส้น (4 มม. 4 + 5 มม. 4) อยู่แถวเดียวกันรอบเสา: 5 มม. ที่มุม (ด้านนอก) 4 มม. กลางด้าน (ด้านใน) สมมาตรสมดุล (ผู้ใช้สั่ง S22)
  return { ...(outerFive(pts, w4, w5) || balanceSplit(pts, w4, w5)), n4: w4, n5: w5, std: false, per: 0 };
}
export function wireLayout(w4, w5, B = 220, sq = false, wl, pat, p4, fo) {
  if (sq) return sqLayout(w4, w5, B, pat);
  if (pat === "two") return twoRow(w4, w5, B);
  const cyv = (fo && fo.cy) || 35, exv = (fo && fo.ex) || 35, ppv = (fo && fo.wp) || 35;
  const hb = B / 2, yw = hb - cyv; // แถวลวดห่างผิว 35 มม. (3.5 ซม.) หน้าตัดโรงงานกำหนดเอง
  if (fo && w4 + w5 === 3) { const xe = hb - exv, pts = [[-xe, -yw], [xe, -yw], [0, yw]]; return { w4: w4 ? pts : [], w5: w5 ? pts : [], n4: w4, n5: w5, std: false, per: 2, bl: 1, br: 1, pitch: ppv, cyv, exv }; } // I-15 โรงงาน 3 เส้น: บน 2 (ขอบทั้งสองข้าง) ล่าง 1 (กลาง)
  if (!fo && w4 === 4 && w5 === 2) return { w4: [[-yw, -yw], [yw, -yw], [-yw, yw], [yw, yw]], w5: [[-hb + 70, -yw], [hb - 70, yw]], n4: 4, n5: 2, std: true };
  if (!fo && w4 === 2 && w5 === 2) return { w4: [[-yw, -yw], [yw, yw]], w5: [[yw, -yw], [-yw, yw]], n4: 2, n5: 2, std: false, per: 2 }; // I-18: ลวด 4 มม. กับ 5 มม. อย่างละ 1 เส้นต่อแถว (สลับแนวทแยง — ยังไม่ยืนยันจากแบบ)
  // แถวล่าง: ซ้าย bl เส้น (นับจากขอบซ้ายทีละ 35 มม.) ขวา br เส้น (นับจากขอบขวา) • แถวบนหมุน 180° (ซ้ายบน = br, ขวาบน = bl)
  // bl ตามแบบ DXF (เส้นบอกระยะ 3.5 ซม. ในภาพ DETAIL OF PC.WIRES: I-18=1, I-26=3, I-30=3, I-35=2) ถ้าไม่ระบุใช้ครึ่งปัดขึ้น (I-22 ตามแบบ AutoCAD)
  const k = Math.max(1, Math.round((w4 + w5) / 2)), p = k === 4 && p4 ? p4 : ppv, bl = k === 4 && p4 ? 2 : k === 3 ? 1 : !fo && k >= 5 ? Math.ceil(k / 2) : k > 1 ? Math.min(k - 1, Math.max(1, wl ?? Math.ceil(k / 2))) : k, br = k - bl; // ต้องมีลวดทุกมุม (ซ้ายและขวาของแต่ละแถวอย่างน้อยด้านละ 1 เส้น) — ผู้ใช้สั่ง
  // หน้าตัดมอก. 5 เส้นขึ้นไปต่อแถว: แบ่งสองฝั่งให้สมดุล (คู่ = ฝั่งละเท่ากัน • คี่ = 3 กับ 2) ฝั่งที่มีน้อยกว่า วางห่างกันให้ช่วงกว้างเท่าฝั่งมาก (3 เส้นห่าง 3.5 ซม. = 2 เส้นห่าง 7 ซม.)
  const ps = !fo && br >= 2 && br < bl ? (p * (bl - 1)) / (br - 1) : p;
  const bot = [...Array(bl)].map((_, i) => -hb + exv + p * i).concat([...Array(br)].map((_, j) => hb - exv - ps * j)).sort((p, q) => p - q);
  const top = bot.map((x) => -x).sort((p, q) => p - q);
  const all = top.map((x) => [x, -yw]).concat(bot.map((x) => [x, yw]));
  if (w4 > 0 && w5 > 0) { // ลวดสองขนาด: 4 มม. อยู่ที่มุม/ริมนอกสุดก่อน ที่เหลือเป็น 5 มม. (ตำแหน่งจริงในแบบไม่ระบุ — จัดเอง)
    const ord = all.map((p, i) => [p, i]).sort((p, q) => Math.abs(q[0][0]) - Math.abs(p[0][0]) || p[0][1] - q[0][1] || p[1] - q[1]).map((t) => t[0]);
    return { ...balanceSplit(all, w4, w5), n4: w4, n5: w5, std: false, per: k, bl, br, pitch: p, pitchS: ps, cyv, exv };
  }
  return { w4: w4 ? all : [], w5: w5 ? all : [], n4: w4, n5: w5, std: false, per: k, bl, br, pitch: p, pitchS: ps, cyv, exv };
}

// แบ่งเป็น n ท่อนอัตโนมัติ: เมตรเต็มเท่ากัน เศษไปเพิ่มท่อนท้าย (17 ม. 2 ท่อน → 8+9, 19 → 9+10, 28 ม. 3 ท่อน → 9+9+10)
export function autoSplit(L, n = 2) {
  const base = Math.floor(L / n + 1e-9), lens = Array(n).fill(base);
  let extra = r2(L - base * n);
  for (let i = n - 1; i >= 0 && extra >= 1 - 1e-9; i--) { lens[i] += 1; extra = r2(extra - 1); }
  lens[n - 1] = r2(lens[n - 1] + extra);
  return lens.map(r2);
}

// input = { section, L, pieces (1|2), split ([a,b] ใส่เอง หรือว่าง), full (แบบเต็ม), joint (มีหัวต่อ), extras [{d,n,len}], shoulder (ระยะจากหัว ม. หรือว่าง), project {pj,ow,lo} }
export const MICRO_LEN = 1.5; // ความยาวท่อนไมโครไพล์ (ม.)
export const MAX_SEG = 30; // ไมโครไพล์: ท่อนต่อกันได้สูงสุด
const r3 = (v) => Math.round(v * 1000) / 1000;
export const microSpiral = (s, len) => ({ ...s, endLen: Math.min(s.endLen, r2(len * 0.27)), nearLen: 0, midStep: s.nearStep }); // ท่อนสั้น: ปลายใช้ระยะโซนหัวของหน้าตัดนั้น ส่วนที่เหลือใช้ระยะโซนถัดจากหัว (ไม่มีโซนกลาง)
// ลวดบน/ล่างไม่เท่ากัน (เสาบ่า): cw = { t4, b4, t5, b5 } จำนวนลวด 4 มม./5 มม. แถวบน/ล่าง
export function cwNorm(cw) {
  if (!cw) return null;
  const n = (v) => Math.max(0, Math.min(20, Math.floor(+v || 0))), o = { t4: n(cw.t4), b4: n(cw.b4), t5: n(cw.t5), b5: n(cw.b5) };
  return o.t4 + o.b4 + o.t5 + o.b5 > 0 ? o : null;
}
export function cwText(cw) { // เช่น "บน 2-ล่าง 5 (5mm.)" หรือ "บน 2x4mm.+2x5mm. ล่าง 10x5mm."
  const row = (n4, n5) => (n4 && n5 ? n4 + "x4mm.+" + n5 + "x5mm." : n4 ? n4 + "x4mm." : n5 ? n5 + "x5mm." : "0");
  const o4 = cw.t4 + cw.b4, o5 = cw.t5 + cw.b5;
  if (o4 === 0 || o5 === 0) return `บน ${cw.t4 + cw.t5}-ล่าง ${cw.b4 + cw.b5} (${o4 ? 4 : 5}mm.)`;
  return `บน ${row(cw.t4, cw.t5)} ล่าง ${row(cw.b4, cw.b5)}`;
}
// ตำแหน่งลวดแบบกำหนดเอง: ต่อแถวไม่เกิน 7 เส้น (ลวดมุมก่อน ที่เหลือแบ่งเท่ากัน) เกินนั้นขึ้นแถวที่สองถัดเข้าไป • ลวด 4 มม. อยู่ริมนอกก่อน
export function customLayout(cw, B = 220) {
  const hb = B / 2, yw = hb - 35, xe = hb - 35, w4 = [], w5 = [], rowsX = { top: [], bot: [] };
  const xsOf = (m) => (m <= 0 ? [] : m === 1 ? [0] : m === 2 ? [-xe, xe] : [...Array(m)].map((_, i) => -xe + (2 * xe * i) / (m - 1))); // มีตั้งแต่ 2 เส้น = ลวดมุมซ้าย/ขวาก่อนเสมอ ที่เหลือแบ่งระยะเท่ากันตรงกลาง
  const row = (n4, n5, y, key) => {
    const m = n4 + n5, m1 = Math.min(7, m), m2 = m - m1, sgn = Math.sign(y);
    [[m1, y, 0], [m2, y - sgn * 35, 1]].forEach(([k, yy, second]) => {
      if (!k) return;
      const xs = xsOf(k), ord = xs.map((x, i) => [x, i]).sort((p, q) => Math.abs(q[0]) - Math.abs(p[0]) || p[1] - q[1]);
      const take4 = second ? Math.max(0, n4 - m1) : Math.min(n4, k);
      ord.forEach(([x], j) => { (j < take4 ? w4 : w5).push([x, yy]); });
      if (!second) rowsX[key] = xs.slice().sort((p, q) => p - q);
    });
  };
  row(cw.t4, cw.t5, -yw, "top"); row(cw.b4, cw.b5, yw, "bot");
  const per = Math.max(rowsX.top.length, rowsX.bot.length);
  return { w4, w5, n4: cw.t4 + cw.b4, n5: cw.t5 + cw.b5, std: false, per, bl: Math.ceil(per / 2), br: Math.floor(per / 2), pitch: 35, cyv: 35, exv: 35, custom: true, cw, topX: rowsX.top, botX: rowsX.bot };
}
export function planPile(input) {
  const sec = PILE_SECTIONS[input.section];
  const warn = [];
  if (!sec) return { sec: null, pieces: [], rows: [], warn: ["ยังไม่มีข้อมูลหน้าตัดนี้"], title: "" };
  const joint = input.joint !== false;
  const cw = +input.shoulder > 0 && sec.shoulder !== false && !input.full ? cwNorm(input.cw) : null, WL = (rule, ...a) => (rule && rule.cw ? customLayout(rule.cw, sec.geo ? sec.geo.B : 220) : wireLayout(...a));
  const full = !!input.full;
  const L = r2(+input.L || 0);
  let pieces = [], micro = false, segN = 0;
  if (full) {
    pieces = [{ full: true, len: null, mid: null }];
  } else {
    const np = input.pieces > 1 ? Math.min(MAX_SEG, Math.floor(input.pieces)) : 1;
    if (!(L >= sec.minL && L <= sec.maxL * np)) warn.push(`ความยาว ${m2(L)} ม. อยู่นอกช่วง ${m2(sec.minL)}–${m2(sec.maxL * np)} ม.`);
    let lens = [L];
    if (np > 1) {
      const sp = Array.isArray(input.split) && input.split.length === np && input.split.every((v) => +v > 0) ? input.split.map((v) => r2(+v)) : autoSplit(L, np);
      const sum = r2(sp.reduce((t, v) => t + v, 0));
      if (Math.abs(sum - L) > 0.005) warn.push(`ความยาวรวมของ ${np} ท่อน ${m2(sum)} ม. ไม่เท่ากับความยาวรวม ${m2(L)} ม.`);
      lens = sp; segN = np;
    }
    micro = np > 1 && lens.every((v) => Math.abs(v - MICRO_LEN) < 1e-9); // ไมโครไพล์ = ทุกท่อนยาว 1.50 ม. (ท่อนต่อกันตั้งแต่ 2 ท่อน)
    if (micro) lens = [...new Set(lens)]; // ไมโครไพล์: วาดเฉพาะท่อนตัวอย่าง (ท่อนยาวเท่ากันรวมเป็นแบบเดียว)
    pieces = lens.map((len) => {
      const rule = ruleFor(sec, len, input.wires || (np > 1 && sec.microWires));
      if (len < sec.minL || len > sec.maxL) warn.push(`ท่อนยาว ${m2(len)} ม. อยู่นอกช่วง ${m2(sec.minL)}–${m2(sec.maxL)} ม. ของตารางลวด`);
      const s = micro ? microSpiral(sec.spiral, len) : sec.spiral, ends = 2 * (s.endLen + s.nearLen);
      if (len <= ends) warn.push(`ท่อนยาว ${m2(len)} ม. สั้นเกินกว่าจะมีส่วนกลาง @${m2(s.midStep)}`);
      return { full: false, len, mid: r2(len - ends), rule, spiral: micro ? s : undefined };
    });
  }
  if (cw) pieces.forEach((p) => { p.rule = { ...(p.rule || {}), w4: cw.t4 + cw.b4, w5: cw.t5 + cw.b5, cw }; });
  const shortIdx = pieces.reduce((bi, p, i) => (p.len < pieces[bi].len ? i : bi), 0) + 1; // ไม่ได้เลือกท่อน = ท่อนสั้นที่สุดก่อน (เท่ากัน = ท่อนบน)
  // เหล็กเสริมพิเศษ: ความยาวว่าง = ยาวเท่าท่อน
  const extras = (full || sec.extras === false ? [] : input.extras || []).filter((e) => +e.d > 0 && +e.n > 0).map((e) => ({ d: +e.d, n: Math.floor(+e.n), pieces: +e.pieces < 0 ? "all" : +e.pieces > 0 ? Math.floor(+e.pieces) : (input.pieces > 1 ? shortIdx : "all"), len: +e.len > 0 ? r2(+e.len) : null }));
  extras.forEach((e) => { if (e.n % 2) warn.push(`เหล็กเสริม DB${e.d} ${e.n} เส้น เป็นเลขคี่ จัดวางบน/ล่างไม่เท่ากัน`); });
  // เหล็กเสริมแต่ละรายการใช้กับ "ทุกท่อน" หรือท่อนที่ระบุ (นับจากท่อนบน = 1)
  extras.forEach((e) => { if (e.pieces !== "all" && e.pieces > pieces.length) warn.push(`เหล็กเสริม DB${e.d} ระบุท่อนที่ ${e.pieces} แต่มีแค่ ${pieces.length} ท่อน`); });
  pieces.forEach((p, i) => { p.extras = extras.filter((e) => e.pieces === "all" || e.pieces === i + 1); });
  // ท่อนที่ใส่เหล็กเสริมแสดงอยู่ด้านบนเสมอ (ท่อนอื่นเรียงตามเดิมต่อท้าย)
  if (pieces.length > 1 && pieces.some((p) => p.extras.length) && !pieces.every((p) => p.extras.length)) pieces = [...pieces.filter((p) => p.extras.length), ...pieces.filter((p) => !p.extras.length)];
  // ชุดหน้าตัด (config): ท่อนที่ลวด PC และเหล็กเสริมเหมือนกันรวมเป็นหน้าตัดเดียว ต่างกันแยกเป็น A, B (A = ชุดที่ไม่มีเหล็กเสริมก่อน แล้วเรียงตามท่อนจากบน)
  // เกิน 2 ชุด (หน้าตัดวางไม่พอ) → แบ่งตามเหล็กเสริมอย่างเดียว (A ไม่มี / B มี) และให้ลวดดูตาราง
  const wk = (p) => (p.rule ? p.rule.w4 + "/" + p.rule.w5 : "x"), ek = (p) => p.extras.map((e) => e.d + "x" + e.n + "x" + (e.len || "L")).join("|");
  const grp = (keyFn) => { const m = new Map(); pieces.forEach((p, i) => { const k = keyFn(p); if (!m.has(k)) m.set(k, { key: k, idx: [], first: p }); m.get(k).idx.push(i); }); return [...m.values()].sort((a, b) => (a.first.extras.length > 0) - (b.first.extras.length > 0)); };
  let cfgs = full ? [] : grp((p) => wk(p) + "#" + ek(p)), manyCfg = false;
  if (cfgs.length > 2) { cfgs = grp((p) => (p.extras.length ? ek(p) : "")); manyCfg = true; if (cfgs.length > 2) cfgs = [cfgs[0], { key: "rest", idx: cfgs.slice(1).flatMap((g) => g.idx), first: cfgs[1].first }]; }
  const configs = cfgs.map((g, i) => ({ letter: "AB"[i], idx: g.idx, wires: wk(g.first), extras: g.first.extras, rule: g.first.rule || null, layout: g.first.rule ? WL(g.first.rule, g.first.rule.w4, g.first.rule.w5, sec.geo ? sec.geo.B : 220, !!(sec.geo && sec.geo.sq), sec.geo && sec.geo.wl, sec.geo && (sec.geo.two ? "two" : sec.geo.pat), sec.geo && sec.geo.p4, sec.fac && !sec.geo.sq ? sec.geo : undefined) : null, simple: manyCfg }));
  configs.forEach((cf) => cf.idx.forEach((i) => { pieces[i].cfg = cf.letter; }));
  const kinds = { A: true, B: configs.length > 1 };
  // บ่า: อ้างระยะจากหัวเสา (ท่อนบน)
  let shoulder = null;
  if (+input.shoulder > 0 && sec.shoulder !== false) {
    const at = r2(+input.shoulder), top = pieces[0];
    shoulder = { at, ...SHOULDER_STD };
    if (!full && top && at >= top.len) warn.push(`ระยะบ่า ${m2(at)} ม. เกินความยาวท่อนบน ${m2(top.len)} ม.`);
  }
  // ตารางลวด: แถวตามความยาวแต่ละท่อน (ท่อนยาวเท่ากันรวมแถว) หรือทั้งตารางถ้าเป็นแบบเต็ม
  let rows = [];
  if (full) {
    let from = sec.minL;
    rows = sec.rules.map((r) => { const row = { label: `${m2(from)}–${m2(r.to)} m.`, w4: r.w4, w5: r.w5, dowel: r.dowel }; from = r.to + 1; return row; });
  } else {
    const seen = new Set();
    pieces.forEach((p) => { if (!seen.has(p.len)) { seen.add(p.len); rows.push({ label: `${m2(p.len)} m.`, w4: p.rule?.w4 ?? 0, w5: p.rule?.w5 ?? 0, dowel: p.rule?.dowel ?? null }); } });
  }
  const sz = `${sec.label} ${sec.size.replace("x", "x")}`;
  const lenTxt = full ? "1.00-20.00" : m2(L);
  let jt = joint ? (input.pieces > 1 && !full ? `${pieces.length} ท่อนต่อเชื่อม ${pieces.map((p) => r2(p.len)).join("+")}` : "มีหัวต่อ") : "ไม่มีหัวต่อเชื่อม";
  if (full) jt = "มีหัวต่อ";
  const xl = (e) => { if (e.len) return `x${m2(e.len)}m.`; if (full) return "xLm."; const ls = [...new Set(pieces.filter((p) => p.extras.includes(e)).map((p) => p.len))]; return `x${ls.map(m2).join("/")}m.`; };
  const xt = extras.map((e) => `${e.n}-DB${e.d}${xl(e)}`).join(" ");
  if (micro) jt = `micropile ${segN} ท่อนต่อเชื่อม`;
  const title = `PC.PILE ${sz}x${lenTxt}m. (${jt})${xt ? " " + xt : ""}${shoulder ? ` มีบ่าที่ระยะ${m2(shoulder.at)}m.` : ""}${cw ? " ลวด PCW " + cwText(cw) : ""} ${sec.std}`;
  const r0 = pieces[0] && pieces[0].rule, layout = r0 ? WL(r0, r0.w4, r0.w5, sec.geo ? sec.geo.B : 220, !!(sec.geo && sec.geo.sq), sec.geo && sec.geo.wl, sec.geo && (sec.geo.two ? "two" : sec.geo.pat), sec.geo && sec.geo.p4, sec.fac && !sec.geo.sq ? sec.geo : undefined) : null;
  return { sec: micro && pieces[0] ? { ...sec, spiral: pieces[0].spiral } : sec, micro, segN, full, joint, pieces, extras, kinds, configs, layout, shoulder, rows, warn, title, L, project: input.project || {} };
}
