// © 2569 นุกูล ยอดเทียน — สร้างเพื่อบริษัท ร่วมมิตรคอนกรีต(บางเลน) จำกัด สงวนลิขสิทธิ์ ใช้ภายในบริษัทเท่านั้น ห้ามคัดลอกหรือเผยแพร่โดยไม่ได้รับอนุญาต
// Supabase: ใช้ตาราง worktrack_users ของเว็บเดิม (ล็อกอิน) และ wedge_panel_projects (โครงการ)
// โครงการเก็บเป็นข้อมูลฟอร์ม JSON เท่านั้น ไม่เก็บผลคำนวณ ไม่เก็บ PDF
import { autoSplit } from "./pile-calc.js?v=20261210072309";
import { SUPABASE_URL, SUPABASE_KEY, TABLE_PROJECTS, PILE_NOTIFY_URL } from "./config.js?v=20261210072309";

let client = null;
export function db() {
  if (!client) client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  return client;
}

export async function listUsers() {
  const { data, error } = await db().from("worktrack_users").select("*")
    .order("sort_order", { ascending: true, nullsFirst: false }).order("created_at");
  if (error) throw error;
  return (data || []).filter((u) => u.active !== false);
}

export async function refreshUser(id) {
  const { data } = await db().from("worktrack_users").select("*").eq("id", id).single();
  return data || null;
}

export async function listProjects(limit = 30) {
  const { data, error } = await db().from(TABLE_PROJECTS)
    .select("id,name,customer,seller,project_date,updated_at,updated_by").not("id", "like", "pile-%")
    .order("updated_at", { ascending: false }).limit(limit);
  if (error) throw error;
  return data || [];
}

export async function getProject(id) {
  const { data, error } = await db().from(TABLE_PROJECTS).select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data;
}

// form = ข้อมูลฟอร์มทั้งหมด (JSON) คืน id ของโครงการ
export async function saveProject({ id, form, user }) {
  const row = {
    id: id || "p-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name: String(form.pj || "").trim(),
    customer: String(form.cu || "").trim() || null,
    seller: String(form.sa || "").trim() || null,
    data: form,
    updated_at: new Date().toISOString(),
    updated_by: user?.name || null,
  };
  if (!id) row.created_by = user?.name || null;
  const { error } = await db().from(TABLE_PROJECTS).upsert(row);
  if (error) throw error;
  return row.id;
}

// ลบโครงการถาวร (เรียกหลังผู้ใช้ยืนยันแล้วเท่านั้น)
export async function deleteProject(id) {
  const { error } = await db().from(TABLE_PROJECTS).delete().eq("id", id);
  if (error) throw error;
}

// ---- งานเสาเข็ม (แท็บแบบเสาเข็ม) เก็บในตารางเดียวกับโครงการแผ่นกันดิน แยกด้วย id ขึ้นต้น "pile-" ----
// รหัสงาน = ปี พ.ศ. 2 หลัก + เดือน + วัน - ลำดับของวัน เช่น 691107-01
export const pileCodePrefix = (d = new Date()) => {
  const p2 = (n) => String(n).padStart(2, "0");
  return p2((d.getFullYear() + 543) % 100) + p2(d.getMonth() + 1) + p2(d.getDate());
};
export async function nextPileCode(d = new Date()) {
  const pre = pileCodePrefix(d);
  const { data, error } = await db().from(TABLE_PROJECTS).select("name").like("id", "pile-%").like("name", pre + "-%").limit(500);
  if (error) throw error;
  let max = (data || []).reduce((m, r) => Math.max(m, parseInt(String(r.name).slice(pre.length + 1), 10) || 0), 0);
  // คำขอจากหน้าติดตามมีรหัส RMC_{pre}-NN อยู่แล้ว: นับรวมด้วย เลขจะไม่ซ้ำกัน (ถ้าอ่านไม่ได้ ข้ามไป)
  try {
    const { data: rq } = await db().from(TABLE_REQUESTS).select("data").limit(500);
    (rq || []).forEach((r) => { const c = String((r.data && r.data.code) || ""), k = c.replace(/^RMC_/, ""); if (k.startsWith(pre + "-")) max = Math.max(max, parseInt(k.slice(pre.length + 1), 10) || 0); });
  } catch (e) {}
  return pre + "-" + String(max + 1).padStart(2, "0");
}

// ---- คำขอจากหน้า "ติดตามรายการคำนวณเสาเข็ม" (ตาราง pile_calc_requests: 1 แถว = 1 งาน ข้อมูลทั้งหมดอยู่ในคอลัมน์ data) ----
// สถานะ: received → drawn → sent → original (+ cancel) • บันทึกแบบแล้วเลื่อนจาก received เป็น drawn ให้อัตโนมัติ พร้อมใส่รหัสงาน
export const TABLE_REQUESTS = "pile_calc_requests";
// คืน data ใหม่ที่เลื่อนเป็น drawn แล้ว (ฟิลด์อื่นคงเดิม ต่อประวัติท้ายรายการ) • คืน null = ไม่ต้องแก้ (ไม่ใช่ received/drawn เช่นส่งแล้ว ห้ามถอยสถานะ)
export function applyDrawn(d, code, by, now = Date.now()) {
  if (!d || (d.status !== "received" && d.status !== "drawn")) return null;
  const rc = d.code || "RMC_" + code, hist = Array.isArray(d.history) ? d.history.slice() : [];
  if (d.status === "drawn" && d.code === rc) return null; // ไม่มีอะไรเปลี่ยน
  if (d.status === "received") hist.push({ t: now, by: by || "", note: "เขียนแบบแล้ว (รหัส " + rc + ")", status: "drawn" });
  return { ...d, status: "drawn", code: rc, history: hist };
}
// ข้อมูลคำขอใหม่ รูปแบบเดียวกับที่หน้าติดตามสร้าง (ค่าทุกช่องเป็นข้อความ) • status = received
export function newRequestData({ id, project, owner = "", location = "", requester = "", items, by = "", now = Date.now() }) {
  return { id, code: null, drop: "", check: null, items, owner, hammer: "", status: "received", history: [{ t: now, by, note: "กรอกคำขอจากโปรแกรมเขียนแบบ", status: "received" }], lineRaw: "", project, location, requester: requester || by, revisions: 0 };
}
// ---- แจ้งเตือนเทเลแกรม: ส่งเหตุการณ์ไปที่ Apps Script (รูปแบบเดียวกับที่หน้าติดตามส่ง) ----
// events: [{ status, code, project, owner, location, spec, by, note }] • ไม่ส่งเมื่อเปิดจากเครื่อง (localhost) หรือนอกเบราว์เซอร์ กันเทสต์ยิงข้อความเข้ากลุ่มจริง
const segN = (i) => (parseInt(i.segCount, 10) > 1 ? Math.min(3, parseInt(i.segCount, 10)) : 2); // จำนวนท่อนของเสาต่อเชื่อม (ไม่ระบุ = 2)
export const reqSpecTxt = (items) => (items || []).map((i) => {
  const sz = parseFloat(i.size), cm = Math.round(sz < 1 ? sz * 100 : sz), joined = i.joint === "joined", micro = !!(i.micro || i.joint === "micro");
  return (i.section === "S" ? "S-" : "I-") + cm + " ยาว " + (parseFloat(i.length) || 0) + " ม."
    + (micro ? " ไมโครไพล์" : joined ? " " + segN(i) + " ท่อนต่อเชื่อม (" + (String(i.segLen || "").includes("+") ? i.segLen : autoSplit(parseFloat(i.length) || 0, segN(i)).join("+")) + ")" : "")
    + (i.std === "factory" ? " โรงงาน" : "") + (+i.qty > 1 ? " ×" + i.qty : "")
    + (String(i.dowel || "").trim() ? " เหล็กเสริม " + String(i.dowel).trim() : "");
}).join(", ");
export const pileEventBody = (events) => JSON.stringify({ kind: "pile_calc_event", events });
export function notifyPileEvents(events) {
  try {
    const loc = typeof window !== "undefined" && window.location;
    if (!PILE_NOTIFY_URL || !loc || !/^https?:$/.test(loc.protocol) || ["localhost", "127.0.0.1", "[::1]"].includes(loc.hostname)) return false;
    fetch(PILE_NOTIFY_URL, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: pileEventBody(events), keepalive: true }).catch(() => {});
    return true;
  } catch (e) { return false; }
}
const evOf = (d, status, by, note) => ({ status, code: d.code || "", project: d.project || "", owner: d.owner || "", location: d.location || "", spec: reqSpecTxt(d.items), items: d.items || [], requester: d.requester || "", by: by || "", note: note || "" });
export async function createRequest(data, by) {
  const { data: ins, error } = await db().from(TABLE_REQUESTS).insert({ id: data.id, data, updated_at: new Date().toISOString(), updated_by: by || null }).select("id");
  if (error) throw error;
  if (!ins || !ins.length) throw new Error("ฐานข้อมูลไม่ให้เพิ่มคำขอ (ไม่มีสิทธิ์)");
  notifyPileEvents([evOf(data, "received", by)]); // แจ้งกลุ่ม: มีคำขอใหม่
  return data.id;
}
// ---- เปลี่ยนสถานะคำขอ (ในแท็บ "คำขอ"): สายงาน received → drawn → sent → original (+ cancel) ----
// ขั้นถัดไปจากสถานะปัจจุบัน (สถานะเก่าของหน้าติดตาม pdf_back/pdf_ok/revise ถือเป็นช่วง "ส่ง สย. แล้ว") • ย้อนกลับ 1 ขั้น
export const REQ_NEXT = { drawn: "sent", sent: "original", pdf_back: "original", pdf_ok: "original", revise: "original" };
export const REQ_BACK = { drawn: "received", sent: "drawn", pdf_back: "sent", pdf_ok: "sent", revise: "sent", original: "sent", cancel: "received" };
export async function setRequestStatus(rowId, status, by, { note = "", notify = true } = {}) {
  const { data: row, error } = await db().from(TABLE_REQUESTS).select("id,data").eq("id", rowId).maybeSingle();
  if (error) throw error;
  if (!row || !row.data) throw new Error("ไม่พบคำขอนี้แล้ว (อาจถูกลบ) กดรีเฟรช");
  const d = row.data;
  if (d.status === status) return d;
  const next = { ...d, status, history: [...(Array.isArray(d.history) ? d.history : []), { t: Date.now(), by: by || "", note, status }] };
  const { data: upd, error: e2 } = await db().from(TABLE_REQUESTS).update({ data: next, updated_at: new Date().toISOString(), updated_by: by || null }).eq("id", rowId).select("id");
  if (e2) throw e2;
  if (!upd || !upd.length) throw new Error("ฐานข้อมูลไม่ให้แก้ตารางคำขอ (ไม่มีสิทธิ์)");
  if (notify) notifyPileEvents([evOf(next, status, by, note)]); // แจ้งเทเลแกรม (เฉพาะไปข้างหน้า/ยกเลิก ย้อนสถานะไม่แจ้ง)
  return next;
}
// ลบคำขอถาวร (เรียกหลังผู้ใช้ยืนยันแล้วเท่านั้น) • ไม่ส่งแจ้งเตือนเทเลแกรม • ฟ้องถ้าลบไม่ได้ (ไม่มีสิทธิ์/ไม่พบ)
export async function deleteRequest(rowId) {
  const { data, error } = await db().from(TABLE_REQUESTS).delete().eq("id", rowId).select("id");
  if (error) throw error;
  if (!data || !data.length) throw new Error("ลบไม่ได้ (ไม่พบคำขอ หรือฐานข้อมูลไม่ให้ลบ)");
  return rowId;
}
// แก้ไขข้อมูลคำขอ (ชื่อโครงการ เจ้าของ สถานที่ ผู้ขอ รายการเสา) • สถานะ/รหัส/ประวัติเดิมคงไว้ และต่อประวัติ "แก้ไขคำขอ" (สถานะเดิม จึงไม่ขยับเส้นตาย 16:00) • ไม่แจ้งเทเลแกรม
export async function updateRequest(rowId, patch, by) {
  const { data: row, error } = await db().from(TABLE_REQUESTS).select("id,data").eq("id", rowId).maybeSingle();
  if (error) throw error;
  if (!row || !row.data) throw new Error("ไม่พบคำขอนี้แล้ว (อาจถูกลบ) กดรีเฟรช");
  const d = row.data, old = Array.isArray(d.items) ? d.items : [];
  const items = (patch.items || []).map((it, i) => ({ ...it, id: (old[i] && old[i].id) || it.id }));
  const next = { ...d, project: patch.project, owner: patch.owner || "", location: patch.location || "", requester: patch.requester || d.requester || "", items, history: [...(Array.isArray(d.history) ? d.history : []), { t: Date.now(), by: by || "", note: "แก้ไขคำขอ", status: d.status }] };
  const { data: upd, error: e2 } = await db().from(TABLE_REQUESTS).update({ data: next, updated_at: new Date().toISOString(), updated_by: by || null }).eq("id", rowId).select("id");
  if (e2) throw e2;
  if (!upd || !upd.length) throw new Error("ฐานข้อมูลไม่ให้แก้ตารางคำขอ (ไม่มีสิทธิ์)");
  return next;
}
export async function markRequestDrawn(rowId, code, by) {
  const { data: row, error } = await db().from(TABLE_REQUESTS).select("id,data").eq("id", rowId).maybeSingle();
  if (error) throw error;
  if (!row) return "missing";
  const next = applyDrawn(row.data, code, by);
  if (!next) return "same";
  // .select() เพื่อดูว่าแก้ได้จริงกี่แถว: ฐานข้อมูลที่ไม่ให้สิทธิ์แก้จะไม่ฟ้อง error แต่ไม่แก้อะไรเลย (ได้ 0 แถว)
  const { data: upd, error: e2 } = await db().from(TABLE_REQUESTS).update({ data: next, updated_at: new Date().toISOString() }).eq("id", rowId).select("id");
  if (e2) throw e2;
  if (!upd || !upd.length) throw new Error("ฐานข้อมูลไม่ให้แก้ตารางคำขอ (ไม่มีสิทธิ์)");
  if (row.data.status === "received") notifyPileEvents([evOf(next, "drawn", by)]); // แจ้งกลุ่ม: เขียนแบบ/คำนวณเสร็จแล้ว (เฉพาะตอนเปลี่ยนจาก received จริง)
  return next.code;
}
// job = { code, project:{pj,ow,lo}, piles:[...] } คืน id
export async function savePileJob({ id, job, user }) {
  const row = {
    id: id || "pile-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    name: job.code + " " + (job.label || job.project.ow || job.project.pj || ""), // ใช้ชื่อเจ้าของค้นหางาน
    customer: String(job.project.ow || "").trim() || null,
    data: { kind: "pile", ...job },
    updated_at: new Date().toISOString(),
    updated_by: user?.name || null,
  };
  if (!id) row.created_by = user?.name || null;
  const { error } = await db().from(TABLE_PROJECTS).upsert(row);
  if (error) throw error;
  return row.id;
}
export async function listPileJobs(limit = 30) {
  const { data, error } = await db().from(TABLE_PROJECTS).select("id,name,customer,data,updated_at,updated_by").like("id", "pile-%").order("updated_at", { ascending: false }).limit(limit);
  if (error) throw error;
  return data || [];
}
