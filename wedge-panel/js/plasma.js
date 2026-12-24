// © 2569 นุกูล ยอดเทียน — สร้างเพื่อบริษัท ร่วมมิตรคอนกรีต(บางเลน) จำกัด สงวนลิขสิทธิ์
// แท็บ "ตัดพลาสม่า": อ่าน DXF → เส้นพื้นฐาน (LINE / ARC / CIRCLE) → วงปิด → จัดวางบนแผ่นเหล็ก (แรสเตอร์) → ส่งออก DXF
// หน่วยทั้งหมด = มม. • แกน X = ความยาวแผ่น (6096) • แกน Y = ความกว้างแผ่น (1524) • จุดกำเนิดอยู่มุมซ้ายล่างของแผ่น

const D2R = Math.PI / 180, TAU = Math.PI * 2;
const r3 = (v) => Math.round(v * 1000) / 1000;

// ───────────────────────── อ่าน DXF ─────────────────────────
// prim: { t: "L", x1, y1, x2, y2 } | { t: "C", cx, cy, r } | { t: "A", cx, cy, r, a1, a2 } (a1→a2 ทวนเข็ม องศา)
const norm360 = (a) => ((a % 360) + 360) % 360;

function bulgeArc(p1, p2, b) {
  const dx = p2[0] - p1[0], dy = p2[1] - p1[1], c = Math.hypot(dx, dy);
  if (c < 1e-9) return null;
  if (Math.abs(b) < 1e-9) return { t: "L", x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1] };
  const th = 4 * Math.atan(b), k = c / 2 / Math.tan(th / 2), r = Math.abs(c / (2 * Math.sin(th / 2)));
  const cx = (p1[0] + p2[0]) / 2 + (-dy / c) * k, cy = (p1[1] + p2[1]) / 2 + (dx / c) * k;
  const aS = Math.atan2(p1[1] - cy, p1[0] - cx) / D2R, aE = Math.atan2(p2[1] - cy, p2[0] - cx) / D2R;
  return b > 0 ? { t: "A", cx, cy, r, a1: norm360(aS), a2: norm360(aE) } : { t: "A", cx, cy, r, a1: norm360(aE), a2: norm360(aS) };
}

function polyPrims(pts, closed) { // pts = [[x,y,bulge]]
  const out = [], n = pts.length, last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) { const a = pts[i], b = pts[(i + 1) % n], pr = bulgeArc(a, b, a[2] || 0); if (pr) out.push(pr); }
  return out;
}

function xfPrim(p, c, s, tx, ty, sc = 1) {
  const X = (x, y) => [c * x * sc - s * y * sc + tx, s * x * sc + c * y * sc + ty], th = Math.atan2(s, c) / D2R;
  if (p.t === "L") { const a = X(p.x1, p.y1), b = X(p.x2, p.y2); return { t: "L", x1: a[0], y1: a[1], x2: b[0], y2: b[1] }; }
  const o = X(p.cx, p.cy);
  if (p.t === "C") return { t: "C", cx: o[0], cy: o[1], r: p.r * Math.abs(sc) };
  return { t: "A", cx: o[0], cy: o[1], r: p.r * Math.abs(sc), a1: norm360(p.a1 + th), a2: norm360(p.a2 + th) };
}

export function parseDxf(text) {
  const lines = String(text).replace(/^\uFEFF/, "").split(/\r?\n/), recs = []; let cur = null;
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = parseInt(lines[i].trim(), 10), val = lines[i + 1].trim();
    if (Number.isNaN(code)) continue;
    if (code === 0) { cur = { t: val, g: [] }; recs.push(cur); } else if (cur) cur.g.push([code, val]);
  }
  const num = (g, code, def = 0) => { const f = g.find((q) => q[0] === code); return f ? parseFloat(f[1]) : def; };
  const warns = new Set(), blocks = {}; let ignored = 0;
  // แยกส่วน ENTITIES และ BLOCKS
  let sec = "", ents = [], blk = null;
  for (let i = 0; i < recs.length; i++) {
    const r = recs[i];
    if (r.t === "SECTION") { const nm = r.g.find((q) => q[0] === 2); sec = nm ? nm[1] : ""; continue; }
    if (r.t === "ENDSEC") { sec = ""; continue; }
    if (sec === "BLOCKS") {
      if (r.t === "BLOCK") { blk = { name: (r.g.find((q) => q[0] === 2) || [0, ""])[1], bx: num(r.g, 10), by: num(r.g, 20), ents: [] }; blocks[blk.name] = blk; }
      else if (r.t === "ENDBLK") blk = null;
      else if (blk) blk.ents.push(r);
    } else if (sec === "ENTITIES") ents.push(r);
  }
  const fromEnts = (list, depth) => {
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const e = list[i], g = e.g;
      if (e.t === "LINE") out.push({ t: "L", x1: num(g, 10), y1: num(g, 20), x2: num(g, 11), y2: num(g, 21) });
      else if (e.t === "CIRCLE") out.push({ t: "C", cx: num(g, 10), cy: num(g, 20), r: num(g, 40) });
      else if (e.t === "ARC") { const a1 = norm360(num(g, 50)), a2 = norm360(num(g, 51)); out.push({ t: "A", cx: num(g, 10), cy: num(g, 20), r: num(g, 40), a1, a2 }); }
      else if (e.t === "LWPOLYLINE") {
        const pts = []; for (const [c, v] of g) { if (c === 10) pts.push([parseFloat(v), 0, 0]); else if (c === 20 && pts.length) pts[pts.length - 1][1] = parseFloat(v); else if (c === 42 && pts.length) pts[pts.length - 1][2] = parseFloat(v); }
        out.push(...polyPrims(pts, (num(g, 70) & 1) === 1));
      } else if (e.t === "POLYLINE") {
        const pts = []; let j = i + 1; while (j < list.length && list[j].t !== "SEQEND") { if (list[j].t === "VERTEX") pts.push([num(list[j].g, 10), num(list[j].g, 20), num(list[j].g, 42)]); j++; }
        i = j; out.push(...polyPrims(pts, (num(g, 70) & 1) === 1));
      } else if (e.t === "SPLINE") {
        const fit = [], ctl = []; for (let k = 0; k < g.length; k++) { if (g[k][0] === 11) fit.push([parseFloat(g[k][1]), 0]); else if (g[k][0] === 21 && fit.length) fit[fit.length - 1][1] = parseFloat(g[k][1]); else if (g[k][0] === 10) ctl.push([parseFloat(g[k][1]), 0]); else if (g[k][0] === 20 && ctl.length) ctl[ctl.length - 1][1] = parseFloat(g[k][1]); }
        const pts = (fit.length >= 2 ? fit : ctl).map((q) => [q[0], q[1], 0]); warns.add("มีเส้น SPLINE (ประมาณเป็นเส้นตรง) แนะนำให้แปลงเป็น ARC/POLYLINE ก่อน"); out.push(...polyPrims(pts, (num(g, 70) & 1) === 1));
      } else if (e.t === "ELLIPSE") {
        const cx = num(g, 10), cy = num(g, 20), mx = num(g, 11), my = num(g, 21), ratio = num(g, 40, 1), s0 = num(g, 41, 0), s1 = num(g, 42, TAU), mj = Math.hypot(mx, my), ang = Math.atan2(my, mx), pts = [];
        let sw = s1 - s0; if (sw <= 0) sw += TAU; const n = Math.max(16, Math.ceil((sw / TAU) * 96)); warns.add("มีเส้น ELLIPSE (ประมาณเป็นเส้นตรง)");
        for (let k = 0; k <= n; k++) { const t = s0 + (sw * k) / n, ex = mj * Math.cos(t), ey = mj * ratio * Math.sin(t); pts.push([cx + ex * Math.cos(ang) - ey * Math.sin(ang), cy + ex * Math.sin(ang) + ey * Math.cos(ang), 0]); }
        out.push(...polyPrims(pts, false));
      } else if (e.t === "INSERT" && depth < 4) {
        const b = blocks[(g.find((q) => q[0] === 2) || [0, ""])[1]];
        if (b) {
          const sc = num(g, 41, 1), th = num(g, 50, 0) * D2R, c = Math.cos(th), sn = Math.sin(th), ix = num(g, 10), iy = num(g, 20);
          if (Math.abs(Math.abs(sc) - Math.abs(num(g, 42, sc))) > 1e-9) warns.add("มี INSERT ที่ย่อขยายไม่เท่ากันทั้งสองแกน (ใช้สเกลแกน X)");
          for (const p of fromEnts(b.ents, depth + 1)) out.push(xfPrim(xfPrim(p, 1, 0, -b.bx, -b.by), c, sn, ix, iy, sc));
        }
      } else if (!["SEQEND", "VERTEX", "ENDBLK"].includes(e.t)) { ignored++; }
    }
    return out;
  };
  const prims = fromEnts(ents, 0).filter((p) => (p.t === "L" ? Math.hypot(p.x2 - p.x1, p.y2 - p.y1) > 1e-6 : p.r > 1e-6));
  if (ignored) warns.add(`ข้ามวัตถุที่ไม่ใช่เส้นตัด ${ignored} รายการ (ข้อความ/ขนาด/แฮชชิ่ง ฯลฯ)`);
  return { prims, warns: [...warns] };
}

// ───────────────────────── เรขาคณิต ─────────────────────────
const arcSweep = (p) => { let s = norm360(p.a2) - norm360(p.a1); if (s <= 1e-9) s += 360; return s; };
const arcPt = (p, a) => [p.cx + p.r * Math.cos(a * D2R), p.cy + p.r * Math.sin(a * D2R)];

// เก็บจุดตามเส้น (ส่วนโค้งแบ่งตามความคลาดเคลื่อน sag มม.) ตามทิศ forward / ย้อนกลับ
export function samplePrim(p, fwd = true, sag = 0.25) {
  if (p.t === "L") return fwd ? [[p.x1, p.y1], [p.x2, p.y2]] : [[p.x2, p.y2], [p.x1, p.y1]];
  const sw = p.t === "C" ? 360 : arcSweep(p), a0 = p.t === "C" ? 0 : p.a1, step = 2 * Math.acos(Math.max(0, 1 - Math.min(sag, p.r * 0.5) / p.r)) / D2R, n = Math.max(p.t === "C" ? 24 : 2, Math.ceil(sw / Math.max(step, 1))), pts = [];
  for (let i = 0; i <= n; i++) pts.push(arcPt(p, a0 + (sw * i) / n));
  return fwd ? pts : pts.reverse();
}
const ends = (p) => (p.t === "L" ? [[p.x1, p.y1], [p.x2, p.y2]] : [arcPt(p, p.a1), arcPt(p, p.a2)]);
const polyArea = (pts) => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const inPoly = (pt, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < ((b[0] - a[0]) * (pt[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };

// ต่อเส้นเป็นวงปิด (วงกลม = วงในตัวเอง) • คืน { loops: [[x,y]...], parts: [{pts, prims}], open: จำนวนสายเส้นที่ไม่ปิด }
export function buildLoops(prims, tol = 0.05) {
  const items = [], segs = [];
  for (const p of prims) { if (p.t === "C") items.push({ pts: samplePrim(p).slice(0, -1), prims: [p] }); else segs.push(p); }
  const used = new Array(segs.length).fill(false), E = segs.map(ends); let open = 0;
  const near = (a, b) => Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol;
  // ดัชนีปลายเส้นตามช่องตาราง ให้ไฟล์ใหญ่ (หลายพันเส้น) ไม่ช้า
  const cell = Math.max(tol * 4, 0.2), key = (p) => Math.round(p[0] / cell) + "," + Math.round(p[1] / cell), idx = new Map();
  E.forEach((e, k) => { for (let q = 0; q < 2; q++) { const kk = key(e[q]); if (!idx.has(kk)) idx.set(kk, []); idx.get(kk).push([k, q]); } });
  const find = (pt) => { const cx = Math.round(pt[0] / cell), cy = Math.round(pt[1] / cell); for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const l = idx.get(cx + dx + "," + (cy + dy)); if (l) for (const [k, q] of l) if (!used[k] && near(E[k][q], pt)) return [k, q]; } return null; };
  for (let s = 0; s < segs.length; s++) {
    if (used[s]) continue; used[s] = true;
    let pts = samplePrim(segs[s], true), chain = [segs[s]], revs = [false]; const start = E[s][0]; let end = E[s][1], closed = near(start, end);
    while (!closed) {
      const f = find(end); if (!f) break;
      const [k, q] = f; used[k] = true; const rev = q === 1; pts = pts.concat(samplePrim(segs[k], !rev).slice(1)); chain.push(segs[k]); revs.push(rev); end = rev ? E[k][0] : E[k][1]; closed = near(start, end);
    }
    if (closed && pts.length >= 4) items.push({ pts: pts.slice(0, -1), prims: chain, revs }); else open++;
  }
  return { loops: items.map((i) => i.pts), parts: items, open };
}

// พื้นที่จริง (หักรู): วงที่ซ้อนกันเป็นชั้นๆ เครื่องหมายสลับ (even-odd)
export function loopsArea(loops) {
  let tot = 0; const A = loops.map((l) => Math.abs(polyArea(l)));
  loops.forEach((l, i) => { let depth = 0; loops.forEach((m, j) => { if (j !== i && A[j] > A[i] && inPoly(l[0], m)) depth++; }); tot += depth % 2 === 0 ? A[i] : -A[i]; });
  return Math.max(0, tot);
}

export const bboxOf = (pts) => { let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18; for (const p of pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; } return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 }; };

// สร้างชิ้นงานจากเส้น (หน่วยมม. คูณ scale มาแล้ว): { name, prims, loops, area, bbox, open }
// หมุนแบบชิ้นงาน 90° ทวนเข็ม (ใช้ให้ตัว I ตั้งในภาพแนวตั้ง)
export const rotatePrims90 = (prims) => prims.map((p) => (p.t === "L" ? { ...p, x1: -p.y1, y1: p.x1, x2: -p.y2, y2: p.x2 } : p.t === "C" ? { ...p, cx: -p.cy, cy: p.cx } : { ...p, cx: -p.cy, cy: p.cx, a1: p.a1 + 90, a2: p.a2 + 90 }));
export const scalePrims = (prims, sc) => (sc === 1 ? prims : prims.map((p) => xfPrim(p, 1, 0, 0, 0, sc)));

export function makePart(name, prims0, scale = 1) {
  const prims = scale === 1 ? prims0 : prims0.map((p) => xfPrim(p, 1, 0, 0, 0, scale));
  let { loops, open } = buildLoops(prims); const loops0 = loops.length;
  let all = []; for (const p of prims) all = all.concat(samplePrim(p));
  if (!all.length) return null;
  const bb = bboxOf(all);
  if (!loops.length) loops = [[[bb.x0, bb.y0], [bb.x1, bb.y0], [bb.x1, bb.y1], [bb.x0, bb.y1]]]; // ไม่มีวงปิด → ใช้กรอบสี่เหลี่ยมแทน
  const area = loopsArea(loops);
  return { name, prims, loops, area, bbox: bb, open, boundsOnly: open > 0 && !loops0 };
}

export function rectPart(w, h, name) {
  const prims = [{ t: "L", x1: 0, y1: 0, x2: w, y2: 0 }, { t: "L", x1: w, y1: 0, x2: w, y2: h }, { t: "L", x1: w, y1: h, x2: 0, y2: h }, { t: "L", x1: 0, y1: h, x2: 0, y2: 0 }];
  return makePart(name || `สี่เหลี่ยม ${w}x${h}`, prims, 1);
}

// แยกไฟล์ที่มีชิ้นงานหลายชิ้น (เช่น ผังวางเดิมบนแผ่น) → ชิ้นงานต่างแบบ + จำนวน • กรอบแผ่น (สี่เหลี่ยมขนาดเท่าแผ่น/ออฟเซ็ต) ตัดทิ้ง
// คืน { designs: [{ prims, qty, w, h, area, holes }], frames, open }
export function splitParts(prims, o = {}) {
  const sheetW = o.sheetW || 6096, sheetH = o.sheetH || 1524, margin = o.margin ?? 6, { parts: items, open } = buildLoops(prims);
  const info = items.map((it, i) => { const bb = bboxOf(it.pts); return { i, it, bb, a: Math.abs(polyArea(it.pts)) }; });
  const sizeIs = (bb, W, H) => (Math.abs(bb.w - W) < 1.5 && Math.abs(bb.h - H) < 1.5) || (Math.abs(bb.w - H) < 1.5 && Math.abs(bb.h - W) < 1.5);
  let frames = 0; const rest = info.filter((x) => { const isRect = x.it.pts.length <= 5 && Math.abs(x.a - x.bb.w * x.bb.h) < 1; if (isRect && (sizeIs(x.bb, sheetW, sheetH) || sizeIs(x.bb, sheetW - 2 * margin, sheetH - 2 * margin))) { frames++; return false; } return true; });
  // ลำดับชั้น: วงที่อยู่ในวงอื่นกี่ชั้น (คู่ = ตัวชิ้น คี่ = รูของชิ้นที่ล้อมอยู่)
  const sorted = [...rest].sort((p, q) => q.a - p.a);
  sorted.forEach((x, k) => { x.depth = 0; x.parent = null; for (let j = k - 1; j >= 0; j--) { const y = sorted[j]; if (y.a > x.a && y.bb.x0 <= x.bb.x0 + 1e-6 && y.bb.x1 >= x.bb.x1 - 1e-6 && y.bb.y0 <= x.bb.y0 + 1e-6 && y.bb.y1 >= x.bb.y1 - 1e-6 && inPoly(x.it.pts[0], y.it.pts)) { x.depth = y.depth + 1; x.parent = y; break; } } });
  const designs = new Map();
  for (const x of sorted) {
    if (x.depth % 2 !== 0) continue;
    const holes = sorted.filter((h) => h.parent === x), loops = [x, ...holes], prs = loops.flatMap((l) => l.it.prims), a = x.a - holes.reduce((t, h) => t + h.a, 0);
    const w = Math.round(x.bb.w * 10) / 10, h = Math.round(x.bb.h * 10) / 10, key = [Math.min(w, h), Math.max(w, h), Math.round(a), holes.length, x.it.pts.length].join("|");
    const d = designs.get(key); if (d) d.qty++; else designs.set(key, { prims: prs, qty: 1, w, h, area: a, holes: holes.length });
  }
  return { designs: [...designs.values()].sort((p, q) => q.area - p.area), frames, open, total: sorted.filter((x) => x.depth % 2 === 0).length };
}

// ───────────────────────── จัดวาง ─────────────────────────
// แผ่น: ความกว้าง sheetH(Y) × ความยาว sheetW(X) • พื้นที่ใช้ได้ = เข้ามาจากขอบ margin มม. • ชิ้นงานห่างกัน ≥ gap มม.
// วิธี 1 (rect): จัดตามกรอบสี่เหลี่ยมของชิ้น (MaxRects คำนวณตัวเลขจริง แม่นยำ เหมาะชิ้นเหลี่ยมๆ)
// วิธี 2 (raster): จัดตามรูปร่างจริง ผ่านตารางจุด (ชิ้นรูปทรงอิสระ/มีรู วางซ้อนในรูกันได้) • ทำทั้งสองวิธีแล้วเลือกอันที่เปลืองแผ่นน้อยกว่า
const rotPts = (pts, ang) => { const c = Math.cos(ang * D2R), s = Math.sin(ang * D2R); return pts.map((p) => [c * p[0] - s * p[1], s * p[0] + c * p[1]]); };

function rasterize(loops, ang, g, rt, rs) {
  const L = loops.map((l) => rotPts(l, ang)); let all = []; L.forEach((l) => { all = all.concat(l); });
  const bb = bboxOf(all), w = Math.max(1, Math.ceil(bb.w / g - 1e-9)), h = Math.max(1, Math.ceil(bb.h / g - 1e-9)), cells = new Uint8Array(w * h);
  const mark = (cx, cy) => { if (cx >= 0 && cx < w && cy >= 0 && cy < h) cells[cy * w + cx] = 1; };
  for (const l of L) for (let i = 0; i < l.length; i++) { // ขอบ: ทุกเซลล์ที่เส้นผ่าน
    const a = l[i], b = l[(i + 1) % l.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(len / (g * 0.4)));
    for (let k = 0; k <= n; k++) mark(Math.min(w - 1, Math.floor((a[0] + ((b[0] - a[0]) * k) / n - bb.x0) / g)), Math.min(h - 1, Math.floor((a[1] + ((b[1] - a[1]) * k) / n - bb.y0) / g)));
  }
  const edges = []; for (const l of L) for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length]; if (a[1] !== b[1]) edges.push(a[1] < b[1] ? [a[0], a[1], b[0], b[1]] : [b[0], b[1], a[0], a[1]]); }
  for (let j = 0; j < h; j++) for (const f of [0.02, 0.5, 0.98]) { // ด้านใน: even-odd 3 เส้นสแกนต่อแถว
    const y = bb.y0 + (j + f) * g, xs = [];
    for (const e of edges) if (y >= e[1] && y < e[3]) xs.push(e[0] + ((y - e[1]) * (e[2] - e[0])) / (e[3] - e[1]));
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) { const c0 = Math.max(0, Math.floor((xs[k] - bb.x0) / g)), c1 = Math.min(w - 1, Math.floor((xs[k + 1] - bb.x0) / g)); for (let c = c0; c <= c1; c++) cells[j * w + c] = 1; }
  }
  let area = 0; for (let i = 0; i < cells.length; i++) area += cells[i];
  const dil = (rd) => { // ขยายด้วยวงกลมรัศมี rd เซลล์ (rd=0 = ตัวเอง)
    const offs = []; for (let dy = -rd; dy <= rd; dy++) for (let dx = -rd; dx <= rd; dx++) if (dx * dx + dy * dy <= rd * rd + rd) offs.push([dx, dy]);
    const W = w + 2 * rd, H = h + 2 * rd, W1 = Math.ceil(W / 32) + 1, bits = new Uint32Array(H * W1);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (cells[j * w + i]) for (const [dx, dy] of offs) { const x = i + rd + dx, y = j + rd + dy; bits[y * W1 + (x >> 5)] |= 1 << (x & 31); }
    return { rd, W, H, W1, bits, shifted: new Map() };
  };
  return { ang, w, h, bb, area, t: dil(rt), p: dil(rs) };
}
function shiftedMask(m, sh) {
  let s = m.shifted.get(sh); if (s) return s;
  const W2 = m.W1 + 1; s = new Uint32Array(m.H * W2);
  for (let r = 0; r < m.H; r++) for (let w = 0; w < m.W1; w++) { const v = m.bits[r * m.W1 + w]; if (!v) continue; s[r * W2 + w] |= v << sh; if (sh) s[r * W2 + w + 1] |= v >>> (32 - sh); }
  m.shifted.set(sh, s); return s;
}

class RasterSheet {
  constructor(Gx, Gy, pad) { this.Gx = Gx; this.Gy = Gy; this.pad = pad; this.GW = Math.ceil((Gx + 2 * pad) / 32) + 3; this.grid = new Uint32Array((Gy + 2 * pad + 2) * this.GW); this.items = []; this.maxRight = 0; }
  fits(m, cx, cy) { // cx,cy = มุมซ้ายล่างของชิ้น (เซลล์) • หน้ากากตรวจมีขอบขยาย rd
    const mm = m.t, px = cx + this.pad - mm.rd, py = cy + this.pad - mm.rd, s = shiftedMask(mm, px & 31), W2 = mm.W1 + 1, gx = px >> 5, grid = this.grid, GW = this.GW;
    for (let r = 0; r < mm.H; r++) { const gb = (py + r) * GW + gx, mb = r * W2; for (let w = 0; w < W2; w++) { const v = s[mb + w]; if (v !== 0 && (grid[gb + w] & v) !== 0) return false; } }
    return true;
  }
  put(m, cx, cy) { const mm = m.p, px = cx + this.pad - mm.rd, py = cy + this.pad - mm.rd, s = shiftedMask(mm, px & 31), W2 = mm.W1 + 1, gx = px >> 5; for (let r = 0; r < mm.H; r++) { const gb = (py + r) * this.GW + gx, mb = r * W2; for (let w = 0; w < W2; w++) this.grid[gb + w] |= s[mb + w]; } }
  slide(m, x, y) {
    for (let it = 0; it < 8; it++) {
      let moved = false;
      for (let st = 32; st >= 1; st >>= 1) while (x - st >= 0 && this.fits(m, x - st, y)) { x -= st; moved = true; }
      for (let st = 32; st >= 1; st >>= 1) while (y - st >= 0 && this.fits(m, x, y - st)) { y -= st; moved = true; }
      if (!moved) break;
    }
    return [x, y];
  }
  bestRow(m, strideX, strideY) { // ล่างสุดก่อน แล้วค่อยซ้ายสุด (เติมเป็นแถวตามความยาวแผ่น)
    const maxX = this.Gx - m.w, maxY = this.Gy - m.h; if (maxX < 0 || maxY < 0) return null;
    for (let y = 0; y <= maxY + strideY - 1; y += strideY) {
      const yy = Math.min(y, maxY); let hit = -1;
      for (let x = 0; x <= maxX; x += strideX) if (this.fits(m, x, yy)) { hit = x; break; }
      if (hit < 0 && this.fits(m, maxX, yy)) hit = maxX;
      if (hit < 0) continue;
      const [sx, sy] = this.slide(m, hit, yy); return { x: sx, y: sy, right: sx + m.w };
    }
    return null;
  }
  best(m, strideX, strideY) { // ซ้ายสุดก่อน แล้วค่อยล่างสุด
    if (this.rowFirst) return this.bestRow(m, strideX, strideY);
    const maxX = this.Gx - m.w, maxY = this.Gy - m.h; if (maxX < 0 || maxY < 0) return null;
    let found = null; const ys = []; for (let y = 0; y <= maxY; y += strideY) ys.push(y); if (ys[ys.length - 1] !== maxY) ys.push(maxY);
    for (const y of ys) {
      let hit = -1;
      for (let x = 0; x <= maxX; x += strideX) { if (found && x + m.w >= found.right) break; if (this.fits(m, x, y)) { hit = x; break; } }
      if (hit < 0 && !(found && maxX + m.w >= found.right) && this.fits(m, maxX, y)) hit = maxX;
      if (hit < 0) continue;
      const [sx, sy] = this.slide(m, hit, y), right = sx + m.w;
      if (!found || right < found.right || (right === found.right && sy < found.y)) found = { x: sx, y: sy, right };
    }
    return found;
  }
}

function placeRaster(order, parts, o, cache) {
  const g = o.grid, usableW = o.sheetW - 2 * o.margin, usableH = o.sheetH - 2 * o.margin, Gx = Math.floor(usableW / g), Gy = Math.floor(usableH / g);
  const R = Math.max(1, Math.ceil(o.gap / g - 1e-9) - (o.looseMask ? 1 : 0)), rt = Math.ceil(R / 2), rs = Math.floor(R / 2), pad = rt, sheets = [], failed = [], st = Math.max(1, Math.round(12 / g));
  for (const idx of order) {
    const masks = maskFor(parts[idx.p], idx.p, o, rt, rs, cache); let done = false;
    for (let si = 0; si <= sheets.length && !done; si++) {
      if (si === sheets.length) { if (sheets.length >= o.maxSheets) break; sheets.push(Object.assign(new RasterSheet(Gx, Gy, pad), { rowFirst: !!o.rowFirst })); }
      const sh = sheets[si]; let best = null;
      for (const m of masks) { const f = sh.best(m, st, st); if (f && (!best || (o.rowFirst ? (f.y < best.y || (f.y === best.y && f.x < best.x)) : (f.right < best.right || (f.right === best.right && f.y < best.y))))) best = { ...f, m }; }
      if (best) { sh.put(best.m, best.x, best.y); sh.items.push({ p: idx.p, n: idx.n, ang: best.m.ang, xmm: o.margin + best.x * g, ymm: o.margin + best.y * g }); sh.maxRight = Math.max(sh.maxRight, o.margin + best.right * g); done = true; }
      else if (si === sheets.length - 1 && sh.items.length === 0) { sheets.pop(); break; } // แผ่นเปล่ายังไม่พอ = ชิ้นนี้ใหญ่เกินแผ่น
    }
    if (!done) failed.push(idx);
  }
  return { sheets, failed, irreg: o.rowFirst ? 0 : 1, col: o.rowFirst ? 1 : 0 };
}
// เติมช่องว่างที่เหลือด้วยชิ้นที่ยังวางไม่ได้ โดยลองหมุนหลายมุม (เจอชิ้นที่ใส่ไม่ได้ 1 ชิ้น = ชิ้นแบบเดียวกันที่เหลือก็ใส่ไม่ได้ จึงหยุด)
function fillGaps(res, parts, o, cache, angles) {
  const g = o.grid, R = Math.max(1, Math.ceil(o.gap / g - 1e-9)), rt = Math.ceil(R / 2), rs = Math.floor(R / 2), st = Math.max(1, Math.round(12 / g)), oo = { ...o, angles }, seenFail = new Set();
  const rest = [];
  for (const idx of res.failed) {
    if (seenFail.has(idx.p)) { rest.push(idx); continue; }
    const masks = maskFor(parts[idx.p], idx.p, oo, rt, rs, cache); let done = false;
    for (const sh of res.sheets) {
      let best = null; for (const m of masks) { const f = sh.best(m, st, st); if (f && (!best || f.right < best.right || (f.right === best.right && f.y < best.y))) best = { ...f, m }; }
      if (best) { sh.put(best.m, best.x, best.y); sh.items.push({ p: idx.p, n: idx.n, ang: best.m.ang, xmm: o.margin + best.x * g, ymm: o.margin + best.y * g }); sh.maxRight = Math.max(sh.maxRight, o.margin + best.right * g); done = true; break; }
    }
    if (!done) { seenFail.add(idx.p); rest.push(idx); }
  }
  res.failed = rest; return res;
}
function maskFor(part, pi, o, rt, rs, cache) {
  const key = pi + "|" + o.grid + "|" + rt + "|" + rs + "|" + o.angles.join(","); let c = cache.get(key); if (c) return c;
  c = []; const seen = new Set();
  for (const a of o.angles) { const m = rasterize(part.loops, a, o.grid, rt, rs), sig = m.w + "x" + m.h + ":" + m.area + ":" + m.t.bits.reduce((h, v) => (h * 31 + v) >>> 0, 7); if (seen.has(sig)) continue; seen.add(sig); c.push(m); }
  cache.set(key, c); return c;
}

// แพ็กแบบตาข่าย: ชิ้นเดียวกันจำนวนมาก วางเรียงซ้ำด้วยระยะก้าวสองทิศทาง (ประสานรูปร่างกันเอง) • หาระยะก้าวที่แคบสุดจากการชนจริงของตารางจุด 1 มม.
function latticePlan(part, pi, o, cache, tEnd, tight, angles, g) {
  const o2 = { ...o, grid: g, angles }, R = Math.max(1, Math.ceil(o.gap / g - 1e-9) - (tight ? 1 : 0)), rt = Math.ceil(R / 2), rs = Math.floor(R / 2);
  const Gx = Math.floor((o.sheetW - 2 * o.margin) / g), Gy = Math.floor((o.sheetH - 2 * o.margin) / g), plans = [];
  for (const m of maskFor(part, pi + "L" + (tight ? "t" : ""), o2, rt, rs, cache)) {
    if (Date.now() > tEnd) break;
    const w = m.w, h = m.h; if (w > Gx || h > Gy) continue;
    const sh = new RasterSheet(3 * w, 3 * h, rt); sh.put(m, w, h);
    const memo = new Map(), F = (dx, dy) => { if (Math.abs(dx) > w + R || Math.abs(dy) > h + R) return true; const k = dx * 100000 + dy; let v = memo.get(k); if (v === undefined) { v = sh.fits(m, w + dx, h + dy); memo.set(k, v); } return v; };
    let pa = 1; while (!F(0, pa)) pa++; // ก้าวตามแกน Y (เรียงเป็นคอลัมน์)
    const ok = (bx, by) => { for (let i = 1; i * bx <= w + R; i++) { let dy = (i * by) % pa; dy -= pa * Math.ceil((h + R + dy) / pa); for (; dy <= h + R; dy += pa) if (!F(i * bx, dy)) return false; } return true; };
    let best = null;
    for (let bx = 1; bx <= w + R && !best; bx++) for (let by = 0; by < pa; by++) if (ok(bx, by)) { best = { bx, by }; break; }
    if (!best) continue;
    // แบบคอลัมน์อิสระ: แต่ละคอลัมน์เลื่อนขึ้น-ลงได้ตามที่ชนกับคอลัมน์ข้างเคียงไม่ได้ (DP เลือกจุดเริ่มต่อคอลัมน์ให้ได้จำนวนมากสุด)
    let alt = null, firstBx = 0;
    for (let bx = Math.ceil((w + R) / 2) + 1; bx <= w + R && (!firstBx || bx <= firstBx + 24); bx++) {
      const A = []; for (let d = 0; d < pa; d++) { let good = true; for (let dy = d - pa * Math.ceil((h + R + d) / pa); dy <= h + R && good; dy += pa) if (!F(bx, dy)) good = false; if (good) A.push(d); }
      if (!A.length) continue;
      if (!firstBx) firstBx = bx;
      const cols = Math.floor((Gx - w) / bx) + 1, cnt = (y0) => (Gy - h - y0 >= 0 ? Math.floor((Gy - h - y0) / pa) + 1 : 0);
      let dp = Array.from({ length: pa }, (_, y) => cnt(y)); const from = [];
      for (let i = 1; i < cols; i++) { const nd = new Array(pa).fill(-1), fr = new Array(pa).fill(0); for (let y = 0; y < pa; y++) { if (dp[y] < 0) continue; for (const d of A) { const y2 = (y + d) % pa, v = dp[y] + cnt(y2); if (v > nd[y2]) { nd[y2] = v; fr[y2] = y; } } } dp = nd; from.push(fr); }
      let y = 0; for (let k = 1; k < pa; k++) if (dp[k] > dp[y]) y = k;
      const ys = [y]; for (let i = cols - 2; i >= 0; i--) { y = from[i][y]; ys.push(y); } ys.reverse();
      const pts = []; ys.forEach((y0, i) => { for (let yy = y0; yy <= Gy - h; yy += pa) pts.push([i * bx, yy]); });
      if (!alt || pts.length > alt.length) alt = pts;
    }
    let bxA = 0; for (let bx = 1; bx <= w + R && !bxA; bx++) if (ok(bx, 0)) bxA = bx; // ตาข่ายคอลัมน์ตรงกันทุกแถว (ไม่เหลื่อม)
    if (bxA) plans.push({ m, pa, bx: bxA, by: 0, g, alt: null });
    plans.push({ m, pa, bx: best.bx, by: best.by, g, alt });
  }
  return plans.map((pl) => { // สร้างจุดวางตามตาข่าย เรียงคอลัมน์ซ้าย→ขวา ล่าง→บน
    if (pl.pts) return { m: pl.m, pts: pl.pts, g: pl.g };
    const { m, pa, bx, by } = pl, cols = Math.floor((Gx - m.w) / bx) + 1, build = (ph) => { const pts = []; for (let i = 0; i < cols; i++) { const x = i * bx, y0 = (((i * by + ph) % pa) + pa) % pa; for (let y = y0; y <= Gy - m.h; y += pa) pts.push([x, y]); } return pts; };
    let pts = build(0); for (let ph = 1; ph < pa; ph++) { const q = build(ph); if (q.length > pts.length) pts = q; } // เลือกจุดเริ่มของตาข่ายที่วางได้มากสุด
    let irreg = by === 0 ? 0 : 1; if (pl.alt && pl.alt.length > pts.length) { pts = pl.alt; irreg = 1; }
    return { m, pts, g, pa, bx, by, ang: m.ang, irreg };
  });
}
function placeLattice(plan, pi, qty, o) {
  const sheets = []; let n = 0;
  while (n < qty && sheets.length < o.maxSheets) {
    const items = []; let maxRight = 0;
    for (let k = 0; k < plan.pts.length && n < qty; k++, n++) { const [cx, cy] = plan.pts[k]; items.push({ p: pi, n, ang: plan.m.ang, xmm: o.margin + cx * plan.g, ymm: o.margin + cy * plan.g }); maxRight = Math.max(maxRight, o.margin + (cx + plan.m.w) * plan.g); }
    sheets.push({ items, maxRight });
  }
  const failed = []; for (; n < qty; n++) failed.push({ p: pi, n });
  return { sheets, failed, irreg: plan.irreg || 0 };
}

// ตาข่ายมุมใดก็ได้ ปรับระยะก้าวด้วยระยะจริง (ไม่ใช่ตารางจุด) • pa = ก้าวแนวตั้ง, (bx,by) = ก้าวของคอลัมน์ถัดไป (มม.)
function exactLattice(part, ang, c, o, aligned) {
  const L = part.loops.map((l) => rotPts(l, ang)); let all = []; L.forEach((l) => { all = all.concat(l); }); const bb = bboxOf(all), w = bb.w, h = bb.h;
  const A = L.map((l) => l.map((p) => [p[0] - bb.x0, p[1] - bb.y0])), gap = o.gap - 1e-6;
  const dseg = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
  const near = (vx, vy) => { // ชิ้นกับสำเนาที่เลื่อน (vx,vy) ใกล้กันเกิน gap ไหม
    for (const la of A) for (const lb of A) { for (const p of la) { const q = [p[0] + vx, p[1] + vy]; for (let j = 0; j < lb.length; j++) if (dseg(q, lb[j], lb[(j + 1) % lb.length]) < gap) return true; } for (const p of lb) { const q = [p[0] - vx, p[1] - vy]; for (let j = 0; j < la.length; j++) if (dseg(q, la[j], la[(j + 1) % la.length]) < gap) return true; } }
    return false;
  };
  const ok = (pa, bx, by) => { for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { if (!i && !j) continue; const vx = i * bx, vy = j * pa + i * by; if (Math.abs(vx) < w + o.gap && Math.abs(vy) < h + o.gap && near(vx, vy)) return false; } return true; };
  let pa = c.pa * c.g, bx = c.bx * c.g, by = aligned ? 0 : c.by * c.g; const st = 0.25;
  for (let k = 0; k < 16 && !ok(pa, bx, by); k++) { pa += st * 2; bx += st * 2; } // เริ่มจากค่าหยาบที่อาจชิดเกินเล็กน้อย
  if (!ok(pa, bx, by)) return null;
  for (let r = 0; r < 2; r++) { while (pa > st && ok(pa - st, bx, by)) pa -= st; while (bx > st && ok(pa, bx - st, by)) bx -= st; }
  const Gx = o.sheetW - 2 * o.margin, Gy = o.sheetH - 2 * o.margin, X = Gx - w, Y = Gy - h; if (X < 0 || Y < 0) return null;
  const cols = Math.floor(X / bx + 1e-9) + 1; let best = null;
  for (let ph = 0; ph < pa; ph += 0.5) { const pts = []; for (let i = 0; i < cols; i++) { const y0 = (((i * by + ph) % pa) + pa) % pa; for (let y = y0; y <= Y + 1e-9; y += pa) pts.push([i * bx, y]); } if (!best || pts.length > best.length) best = pts; }
  return { m: { ang, w }, pts: best, g: 1, pa, bx, by, irreg: by > 1e-6 ? 1 : 0 };
}

// ตรวจระยะห่างจริงระหว่างชิ้นข้างเคียง (จุดกับเส้น ทั้งสองทาง) ≥ gap
function gapOK(res, parts, o) {
  const cl = new Map(), loopsOf = (it) => { const k = it.p + "|" + it.ang; let v = cl.get(k); if (!v) { const L = parts[it.p].loops.map((l) => rotPts(l, it.ang)); let all = []; L.forEach((l) => { all = all.concat(l); }); cl.set(k, v = { l: L, b: bboxOf(all) }); } return v; };
  const dseg = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
  const close = (A, B, lim) => { for (const la of A) for (const lb of B) { for (const p of la) for (let j = 0; j < lb.length; j++) if (dseg(p, lb[j], lb[(j + 1) % lb.length]) < lim) return true; } return false; };
  for (const sh of res.sheets) {
    const its = sh.items.map((it) => { const v = loopsOf(it), dx = it.xmm - v.b.x0, dy = it.ymm - v.b.y0; return { x0: it.xmm, y0: it.ymm, x1: it.xmm + v.b.w, y1: it.ymm + v.b.h, l: v.l.map((l) => l.map((p) => [p[0] + dx, p[1] + dy])) }; });
    for (let i = 0; i < its.length; i++) for (let j = i + 1; j < its.length; j++) {
      const a = its[i], b = its[j]; if (Math.max(b.x0 - a.x1, a.x0 - b.x1, b.y0 - a.y1, a.y0 - b.y1) >= o.gap) continue;
      if (close(a.l, b.l, o.gap - 1e-6) || close(b.l, a.l, o.gap - 1e-6)) return false;
    }
  }
  return true;
}
// MaxRects: ตัวเลขจริงมม. (ชิ้น = กรอบสี่เหลี่ยม) • หมุนได้ 90° ถ้าอนุญาต
class RectSheet {
  constructor(W, H) { this.free = [{ x: 0, y: 0, w: W, h: H }]; this.items = []; this.maxRight = 0; }
  find(w, h, rot, mode) {
    let best = null;
    for (const f of this.free) for (const r of rot ? [false, true] : [false]) {
      const iw = r ? h : w, ih = r ? w : h; if (iw > f.w + 1e-9 || ih > f.h + 1e-9) continue;
      const sc = mode === "bl" ? [f.x + iw, f.y] : mode === "ba" ? [f.w * f.h - iw * ih, f.x] : [Math.min(f.w - iw, f.h - ih), Math.max(f.w - iw, f.h - ih)];
      if (!best || sc[0] < best.sc[0] - 1e-9 || (Math.abs(sc[0] - best.sc[0]) <= 1e-9 && sc[1] < best.sc[1] - 1e-9)) best = { x: f.x, y: f.y, w: iw, h: ih, r, sc };
    }
    return best;
  }
  place(b) {
    const nf = [];
    for (const f of this.free) {
      if (b.x >= f.x + f.w - 1e-9 || b.x + b.w <= f.x + 1e-9 || b.y >= f.y + f.h - 1e-9 || b.y + b.h <= f.y + 1e-9) { nf.push(f); continue; }
      if (b.x > f.x + 1e-9) nf.push({ x: f.x, y: f.y, w: b.x - f.x, h: f.h });
      if (b.x + b.w < f.x + f.w - 1e-9) nf.push({ x: b.x + b.w, y: f.y, w: f.x + f.w - b.x - b.w, h: f.h });
      if (b.y > f.y + 1e-9) nf.push({ x: f.x, y: f.y, w: f.w, h: b.y - f.y });
      if (b.y + b.h < f.y + f.h - 1e-9) nf.push({ x: f.x, y: b.y + b.h, w: f.w, h: f.y + f.h - b.y - b.h });
    }
    this.free = nf.filter((a, i) => !nf.some((c, j) => j !== i && a.x >= c.x - 1e-9 && a.y >= c.y - 1e-9 && a.x + a.w <= c.x + c.w + 1e-9 && a.y + a.h <= c.y + c.h + 1e-9 && (j < i || a.w * a.h < c.w * c.h - 1e-6 || !(c.x === a.x && c.y === a.y && c.w === a.w && c.h === a.h))));
  }
}
function placeRects(order, parts, o, mode) {
  const W = o.sheetW - 2 * o.margin + o.gap, H = o.sheetH - 2 * o.margin + o.gap, sheets = [], failed = [], rot = o.angles.length > 1;
  for (const idx of order) {
    const bb = parts[idx.p].bbox, w = bb.w + o.gap, h = bb.h + o.gap; let done = false;
    for (let si = 0; si <= sheets.length && !done; si++) {
      if (si === sheets.length) { if (sheets.length >= o.maxSheets) break; sheets.push(new RectSheet(W, H)); }
      const sh = sheets[si], b = sh.find(w, h, rot, mode);
      if (b) { sh.place(b); const xmm = o.margin + b.x, ymm = o.margin + b.y; sh.items.push({ p: idx.p, n: idx.n, ang: b.r ? 90 : 0, xmm, ymm }); sh.maxRight = Math.max(sh.maxRight, xmm + (b.w - o.gap)); done = true; }
      else if (si === sheets.length - 1 && sh.items.length === 0) { sheets.pop(); break; }
    }
    if (!done) failed.push(idx);
  }
  return { sheets, failed, irreg: 0 };
}

export const ANGLE_SETS = { none: [0], r90: [0, 90, 180, 270], r45: [0, 45, 90, 135, 180, 225, 270, 315], r15: Array.from({ length: 24 }, (_, i) => i * 15) };

// parts = [{ name, loops, prims, area, bbox, qty }] → ผลจัดวาง (ลองหลายวิธี/หลายลำดับ เลือกที่เปลืองแผ่นน้อยสุด)
export function nest(parts, opt = {}) {
  const o = { sheetW: 6096, sheetH: 1524, margin: 6, gap: 6, grid: 2, angles: ANGLE_SETS.r90, maxSheets: 30, timeMs: 3000, ...opt };
  const insts = []; parts.forEach((p, pi) => { for (let n = 0; n < Math.max(0, Math.floor(p.qty || 0)); n++) insts.push({ p: pi, n }); });
  const area = (i) => parts[i.p].area, maxSide = (i) => Math.max(parts[i.p].bbox.w, parts[i.p].bbox.h), minSide = (i) => Math.min(parts[i.p].bbox.w, parts[i.p].bbox.h), bbArea = (i) => parts[i.p].bbox.w * parts[i.p].bbox.h;
  const orders = [
    [...insts].sort((a, b) => area(b) - area(a) || a.p - b.p), [...insts].sort((a, b) => maxSide(b) - maxSide(a) || a.p - b.p),
    [...insts].sort((a, b) => minSide(b) - minSide(a) || a.p - b.p), [...insts].sort((a, b) => bbArea(b) - bbArea(a) || a.p - b.p),
  ];
  const score = (r) => [r.failed.length, r.sheets.length, r.col ? 0 : 1, r.irreg || 0, r.sheets.length ? r.sheets[r.sheets.length - 1].maxRight : 0, r.sheets.reduce((a, s) => a + s.maxRight, 0), r.sheets.reduce((a, s) => a + s.items.reduce((b, i) => b + i.xmm + i.ymm, 0), 0)];
  const better = (a, b) => { for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 1e-6) return a[i] < b[i]; return false; };
  let best = null, bs = null, bestA = null, bsA = null; // bestA = ผลที่เรียงตรงแถวเท่านั้น (ไม่เหลื่อม)
  const take = (r) => { const sc = score(r); if (!best || better(sc, bs)) { best = r; bs = sc; } if (!r.irreg && (!bestA || better(sc, bsA))) { bestA = r; bsA = sc; } };
  const nPlaced = (r) => r.sheets.reduce((a, sh) => a + sh.items.length, 0);
  // วิธี 1: กรอบสี่เหลี่ยม (เร็ว)
  if (o.only !== "raster") for (const ord of orders) for (const mode of ["bl", "bssf", "ba"]) take(placeRects(ord, parts, o, mode));
  // วิธี 2: ตามรูปร่าง ถ้ามีชิ้นที่ไม่ใช่สี่เหลี่ยมจริง (พื้นที่ < 97% ของกรอบ) เท่านั้น
  const needRaster = o.only === "raster" || o.only !== "rect" && parts.some((p) => p.qty > 0 && p.area < 0.97 * p.bbox.w * p.bbox.h);
  if (needRaster && insts.length) {
    const cache = new Map(), t0 = Date.now(); let rnd = 12345; const rand = () => (rnd = (rnd * 1664525 + 1013904223) >>> 0) / 4294967296;
    for (let k = 0; k < 30; k++) {
      if (k > 0 && Date.now() - t0 > o.timeMs) break;
      let ord = orders[k % orders.length];
      if (k >= orders.length) { ord = [...orders[0]]; for (let s = 0; s < Math.max(2, Math.floor(ord.length / 6)); s++) { const i = Math.floor(rand() * ord.length), j = Math.min(ord.length - 1, i + 1 + Math.floor(rand() * 3)); [ord[i], ord[j]] = [ord[j], ord[i]]; } }
      take(placeRaster(ord, parts, o, cache));
      if (k < orders.length) take(placeRaster(ord, parts, { ...o, rowFirst: true }, cache)); // เรียงต่อกันตามความยาวแผ่นก่อน (แถวตั้งในภาพ) ถ้าประสานกันไม่ได้
    }
  }
  // วิธี 3: ชิ้นเดียวกันจำนวนมาก → แพ็กแบบตาข่าย (ประสานรูปร่างกัน)
  const act = parts.map((p, i) => [p, i]).filter(([p]) => p.qty > 0);
  if (act.length === 1 && act[0][0].qty > 1 && o.only !== "rect" && act[0][0].area < 0.97 * act[0][0].bbox.w * act[0][0].bbox.h) {
    const part = act[0][0], pi = act[0][1], qty = part.qty, cache2 = new Map(), T0 = Date.now(), budget = Math.max(o.timeMs * 4, 16000), left = (f) => T0 + budget * f;
    try {
      // ชิ้นเดียวกันจำนวนมาก: ลองทุกมุมเอียงของทั้งชิ้น (มุมเดียวทั้งแผ่น) 2 วิธี — (ก) วางไล่ซ้ายล่าง (ข) ตาข่ายเรียงซ้ำ ตัวคัดเลือกใช้ตารางจุด 4 มม. แล้วปรับละเอียดเฉพาะมุมที่ดีสุด
      const capAt = (ang, g) => { const oo = { ...o, grid: g, angles: [ang], maxSheets: 1, looseMask: g >= 3 }, ord = []; const n = Math.ceil((o.sheetW * o.sheetH) / part.area) + 5; for (let i = 0; i < n; i++) ord.push({ p: pi, n: i }); const r = placeRaster(ord, parts, oo, cache2); return r.sheets.length ? r.sheets[0].items.length : 0; };
      const gScore = new Map(), lScore = new Map(), lPlan = new Map(), aScore = new Map(), aPlan = new Map();
      const scan = (ang) => { ang = ((ang % 360) + 360) % 360; if (lScore.has(ang) || gScore.has(ang)) return; if (o.greedyScan) gScore.set(ang, capAt(ang, 4)); try { const all = latticePlan(part, pi, o, cache2, left(0.55), true, [ang], 4).filter((x) => x.pa).sort((x, y) => y.pts.length - x.pts.length), pl = all[0], al = all.find((x) => x.by === 0); if (pl) { lScore.set(ang, pl.pts.length); lPlan.set(ang, pl); } if (al) { aScore.set(ang, al.pts.length); aPlan.set(ang, al); } } catch (e) { /* ข้ามมุมนี้ */ } };
      const coarse = o.autoAngle ? Array.from({ length: 72 }, (_, i) => i * 2.5) : o.angles.length > 4 ? o.angles : [];
      for (const a of coarse) { if (Date.now() > left(0.5)) break; scan(a); }
      const topOf = (mp, k) => [...mp.entries()].sort((p, q) => q[1] - p[1]).slice(0, k).map((e) => e[0]);
      new Set([...topOf(gScore, 2), ...topOf(lScore, 2)]).forEach((a) => { for (const d of [-2, -1, 1, 2]) { if (Date.now() > left(0.55)) break; scan(a + d); } });
      if (globalThis.__dbg) globalThis.__dbg({ g: [...gScore.entries()].map((e) => e.join(":")).join(" "), l: [...lScore.entries()].map((e) => e.join(":")).join(" ") });
      for (const a of (gScore.size ? topOf(gScore, 2) : topOf(lScore, 2))) { if (Date.now() > left(0.75)) break; const ord = []; for (let i = 0; i < qty; i++) ord.push({ p: pi, n: i }); const rr = placeRaster(ord, parts, { ...o, angles: [a] }, cache2); if (rr.failed.length) fillGaps(rr, parts, o, cache2, ANGLE_SETS.r15); take(rr); }
      for (const a of topOf(aScore, 8)) { if (Date.now() > left(0.97)) break; const pl = exactLattice(part, a, aPlan.get(a), o, true); if (!pl) continue; const rr = placeLattice(pl, pi, qty, o); if (gapOK(rr, parts, o)) take(rr); }
      for (const a of topOf(lScore, 14)) { if (Date.now() > left(0.97)) break; const pl = exactLattice(part, a, lPlan.get(a), o); if (!pl) continue; const rr = placeLattice(pl, pi, qty, o); if (globalThis.__dbg) globalThis.__dbg({ exact: a, n: pl.pts.length, pa: pl.pa, bx: pl.bx, by: pl.by }); if (gapOK(rr, parts, o)) take(rr); }
      if (o.angles.length <= 4) { // ตาข่ายขนานขอบ (มุม 0/90) แบบละเอียด รวมแบบคอลัมน์อิสระ
        for (const pl of latticePlan(part, pi, o, cache2, left(1) + 6000, false, o.angles.filter((a) => a % 90 === 0), 1)) take(placeLattice(pl, pi, qty, o));
        for (const pl of latticePlan(part, pi, o, cache2, left(1) + 9000, true, o.angles.filter((a) => a % 90 === 0), 1)) { const r = placeLattice(pl, pi, qty, o); if (gapOK(r, parts, o)) take(r); }
      }
    } catch (e) { if (globalThis.__dbg) globalThis.__dbg({ err: String(e.stack) }); }
  }
  if (best && bestA && best !== bestA && nPlaced(bestA) >= 0.96 * nPlaced(best) && bestA.sheets.length <= best.sheets.length) best = bestA; // ชอบเรียงตรงแถว ถ้าเสียจำนวนไม่เกิน 4%
  return finalize(best || { sheets: [], failed: [] }, parts, o);
}

// งานผสม: ชิ้นอื่นวางตามจำนวนก่อน แล้วเติม "เพลท" (ชิ้นที่เลือก) ลงช่องว่างที่เหลือบนแผ่นให้ได้มากที่สุด
// เติมแบบเป็นระเบียบ: วางตาข่ายของชิ้นเติมเต็มแผ่นก่อน (แถวบน/ข้างเสมอกัน) แล้วตัดช่องปลายแผ่นออกให้พอวางชิ้นอื่น
function nestFillLattice(parts, fi, o, fixed) {
  const filler = parts[fi], cap = Math.ceil((o.sheetW * o.sheetH) / filler.area) + 5;
  const L = nest([{ ...filler, qty: cap }], { ...o, maxSheets: 1, autoAngle: true, grid: 1, angles: ANGLE_SETS.r90 });
  if (!L.sheets.length || L.sheets[0].placements.length < 4) return null;
  const cells = L.sheets[0].placements.slice().sort((a, b) => b.x - a.x || b.y - a.y);
  const o2 = { ...o, grid: 1, gap: o.gap + 1 }, g = 1, Gx = Math.floor(o.sheetW - 2 * o.margin), Gy = Math.floor(o.sheetH - 2 * o.margin);
  const R = Math.max(1, Math.ceil(o2.gap)), rt = Math.ceil(R / 2), rs = Math.floor(R / 2), pad = rt, st = 12, cache = new Map();
  const angs = [...new Set(cells.map((c) => c.ang))], fmasks = maskFor(filler, fi, { ...o2, angles: angs }, rt, rs, cache);
  const maskAt = (ang) => fmasks.find((m) => Math.abs(m.ang - ang) < 1e-6) || fmasks[0];
  const fixedArea = fixed.reduce((a, x) => a + parts[x.p].area, 0);
  const attempt = (k) => {
    const sh = new RasterSheet(Gx, Gy, pad); sh.items = []; sh.maxRight = 0;
    for (let i = k; i < cells.length; i++) { const c = cells[i], cx = Math.round(c.x - o.margin), cy = Math.round(c.y - o.margin); sh.put(maskAt(c.ang), cx, cy); sh.items.push({ p: fi, n: i, ang: c.ang, xmm: c.x, ymm: c.y }); sh.maxRight = Math.max(sh.maxRight, c.x + c.w); }
    for (const idx of fixed) {
      const masks = maskFor(parts[idx.p], idx.p, o2, rt, rs, cache); let best = null;
      for (const m of masks) { const r = sh.best(m, st, st); if (r && (!best || r.right < best.right || (r.right === best.right && r.y < best.y))) best = { ...r, m }; }
      if (!best) return null;
      sh.put(best.m, best.x, best.y); sh.items.push({ p: idx.p, n: idx.n, ang: best.m.ang, xmm: o.margin + best.x, ymm: o.margin + best.y }); sh.maxRight = Math.max(sh.maxRight, o.margin + best.right);
    }
    return sh;
  };
  let k = Math.max(0, Math.floor((fixedArea / filler.area) * 0.6)), sh = null;
  while (k <= cells.length) { sh = attempt(k); if (sh) break; k += Math.max(1, Math.ceil(k * 0.06)); }
  if (!sh) return null;
  const res = { sheets: [sh], failed: Array.from({ length: 80 }, (_, i) => ({ p: fi, n: 100000 + i })) };
  fillGaps(res, parts, o2, cache, [...new Set([0, 90, ...angs])]); // เติมชิ้นเดิมลงช่องว่างที่ยังเหลือ (ข้างชิ้นอื่น/ปลายแผ่น)
  res.failed = [];
  if (!gapOK(res, parts, o)) return null;
  parts[fi].qty = sh.items.filter((it) => it.p === fi).length;
  return finalize(res, parts, o);
}

export function nestFill(parts, fi, opt = {}) {
  const o = { sheetW: 6096, sheetH: 1524, margin: 6, gap: 6, grid: 2, angles: ANGLE_SETS.r90, maxSheets: 30, timeMs: 3000, ...opt };
  const fixed = []; parts.forEach((p, pi) => { if (pi !== fi) for (let n = 0; n < Math.max(0, Math.floor(p.qty || 0)); n++) fixed.push({ p: pi, n }); });
  fixed.sort((a, b) => parts[b.p].area - parts[a.p].area || a.p - b.p);
  const filler = parts[fi], cache = new Map(), cap = Math.ceil((o.sheetW * o.sheetH) / filler.area) + 5;
  if (!fixed.length) { const r = nest(parts.map((p, i) => (i === fi ? { ...p, qty: cap } : { ...p, qty: 0 })), { ...o, maxSheets: 1 }); const n = r.sheets.length ? r.sheets[0].placements.length : 0; parts[fi].qty = n; r.failed = []; return r; }
  const q0 = parts[fi].qty; if (!o.noLattice) { try { const rl = nestFillLattice(parts, fi, o, fixed); if (rl) return rl; } catch (e) { /* ใช้วิธีเดิม */ } } parts[fi].qty = q0;
  const res = placeRaster(fixed, parts, { ...o, angles: o.angles }, cache);
  if (!res.sheets.length) return finalize(res, parts, o);
  const lastFixedFail = res.failed.length; res.failed = res.failed.concat(Array.from({ length: cap }, (_, n) => ({ p: fi, n })));
  fillGaps(res, parts, o, cache, ANGLE_SETS.r45);
  const placed = res.sheets.reduce((a, s) => a + s.items.filter((it) => it.p === fi).length, 0);
  res.failed = res.failed.filter((f) => f.p !== fi); parts[fi].qty = placed; void lastFixedFail;
  return finalize(res, parts, o);
}

// แปลงผลเป็นพิกัดมม. (dx,dy,ang ต่อชิ้น) + สถิติ
function finalize(res, parts, o) {
  const sheets = res.sheets.map((sh, si) => {
    const mx = sh.items.length ? Math.min(...sh.items.map((it) => it.xmm)) - o.margin : 0, my = sh.items.length ? Math.min(...sh.items.map((it) => it.ymm)) - o.margin : 0; // ดันทั้งแผ่นชิดขอบ เศษเหลือด้านเดียว
    const placements = sh.items.map((it0) => {
      const it = { ...it0, xmm: it0.xmm - mx, ymm: it0.ymm - my }, part = parts[it.p]; let all = []; part.loops.forEach((l) => { all = all.concat(rotPts(l, it.ang)); }); const bb = bboxOf(all);
      return { part: it.p, n: it.n, ang: it.ang, dx: it.xmm - bb.x0, dy: it.ymm - bb.y0, x: it.xmm, y: it.ymm, w: bb.w, h: bb.h };
    });
    if (placements.length) { const dY = o.sheetH - o.margin - Math.max(...placements.map((p) => p.y + p.h)); placements.forEach((p) => { p.y += dY; p.dy += dY; }); } // ชิดขอบ y สูงสุด = ริมซ้ายของภาพแนวตั้ง
    const used = placements.reduce((a, p) => a + parts[p.part].area, 0), right = placements.reduce((a, p) => Math.max(a, p.x + p.w), 0), usedLen = Math.min(o.sheetW, right + o.margin);
    return { index: si + 1, placements, partsArea: used, usedLen, util: used / (o.sheetW * o.sheetH), utilUsed: usedLen > 0 ? used / (usedLen * o.sheetH) : 0, remnantLen: o.sheetW - usedLen };
  });
  const partsArea = sheets.reduce((a, s) => a + s.partsArea, 0), failed = res.failed.map((f) => ({ part: f.p, n: f.n }));
  return { opt: o, sheets, failed, partsArea, sheetArea: sheets.length * o.sheetW * o.sheetH, util: sheets.length ? partsArea / (sheets.length * o.sheetW * o.sheetH) : 0 };
}

// เส้นของชิ้นหลังวาง/หมุน (ใช้ทั้งวาดและส่งออก)
export function placedPrims(part, pl) {
  const th = pl.ang * D2R, c = Math.cos(th), s = Math.sin(th);
  return part.prims.map((p) => xfPrim(p, c, s, pl.dx, pl.dy));
}

// ───────────────────────── ส่งออก DXF (R12: LINE/ARC/CIRCLE ล้วน) ─────────────────────────
export function exportDxf(result, parts, sheetIndex, opt = {}) {
  const o = result.opt, sh = result.sheets[sheetIndex], frames = opt.frames !== false, labels = !!opt.labels, out = [];
  const add = (...a) => a.forEach((v) => out.push(String(v)));
  const V = !!opt.vertical, T = (x, y) => (V ? [o.sheetH - y, x] : [x, y]), da = V ? 90 : 0; // แนวตั้ง = หมุนผังทั้งแผ่น 90° ทวนเข็ม (ไม่กลับด้าน)
  const line = (layer, x1, y1, x2, y2) => { const a = T(x1, y1), b = T(x2, y2); add(0, "LINE", 8, layer, 10, r3(a[0]), 20, r3(a[1]), 30, 0, 11, r3(b[0]), 21, r3(b[1]), 31, 0); };
  const rect = (layer, x0, y0, x1, y1) => { line(layer, x0, y0, x1, y0); line(layer, x1, y0, x1, y1); line(layer, x1, y1, x0, y1); line(layer, x0, y1, x0, y0); };
  const EW = V ? o.sheetH : o.sheetW, EH = V ? o.sheetW : o.sheetH; // ขอบเขตภาพ: ใส่ให้ครบเพื่อให้ AutoCAD ซูม/เลื่อนได้ปกติ
  add(0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, "AC1009", 9, "$INSUNITS", 70, 4, 9, "$EXTMIN", 10, 0, 20, 0, 30, 0, 9, "$EXTMAX", 10, EW, 20, EH, 30, 0, 9, "$LIMMIN", 10, 0, 20, 0, 9, "$LIMMAX", 10, EW, 20, EH, 0, "ENDSEC");
  const layers = ["CUT", ...(frames ? ["SHEET", "OFFSET"] : []), ...(labels ? ["LABEL"] : [])];
  add(0, "SECTION", 2, "TABLES", 0, "TABLE", 2, "VPORT", 70, 1, 0, "VPORT", 2, "*ACTIVE", 70, 0, 10, 0, 20, 0, 11, 1, 21, 1, 12, r3(EW / 2), 22, r3(EH / 2), 13, 0, 23, 0, 14, 10, 24, 10, 15, 10, 25, 10, 16, 0, 26, 0, 36, 1, 17, 0, 27, 0, 37, 0, 40, r3(EH * 1.1), 41, 1.5, 42, 50, 43, 0, 44, 0, 50, 0, 51, 0, 71, 0, 72, 100, 73, 1, 74, 3, 75, 0, 76, 0, 77, 0, 78, 0, 0, "ENDTAB");
  add(0, "TABLE", 2, "LTYPE", 70, 1, 0, "LTYPE", 2, "CONTINUOUS", 70, 0, 3, "Solid line", 72, 65, 73, 0, 40, 0, 0, "ENDTAB");
  add(0, "TABLE", 2, "LAYER", 70, layers.length);
  layers.forEach((n, i) => add(0, "LAYER", 2, n, 70, 0, 62, [7, 3, 1, 2][i % 4], 6, "CONTINUOUS"));
  add(0, "ENDTAB", 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES");
  if (frames) { rect("SHEET", 0, 0, o.sheetW, o.sheetH); rect("OFFSET", o.margin, o.margin, o.sheetW - o.margin, o.sheetH - o.margin); }
  // ลำดับตัด: ไล่จากซ้ายไปขวาเป็นแถบ (ซิกแซก) ให้หัวตัดเดินต่อเนื่อง • ในแต่ละชิ้นตัดรูใน (วงเล็ก) ก่อน วงนอกสุดท้าย • แต่ละวงเรียงเส้นต่อกัน
  const band = Math.max(50, ...sh.placements.map((p) => p.h)), ord = sh.placements.map((pl, i) => ({ pl, i, c: Math.floor((pl.x + pl.w / 2) / band) })).sort((a, b) => a.c - b.c || ((a.c % 2 ? -1 : 1) * (a.pl.y - b.pl.y)) || a.i - b.i);
  ord.forEach(({ pl }, k) => {
    const part = parts[pl.part], pp = placedPrims(part, pl), loopsPl = buildLoops(pp).parts.sort((a, b) => Math.abs(polyArea(a.pts)) - Math.abs(polyArea(b.pts))), fl = loopsPl.flatMap((l) => l.prims), flat = fl.length === pp.length ? fl : pp;
    if (flat === fl) { // แต่ละวงปิด = เส้น POLYLINE เส้นเดียวต่อเนื่อง (ส่วนโค้งเป็น bulge) ให้หัวตัดวิ่งทีเดียวจบ
      for (const lp of loopsPl) {
        if (lp.prims.length === 1 && lp.prims[0].t === "C") { const p = lp.prims[0], c = T(p.cx, p.cy); add(0, "CIRCLE", 8, "CUT", 10, r3(c[0]), 20, r3(c[1]), 30, 0, 40, r3(p.r)); continue; }
        add(0, "POLYLINE", 8, "CUT", 66, 1, 70, 1, 10, 0, 20, 0, 30, 0);
        lp.prims.forEach((p, i) => {
          const rv = lp.revs[i], st = p.t === "L" ? (rv ? [p.x2, p.y2] : [p.x1, p.y1]) : arcPt(p, rv ? p.a2 : p.a1), c = T(st[0], st[1]), bl = p.t === "L" ? 0 : (rv ? -1 : 1) * Math.tan((arcSweep(p) * D2R) / 4);
          add(0, "VERTEX", 8, "CUT", 10, r3(c[0]), 20, r3(c[1]), 30, 0, ...(bl ? [42, Math.round(bl * 1e6) / 1e6] : []));
        });
        add(0, "SEQEND", 8, "CUT");
      }
    } else for (const p of flat) {
      if (p.t === "L") line("CUT", p.x1, p.y1, p.x2, p.y2);
      else if (p.t === "C") { const c = T(p.cx, p.cy); add(0, "CIRCLE", 8, "CUT", 10, r3(c[0]), 20, r3(c[1]), 30, 0, 40, r3(p.r)); }
      else { const c = T(p.cx, p.cy); add(0, "ARC", 8, "CUT", 10, r3(c[0]), 20, r3(c[1]), 30, 0, 40, r3(p.r), 50, r3((p.a1 + da) % 360), 51, r3((p.a2 + da) % 360)); }
    }
    if (labels) { const c = T(pl.x + pl.w / 2, pl.y + pl.h / 2); add(0, "TEXT", 8, "LABEL", 10, r3(c[0]), 20, r3(c[1]), 30, 0, 40, r3(Math.max(8, Math.min(40, Math.min(pl.w, pl.h) / 5))), 1, String(k + 1), 72, 1, 73, 2, 11, r3(c[0]), 21, r3(c[1]), 31, 0); }
  });
  add(0, "ENDSEC", 0, "EOF");
  return out.join("\r\n") + "\r\n";
}

// งานคำนวณที่รันได้ทั้งในเธรดหลักและเธรดแยก (plasma-worker.js) — รับ/ส่งเฉพาะข้อมูลธรรมดา
export function runJob(kind, d) {
  const { parts, opt } = d;
  if (kind === "nest") { const res = nest(parts, opt); return { res, qtys: parts.map((p) => p.qty) }; }
  if (kind === "fillWith") { const res = nestFill(parts, d.fi, opt); return { res, qtys: parts.map((p) => p.qty) }; }
  if (kind === "fill") { // วางให้เต็มแผ่น: ชิ้นเดียว = หาจำนวนสูงสุด • หลายชิ้น = คงสัดส่วนแล้วเพิ่มจนเต็ม
    const o = opt, sheetA = o.sheetW * o.sheetH, base = parts.map((p) => Math.max(1, p.qty)), mk = (k) => parts.map((p, i) => ({ ...p, qty: base[i] * k }));
    let res, ps;
    if (parts.length === 1) { ps = [{ ...parts[0], qty: Math.ceil(sheetA / parts[0].area) + 5 }]; res = nest(ps, o); ps[0].qty = res.sheets.length ? res.sheets[0].placements.length : 0; res.failed = []; }
    else {
      const per = parts.reduce((a, p, i) => a + p.area * base[i], 0); let lo = 0, hi = Math.max(1, Math.floor(sheetA / per) + 1), best = null;
      while (lo < hi) { const mid = Math.ceil((lo + hi) / 2), q = mk(mid), r = nest(q, { ...o, timeMs: 1500 }); if (!r.failed.length) { lo = mid; best = { r, ps: q }; } else hi = mid - 1; }
      if (!best) { const q = mk(1); best = { r: nest(q, o), ps: q }; } res = best.r; ps = best.ps;
    }
    return { res, qtys: ps.map((p) => p.qty) };
  }
  throw new Error("งานไม่รู้จัก: " + kind);
}
