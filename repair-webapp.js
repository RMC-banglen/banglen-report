// ============================================================
// Apps Script แยก — ระบบแจ้งซ่อม (หน้า repair.html) อย่างเดียว ไม่เกี่ยวกับผลลูกปูน
// หน้าที่: รับเหตุการณ์จาก repair.html → ส่ง Telegram เข้ากลุ่มช่าง · เตือนงานค้างทุก 10 นาที
//         รอบงานประจำของช่าง + เปิดใบงาน PM ให้เอง (ทุกวัน 08:00) · สรุปประจำสัปดาห์ (จันทร์ 08:00)
//
// วิธีติดตั้ง (ครั้งเดียว):
//   1. เปิด https://script.google.com → New project → ตั้งชื่อ "แจ้งซ่อม"
//   2. ลบโค้ดเดิม วางโค้ดนี้ทั้งหมด → Save
//   3. ช่องเลือกฟังก์ชันด้านบน เลือก setup → กด Run → อนุญาตสิทธิ์
//      (จะส่งข้อความทดสอบเข้ากลุ่มช่าง + ตั้งเตือนงานค้างทุก 10 นาทีให้)
//   4. Deploy → New deployment → ⚙️ Web app → Execute as: Me · Who has access: Anyone → Deploy
//   5. คัดลอก Web app URL ไปใส่ GAS_URL ใน repair.html
// ============================================================

var TELEGRAM_TOKEN = '';        // โทเคนบอท (ตัวเดียวกับบอทแจ้งเตือนเดิม)
var TELEGRAM_CHAT_REPAIR = '';  // ไอดีกลุ่ม "Rmc ซ่อมบำรุงบางเลน"
var TELEGRAM_CHAT_PILE = '';    // ไอดีกลุ่ม "Rmc คำนวณเสาเข็ม" — แจ้งเตือน "ขอรายการคำนวณเสาเข็ม" (ถ้าว่าง = ไม่ส่ง)

var SUPABASE_URL = 'https://npxzerdirspwunuckcqr.supabase.co';
var SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5weHplcmRpcnNwd3VudWNrY3FyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODAxMjUxMjIsImV4cCI6MjA5NTcwMTEyMn0.4C1MucMeqPozXSfErLM44at7dykfzfFQvpVnoqmrMQI';
var REPAIR_PAGE_URL = 'https://rmc-banglen.github.io/banglen-report/repair.html';

function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    if (data.kind === 'repair_event') notifyRepair(data);
    if (data.kind === 'pile_calc_event') notifyPileCalc(data);
    return ContentService.createTextOutput(JSON.stringify({ success: true })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ success: false, message: err.message })).setMimeType(ContentService.MimeType.JSON);
  }
}
function doGet() {
  return ContentService.createTextOutput('repair webapp ok');
}

// ── Telegram ────────────────────────────────────────────────
function sendTelegram(text) {
  if (!TELEGRAM_TOKEN || !TELEGRAM_CHAT_REPAIR) { Logger.log('ยังไม่ได้ใส่ TELEGRAM_TOKEN / TELEGRAM_CHAT_REPAIR'); return; }
  UrlFetchApp.fetch('https://api.telegram.org/bot' + TELEGRAM_TOKEN + '/sendMessage', {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({ chat_id: TELEGRAM_CHAT_REPAIR, text: text, parse_mode: 'HTML', disable_web_page_preview: true }),
    muteHttpExceptions: true
  });
}
function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
var URG = { stop: '🔴 เครื่องหยุด', abnormal: '🟠 ผิดปกติ', normal: '🟢 ไม่ด่วน' };
function dur(ms) {
  var m = Math.round(ms / 60000);
  if (m < 60) return m + ' นาที';
  var h = Math.floor(m / 60), mm = m % 60;
  if (h < 24) return h + ' ชม.' + (mm ? ' ' + mm + ' นาที' : '');
  return Math.floor(h / 24) + ' วัน ' + (h % 24) + ' ชม.';
}
function jobLink(id) {
  return '\n<a href="' + REPAIR_PAGE_URL + '#' + id + '">👉 เปิดใบงาน</a>';
}

// เหตุการณ์จากหน้า repair.html
function notifyRepair(d) {
  var r = d.req || {}, L = [];
  var head = '<b>' + esc(r.ticket_no || '') + '</b> · ' + esc(r.asset_name || '');
  if (d.event === 'new') {
    L.push('🔧 <b>แจ้งซ่อมใหม่</b> — ' + (URG[r.urgency] || ''));
    L.push(head);
    L.push('อาการ: ' + esc(r.symptom || '-'));
    L.push('แจ้งโดย: ' + esc(r.reporter_name || '-') + ' (' + esc(r.reporter_dept || '-') + ')');
    if (r.photos && r.photos.length) L.push('📷 มีรูป ' + r.photos.length + ' รูป');
    L.push('<i>ช่างที่ว่าง กดเปิดใบงานแล้วกด "รับงาน"</i>');
  } else if (d.event === 'assigned') {
    L.push('👷 <b>มอบหมายงาน</b> — ' + head);
    L.push('มอบให้: <b>' + esc(r.technician || '-') + '</b> (โดย ' + esc(d.actor || r.assigned_by || 'หัวหน้า') + ')');
    L.push('อาการ: ' + esc(r.symptom || '-'));
    L.push('<i>' + esc(r.technician || 'ช่าง') + ' กดรับงานในแอป</i>');
  } else if (d.event === 'declined') {
    L.push('↩ <b>ช่างส่งคืนงาน</b> — ' + head);
    L.push('โดย: ' + esc(d.actor || '-') + (d.note ? ' — ' + esc(d.note) : ''));
    var hd = headTagsFor(headList(), r.asset_category);
    L.push('งานกลับไปรอรับ ' + (hd ? hd + ' ' : '') + 'ช่วยมอบหมายใหม่');
  } else if (d.event === 'accepted') {
    L.push('🙋 ' + esc(d.actor || r.technician || '') + ' รับงานแล้ว — ' + head);
  } else if (d.event === 'waiting_parts') {
    L.push('⏸ <b>รออะไหล่</b> — ' + head);
    if (d.note) L.push('รอ: ' + esc(d.note));
  } else if (d.event === 'outsourced') {
    L.push('🚚 <b>ส่งซ่อมนอก</b> — ' + head);
    L.push('ร้าน: <b>' + esc(r.outsource_vendor || '-') + '</b>');
    if (r.outsource_eta) L.push('คาดว่าเสร็จ: ' + thDate(r.outsource_eta));
    if (r.outsource_est) L.push('ประเมิน: ' + Number(r.outsource_est).toLocaleString() + ' บาท');
    L.push('ช่าง: ' + esc(r.technician || d.actor || '-') + (d.note ? ' · ' + esc(d.note) : ''));
    var hh = headTagsFor(headList(), r.asset_category);
    if (hh) L.push(hh + ' (รับทราบการส่งซ่อมนอก)');
  } else if (d.event === 'done' && r.kind === 'pm') {
    L.push('✅ <b>ทำ PM เสร็จ</b> — ' + head);
    L.push('ช่าง: ' + esc(r.technician || '-') + (r.helpers ? ' + ' + esc(r.helpers) : ''));
    L.push('ทำ: ' + esc(r.work_done || '-'));
    L.push('<i>อัปเดตวันที่ทำในรอบงานประจำให้แล้ว</i>');
  } else if (d.event === 'done') {
    var cost = (Number(r.parts_cost) || 0) + (Number(r.vendor_cost) || 0);
    L.push('✅ <b>ซ่อมเสร็จ</b> — ' + head);
    L.push('ช่าง: ' + esc(r.technician || '-') + (r.helpers ? ' + ' + esc(r.helpers) : ''));
    L.push('สาเหตุ: ' + esc(r.cause || '-'));
    L.push('ทำ: ' + esc(r.work_done || '-'));
    if (cost > 0) L.push('ค่าใช้จ่าย: ' + cost.toLocaleString() + ' บาท');
    if (r.reported_at && r.done_at) L.push('ใช้เวลา: ' + dur(new Date(r.done_at) - new Date(r.reported_at)));
    L.push('<i>' + esc(r.reporter_name || 'ผู้แจ้ง') + ' ตรวจแล้วกด "ใช้งานได้แล้ว ปิดงาน"</i>');
  } else if (d.event === 'reopened') {
    L.push('👎 <b>ยังไม่หาย ส่งกลับให้ช่าง</b> — ' + head);
    if (d.note) L.push('อาการ: ' + esc(d.note));
    L.push('ช่าง: ' + esc(r.technician || '-'));
  } else if (d.event === 'closed') {
    L.push('👍 ปิดงาน ' + head + ' (ยืนยันโดย ' + esc(d.actor || '') + ')');
  } else if (d.event === 'cancelled') {
    L.push('✖️ ยกเลิกใบแจ้ง ' + head + (d.note ? ' — ' + esc(d.note) : ''));
  } else {
    return;
  }
  var withLink = !(d.event === 'closed' || d.event === 'cancelled' || (d.event === 'done' && r.kind === 'pm')) && r.id;
  sendTelegram(L.join('\n') + (withLink ? jobLink(r.id) : ''));
}

// ── เตือนงานค้าง (ตั้งให้รันทุก 10 นาทีด้วย setup) ─────────────
//   🔴 เครื่องหยุด: ยังไม่มีช่างรับเกิน 15 นาที → เตือนซ้ำทุก 15 นาที (ตลอดเวลา)
//   🟠 ผิดปกติ: เกิน 2 ชม. เตือนซ้ำทุก 2 ชม. · 🟢 ไม่ด่วน: เกิน 1 วัน (เฉพาะ 07:00–18:00)
//   ซ่อมเสร็จแต่ผู้แจ้งยังไม่ยืนยันเกิน 1 วัน → เตือนวันละครั้ง
function repairReminderCheck() {
  try { pileCalcDaily(); } catch (err) { Logger.log('pileCalcDaily: ' + err.message); }
  try { pileCalcDeadlineCheck(); } catch (err) { Logger.log('pileCalcDeadlineCheck: ' + err.message); }
  try { pileTelegramPoll(); } catch (err) { Logger.log('pileTelegramPoll: ' + err.message); }
  try { pileCleanupPdf(); } catch (err) { Logger.log('pileCleanupPdf: ' + err.message); }
  var now = new Date();
  var hour = Number(Utilities.formatDate(now, 'Asia/Bangkok', 'H'));
  var workHours = hour >= 7 && hour < 18;
  var res = sb('get', 'repair_requests?site=eq.banglen&status=in.(open,assigned,done,outsourced)'
    + '&select=id,ticket_no,asset_name,asset_category,urgency,symptom,reporter_name,status,reported_at,done_at,last_alert_at,alert_count,outsource_vendor,outsource_eta,technician,updated_at');
  if (res.getResponseCode() >= 300) res = sb('get', 'repair_requests?site=eq.banglen&status=in.(open,done)'
    + '&select=id,ticket_no,asset_name,asset_category,urgency,symptom,reporter_name,status,reported_at,done_at,last_alert_at,alert_count');
  if (res.getResponseCode() >= 300) { Logger.log('repairReminderCheck: ' + res.getContentText()); return; }
  var headL = headList();
  JSON.parse(res.getContentText() || '[]').forEach(function (r) {
    var heads = headTagsFor(headL, r.asset_category);
    if (r.status === 'assigned') {
      // ช่างที่ถูกมอบหมายยังไม่กดรับ: เตือนตามความเร่งด่วนเหมือนงานรอรับ นับเวลาจากตอนมอบหมาย (updated_at)
      var aAge = now - new Date(r.updated_at || r.reported_at), aLast = r.last_alert_at ? now - new Date(r.last_alert_at) : Infinity;
      var aEvery = r.urgency === 'stop' ? 15 * 60e3 : r.urgency === 'abnormal' ? 2 * 3600e3 : 24 * 3600e3;
      if (r.urgency !== 'stop' && !workHours) return;
      if (aAge < aEvery || aLast < aEvery) return;
      sendTelegram('👷⏰ <b>' + esc(r.technician || 'ช่าง') + ' ยังไม่กดรับงานที่ถูกมอบหมาย</b> ' + dur(aAge) + '\n' + (URG[r.urgency] || '') + ' <b>' + esc(r.ticket_no) + '</b> · ' + esc(r.asset_name)
        + '\nอาการ: ' + esc(r.symptom || '-') + (((r.alert_count || 0) + 1) >= 3 && heads ? '\n' + heads + ' (ช่วยตาม/มอบหมายใหม่)' : '') + jobLink(r.id));
      sb('patch', 'repair_requests?id=eq.' + r.id, { last_alert_at: now.toISOString(), alert_count: (r.alert_count || 0) + 1 });
      return;
    }
    if (r.status === 'outsourced') {
      // รถอยู่ร้านนอก: เตือนเฉพาะเมื่อเลยวันคาดเสร็จ (วันละครั้ง ช่วงเวลาทำงาน) — ตามช่างให้ไปถามร้าน
      var today = Utilities.formatDate(now, 'Asia/Bangkok', 'yyyy-MM-dd');
      if (!workHours || !r.outsource_eta || String(r.outsource_eta).slice(0, 10) >= today) return;
      if (r.last_alert_at && now - new Date(r.last_alert_at) < 24 * 3600e3) return;
      var late = Math.round((new Date(today + 'T00:00:00Z') - new Date(String(r.outsource_eta).slice(0, 10) + 'T00:00:00Z')) / 864e5);
      sendTelegram('🚚⏰ <b>รถอยู่ร้านนอกเลยกำหนด ' + late + ' วัน</b>\n<b>' + esc(r.ticket_no) + '</b> · ' + esc(r.asset_name) + ' — ร้าน ' + esc(r.outsource_vendor || '-')
        + '\nคาดว่าเสร็จ ' + thDate(r.outsource_eta) + ' — ช่างช่วยโทรถามร้าน' + (heads ? '\n' + heads : '') + jobLink(r.id));
      sb('patch', 'repair_requests?id=eq.' + r.id, { last_alert_at: now.toISOString(), alert_count: (r.alert_count || 0) + 1 });
      return;
    }
    var since = r.status === 'done' ? new Date(r.done_at) : new Date(r.reported_at);
    var age = now - since, last = r.last_alert_at ? now - new Date(r.last_alert_at) : Infinity;
    var first, every, msg;
    if (r.status === 'done') {
      if (!workHours) return;
      first = every = 24 * 3600e3;
      msg = '⏳ <b>ซ่อมเสร็จแล้ว ยังไม่มีคนยืนยันปิดงาน</b> (' + dur(age) + ')\n<b>' + esc(r.ticket_no) + '</b> · ' + esc(r.asset_name)
          + '\n' + esc(r.reporter_name || 'ผู้แจ้ง') + ' ช่วยตรวจแล้วกดปิดงานด้วย' + (heads ? '\n' + heads + ' (หัวหน้าปิดแทนได้)' : '');
    } else {
      if (r.urgency === 'stop') { first = every = 15 * 60e3; }
      else if (r.urgency === 'abnormal') { if (!workHours) return; first = every = 2 * 3600e3; }
      else { if (!workHours) return; first = every = 24 * 3600e3; }
      var n = (r.alert_count || 0) + 1;
      msg = (r.urgency === 'stop' ? '🚨' : '⏰') + ' <b>ยังไม่มีช่างรับงาน</b> ' + dur(age) + (n >= 3 ? ' — ‼️ หัวหน้าช่างช่วยจัดคน' + (heads ? ' ' + heads : '') : '')
          + '\n' + (URG[r.urgency] || '') + ' <b>' + esc(r.ticket_no) + '</b> · ' + esc(r.asset_name)
          + '\nอาการ: ' + esc(r.symptom || '-');
    }
    if (age < first || last < every) return;
    sendTelegram(msg + jobLink(r.id));
    sb('patch', 'repair_requests?id=eq.' + r.id, { last_alert_at: now.toISOString(), alert_count: (r.alert_count || 0) + 1 });
  });
}

// @แท็กหัวหน้าช่าง (ตั้งชื่อผู้ใช้ Telegram ในแดชบอร์ด แท็บแจ้งซ่อม → รายชื่อช่าง) — แท็กแล้วมือถือหัวหน้าเด้งแม้ปิดเสียงกลุ่ม
// หัวหน้าฝ่ายที่ตั้งหมวดไว้ ถูกแท็กเฉพาะงานในหมวดนั้น (fleet = รถขนส่ง+เครนรถ · factory = อื่นๆ) · หัวหน้าช่างถูกแท็กทุกงาน
function headList() {
  var r = sb('get', 'repair_staff?site=eq.banglen&role=in.(head,manager)&active=eq.true&select=telegram,role,scope');
  if (r.getResponseCode() >= 300) r = sb('get', 'repair_staff?site=eq.banglen&role=in.(head,manager)&active=eq.true&select=telegram,role');
  if (r.getResponseCode() >= 300) return [];
  return JSON.parse(r.getContentText() || '[]').filter(function (x) { return x.telegram; });
}
function headTagsFor(list, cat) {
  var fleet = cat === 'รถขนส่ง' || cat === 'เครนรถขนส่ง';
  return list.filter(function (x) {
    if (x.role !== 'manager' || !x.scope || x.scope === 'all') return true;
    return x.scope === 'fleet' ? fleet : !fleet;
  }).map(function (x) { return '@' + x.telegram; }).join(' ');
}
function sb(method, path, payload, returnRows) {
  var headers = { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY, 'Content-Type': 'application/json' };
  if (returnRows) headers.Prefer = 'return=representation';
  var opts = { method: method, headers: headers, muteHttpExceptions: true };
  if (payload) opts.payload = JSON.stringify(payload);
  return UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/' + path, opts);
}

// ── รอบงานประจำของช่าง (PM / เปลี่ยนอุปกรณ์ตามรอบ) → กลุ่มซ่อมบำรุงด้วย ──────
// อ่านจากตาราง calibration_items (หน้า "รอบงานประจำ" บนแดชบอร์ด) เฉพาะที่ผู้รับผิดชอบมีคำว่า "ช่าง" (เช่น ช่างวัฒ)
// กติกาเดียวกับแดชบอร์ด: เกินกำหนด / ใกล้ถึง (รอบนับวัน = ล่วงหน้า 3 วัน, รอบเดือน/ปี = ล่วงหน้า 30 วัน)
// หมวด "เปลี่ยนเมื่อชำรุด" ไม่เตือน · ส่งวันละครั้ง 08:00 (ตั้งด้วย setup) — กลุ่มหลักยังได้เตือนตามเดิม ไม่ได้ย้าย
var DASHBOARD_URL = 'https://rmc-banglen.github.io/banglen-report/';
var PILE_TRACK_URL = 'https://rmc-banglen.github.io/banglen-report/wedge-panel/#req';   // แท็บ "คำขอ" ในโปรแกรมเขียนแบบเสาเข็ม
function routineCheck() {
  var res = sb('get', 'calibration_items?select=id,name,category,interval_type,interval_value,next_cal_date,responsible');
  if (res.getResponseCode() >= 300) { Logger.log('routineCheck: ' + res.getContentText()); return; }
  var today = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd');
  var t0 = new Date(today + 'T00:00:00Z').getTime();
  // ใบงาน PM ที่ยังไม่ปิด (กันเปิดซ้ำ) — ถ้ายังไม่ได้รัน supabase-repair-v2.sql จะอ่านไม่ได้ → แค่เตือน ไม่เปิดใบงาน
  var openPm = {}, canPm = true;
  var act = sb('get', 'repair_requests?kind=eq.pm&status=in.(open,accepted,in_progress,waiting_parts,done)&select=id,ticket_no,pm_item_id');
  if (act.getResponseCode() >= 300) canPm = false;
  else JSON.parse(act.getContentText() || '[]').forEach(function (t) { openPm[t.pm_item_id] = t; });
  var overdue = [], soon = [];
  JSON.parse(res.getContentText() || '[]').forEach(function (x) {
    if (String(x.responsible || '').indexOf('ช่าง') < 0) return;
    if (x.category === 'เปลี่ยนเมื่อชำรุด' || !x.next_cal_date) return;
    var days = Math.round((new Date(String(x.next_cal_date).slice(0, 10) + 'T00:00:00Z').getTime() - t0) / 864e5);
    var warn = x.interval_type === 'day' ? 3 : 30;
    if (days > warn) return;
    var line = '• ' + esc(x.name) + ' — ' + esc(x.responsible) + ' · กำหนด ' + thDate(x.next_cal_date);
    // เหลือ ≤ 7 วัน (หรือเกินแล้ว) → เปิดใบงาน PM ให้ช่างกดรับ/ปิดเหมือนงานซ่อม
    var t = openPm[x.id];
    if (!t && canPm && days <= PM_OPEN_DAYS) t = createPmTicket(x, days);
    if (t) line += ' → <a href="' + REPAIR_PAGE_URL + '#' + t.id + '">' + esc(t.ticket_no) + '</a>';
    if (days < 0) overdue.push(line + ' <b>(เกินมา ' + (-days) + ' วัน)</b>');
    else soon.push(line + ' (อีก ' + days + ' วัน)');
  });
  if (!overdue.length && !soon.length) return;
  var L = ['🗓 <b>รอบงานประจำของช่าง</b>'];
  if (overdue.length) { L.push(''); L.push('🔴 <b>เกินกำหนด ' + overdue.length + ' รายการ</b>'); L = L.concat(overdue); }
  if (soon.length) { L.push(''); L.push('🟡 <b>ใกล้ถึงกำหนด ' + soon.length + ' รายการ</b>'); L = L.concat(soon); }
  L.push('');
  L.push('<i>เหลือ 7 วัน ระบบเปิดใบงาน PM ให้เอง — ช่างกดรับงาน ทำเสร็จกด "ทำ PM เสร็จ" วันที่ในรอบงานประจำจะอัปเดตเอง</i>');
  sendTelegram(L.join('\n'));
}
var PM_OPEN_DAYS = 7;
function createPmTicket(x, days) {
  var iv = x.interval_type === 'day' ? 'ทุก ' + x.interval_value + ' วัน' : x.interval_type === 'month' ? 'ทุก ' + x.interval_value + ' เดือน' : 'ทุก ' + x.interval_value + ' ปี';
  var row = { site: 'banglen', kind: 'pm', pm_item_id: x.id, asset_name: x.name, asset_category: 'PM', urgency: 'normal',
    symptom: 'PM ตามรอบ (' + iv + ') · กำหนด ' + thDate(x.next_cal_date) + (days < 0 ? ' — เกินมา ' + (-days) + ' วัน' : ''),
    reporter_name: 'ระบบ (รอบงานประจำ)', reporter_dept: 'PM', status: 'open' };
  var r = sb('post', 'repair_requests', [row], true);
  if (r.getResponseCode() >= 300) { Logger.log('createPmTicket: ' + r.getContentText()); return null; }
  var t = JSON.parse(r.getContentText())[0];
  sb('post', 'repair_events', [{ request_id: t.id, actor: 'ระบบ', action: 'เปิดใบงาน PM ตามรอบ', note: x.responsible || null }]);
  return t;
}

// ── สรุปประจำสัปดาห์ (ทุกวันจันทร์ 08:00) ─────────────────────
function weeklySummary() {
  var now = new Date(), since = new Date(now.getTime() - 7 * 864e5);
  var res = sb('get', 'repair_requests?site=eq.banglen&status=neq.cancelled&or=(reported_at.gte.' + since.toISOString() + ',done_at.gte.' + since.toISOString()
    + ',status.in.(open,assigned,accepted,in_progress,waiting_parts,outsourced,done))&select=*');
  if (res.getResponseCode() >= 300) { Logger.log('weeklySummary: ' + res.getContentText()); return; }
  var rows = JSON.parse(res.getContentText() || '[]');
  var isPm = function (r) { return r.kind === 'pm'; };
  var newR = rows.filter(function (r) { return !isPm(r) && new Date(r.reported_at) >= since; });
  var doneR = rows.filter(function (r) { return !isPm(r) && r.done_at && new Date(r.done_at) >= since; });
  var openR = rows.filter(function (r) { return ['open', 'assigned', 'accepted', 'in_progress', 'waiting_parts', 'outsourced'].indexOf(r.status) >= 0; });
  var waitR = rows.filter(function (r) { return r.status === 'done'; });
  var pmDone = rows.filter(function (r) { return isPm(r) && r.done_at && new Date(r.done_at) >= since; }).length;
  // เครื่องหยุด: เฉพาะช่วง 7 วันนี้ ของงานที่แจ้งว่า "เครื่องหยุด"
  var downH = 0, byAsset = {};
  rows.filter(function (r) { return !isPm(r) && r.urgency === 'stop'; }).forEach(function (r) {
    var a = Math.max(new Date(r.reported_at).getTime(), since.getTime());
    var b = r.done_at ? new Date(r.done_at).getTime() : now.getTime();
    if (b > a) { downH += (b - a) / 3600e3; byAsset[r.asset_name] = (byAsset[r.asset_name] || 0) + (b - a) / 3600e3; }
  });
  var cnt = {};
  newR.forEach(function (r) { cnt[r.asset_name] = (cnt[r.asset_name] || 0) + 1; });
  var top = Object.keys(cnt).sort(function (x, y) { return cnt[y] - cnt[x] || (byAsset[y] || 0) - (byAsset[x] || 0); }).slice(0, 3);
  var cost = doneR.reduce(function (s, r) { return s + (Number(r.parts_cost) || 0) + (Number(r.vendor_cost) || 0); }, 0);
  var avgRep = doneR.length ? doneR.reduce(function (s, r) { return s + (new Date(r.done_at) - new Date(r.reported_at)); }, 0) / doneR.length : null;
  var L = ['📊 <b>สรุปงานซ่อม 7 วันที่ผ่านมา</b> (' + thDate(Utilities.formatDate(since, 'Asia/Bangkok', 'yyyy-MM-dd')) + ' – ' + thDate(Utilities.formatDate(now, 'Asia/Bangkok', 'yyyy-MM-dd')) + ')', ''];
  L.push('🔧 แจ้งซ่อมใหม่ <b>' + newR.length + '</b> · ซ่อมเสร็จ <b>' + doneR.length + '</b>' + (pmDone ? ' · ทำ PM ' + pmDone : ''));
  L.push('⏱ เครื่องหยุดรวม <b>' + downH.toFixed(1) + ' ชม.</b>' + (avgRep != null ? ' · ซ่อมเฉลี่ย ' + dur(avgRep) : ''));
  if (cost > 0) L.push('💰 ค่าอะไหล่+จ้างนอก ' + Math.round(cost).toLocaleString() + ' บาท');
  if (top.length) {
    L.push(''); L.push('<b>เสียบ่อยสุด</b>');
    top.forEach(function (n, i) { L.push((i + 1) + '. ' + esc(n) + ' — ' + cnt[n] + ' ครั้ง' + (byAsset[n] ? ' · หยุด ' + byAsset[n].toFixed(1) + ' ชม.' : '')); });
  }
  L.push('');
  if (openR.length) {
    L.push('⏳ <b>งานค้างตอนนี้ ' + openR.length + ' ใบ</b>');
    openR.slice(0, 8).forEach(function (r) { L.push('• <a href="' + REPAIR_PAGE_URL + '#' + r.id + '">' + esc(r.ticket_no) + '</a> ' + esc(r.asset_name) + ' (' + dur(now - new Date(r.reported_at)) + ')'); });
  } else L.push('✅ ไม่มีงานค้าง');
  if (waitR.length) L.push('🕓 ซ่อมเสร็จรอผู้แจ้งยืนยัน ' + waitR.length + ' ใบ');
  L.push(''); L.push('<a href="' + DASHBOARD_URL + '">👉 ดูแดชบอร์ด</a>');
  sendTelegram(L.join('\n'));
}
function thDate(v) {
  var p = String(v || '').slice(0, 10).split('-');
  return p.length === 3 ? Number(p[2]) + '/' + Number(p[1]) + '/' + (Number(p[0]) + 543) : '-';
}

// ── ขอรายการคำนวณเสาเข็ม → กลุ่ม Rmc คำนวณเสาเข็ม ──────────────────────────
// หน้า pile-calc-request.html ส่งเหตุการณ์ (งานใหม่/เปลี่ยนสถานะ) มาที่ doPost · เตือนงานเกินกำหนดทุกเช้า 08:00 (จันทร์–เสาร์)
var PILE_SLA = { draw: 1, send: 1, pdf: 2, original: 7 };  // วัน — ให้ตรงกับค่าตั้งในหน้า pile-calc-request
var PILE_MSG = {
  received: ['🆕', 'คำขอคำนวณเสาเข็มใหม่', function () { return pileDueHint(); }],
  drawn:    ['✏️', 'เขียนแบบ/คำนวณเสร็จแล้ว', function () { return 'ต่อไป: ส่ง PDF ให้ สย.'; }],
  sent:     ['📤', 'ส่ง PDF ให้ สย. แล้ว', function () { return '⏱ รอเอกสารตัวจริงภายใน ' + PILE_SLA.original + ' วัน'; }],
  pdf_back: ['📥', 'ได้ PDF กลับจาก สย. แล้ว', function () { return pileDueHintCheck(); }],
  pdf_ok:   ['✅', 'ตรวจ PDF ผ่านแล้ว', function () { return '⏱ รอเอกสารตัวจริงภายใน ' + PILE_SLA.original + ' วัน'; }],
  revise:   ['↩️', 'ส่งแก้กลับ สย.', function () { return '⏱ รอ สย. ส่งคืนภายใน ' + PILE_SLA.pdf + ' วัน'; }],
  original: ['🏁', 'ได้เอกสารตัวจริงแล้ว — จบงาน', function () { return ''; }],
  cancel:   ['🚫', 'ยกเลิกงาน', function () { return ''; }]
};
var PILE_STL = { received: 'รับคำขอแล้ว', drawn: 'เขียนแบบ/คำนวณเสร็จ', sent: 'ส่ง PDF ให้ สย. แล้ว', pdf_back: 'ได้ PDF กลับแล้ว — รอตรวจ', pdf_ok: 'ตรวจ PDF ผ่าน', revise: 'ส่งแก้กลับ สย.', original: 'ได้เอกสารตัวจริงแล้ว', cancel: 'ยกเลิก' };
function pileChat() {
  return PropertiesService.getScriptProperties().getProperty('PILE_CHAT_ID') || TELEGRAM_CHAT_PILE;
}
function sendPile(text, replyTo, retried) {
  var chat = pileChat();
  if (!TELEGRAM_TOKEN || !chat) { Logger.log('ยังไม่ได้ใส่ TELEGRAM_TOKEN / TELEGRAM_CHAT_PILE'); return; }
  var body = { chat_id: chat, text: text, parse_mode: 'HTML', disable_web_page_preview: true };
  if (replyTo) { body.reply_to_message_id = replyTo; body.allow_sending_without_reply = true; }
  var res = UrlFetchApp.fetch('https://api.telegram.org/bot' + TELEGRAM_TOKEN + '/sendMessage', {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(body),
    muteHttpExceptions: true
  });
  // กลุ่มถูกอัปเกรดเป็นซูเปอร์กรุ๊ป ไอดีเปลี่ยน → Telegram บอกไอดีใหม่ ปรับตามแล้วส่งซ้ำ
  try {
    var j = JSON.parse(res.getContentText() || '{}');
    if (!j.ok && j.parameters && j.parameters.migrate_to_chat_id && !retried) {
      PropertiesService.getScriptProperties().setProperty('PILE_CHAT_ID', String(j.parameters.migrate_to_chat_id));
      sendPile(text, null, true);
    }
  } catch (e) {}
}
function pileLine(e) {
  return pileBlock({ code: e.code || '', project: e.project, owner: e.owner, location: e.location, requester: e.requester, items: e.items, spec: e.spec });
}
function notifyPileCalc(d) {
  var evs = d.events || [];
  var groups = {}, order = [];
  evs.forEach(function (e) {
    var k = PILE_MSG[e.status] ? e.status : null; if (!k) return;
    if (!groups[k]) { groups[k] = []; order.push(k); }
    groups[k].push(e);
  });
  order.forEach(function (k) {
    var m = PILE_MSG[k], list = groups[k], by = list[0].by;
    var L = [m[0] + ' <b>' + m[1] + '</b>' + (list.length > 1 ? ' ' + list.length + ' งาน' : '')];
    list.forEach(function (e) {
      L.push(pileLine(e));
      if (k === 'revise' && e.note) L.push('   เหตุผล: ' + esc(e.note));
      if (k === 'revise' && e.revisions) L.push('   (แก้ครั้งที่ ' + e.revisions + ')');
    });
    var hint = m[2](); if (hint) L.push('\n' + hint);
    if (by) L.push('โดย ' + esc(by));
    L.push('<a href="' + PILE_TRACK_URL + '">👉 เปิดแท็บ คำขอ (โปรแกรมเขียนแบบ)</a>');
    sendPile(L.join('\n'));
  });
}
// ── กำหนดเขียนแบบ/คำนวณ: งานที่เข้าวันไหน ต้องเสร็จภายใน 16:00 น. ของวันนั้น ─────────────
// เข้าหลัง 16:00 หรือวันอาทิตย์ → เลื่อนเป็น 16:00 ของวันทำการถัดไป (จันทร์–เสาร์) · เวลาไทย (UTC+7)
function pileStageStart(r) {
  var h = r.history || [];
  if (!h.length) return null;
  var i = h.length - 1;
  while (i > 0 && h[i - 1].status === h[i].status) i--;
  return h[i].t;
}
var PILE_DUE_MIN = 16 * 60;
function pileDeadline(t) {
  var b = new Date(t + 7 * 36e5);
  var y = b.getUTCFullYear(), m = b.getUTCMonth(), d = b.getUTCDate();
  var add = (b.getUTCHours() * 60 + b.getUTCMinutes()) >= PILE_DUE_MIN ? 1 : 0;
  var dd = new Date(Date.UTC(y, m, d + add));
  if (dd.getUTCDay() === 0) dd = new Date(Date.UTC(y, m, d + add + 1));
  return Date.UTC(dd.getUTCFullYear(), dd.getUTCMonth(), dd.getUTCDate(), 16, 0) - 7 * 36e5;
}
function pileDueText(dl, now) {
  var day = function (ms, f) { return Utilities.formatDate(new Date(ms), 'Asia/Bangkok', f); };
  var lab = day(dl, 'yyyy-MM-dd') === day(now, 'yyyy-MM-dd') ? 'วันนี้' : day(dl, 'yyyy-MM-dd') === day(now + 864e5, 'yyyy-MM-dd') ? 'พรุ่งนี้' : 'วันที่ ' + day(dl, 'd/M');
  return lab + ' 16:00 น.';
}
function pileDueHint() {
  var n = Date.now();
  return '⏱ ต้องเขียนแบบ/คำนวณให้เสร็จภายใน <b>' + pileDueText(pileDeadline(n), n) + '</b>';
}
function pileDueHintCheck() {   // ได้ PDF กลับจาก สย. แล้ว ต้องตรวจ (ผ่าน/ส่งแก้) ภายในเส้นตาย 16:00 เหมือนงานเขียนแบบ
  var n = Date.now();
  return '⏱ ต้องตรวจ PDF (กด ตรวจผ่าน หรือ ส่งแก้กลับ สย.) ภายใน <b>' + pileDueText(pileDeadline(n), n) + '</b>';
}
function pileAge(ms) {
  return ms < 36e5 ? Math.max(1, Math.floor(ms / 6e4)) + ' นาที' : ms < 36e5 * 24 ? Math.floor(ms / 36e5) + ' ชม.' : Math.round(ms / 864e5) + ' วัน';
}
// กฎเกินกำหนด (ตรงกับ overdue() ในหน้า pile-calc-request) — ขั้น "รอเขียนแบบ" ใช้เส้นตาย 16:00 · ขั้นอื่นนับเป็นวัน
function pileOverdueRule(st) {
  return {
    drawn:    [PILE_SLA.send, 'เขียนแบบเสร็จแล้ว แต่ยังไม่ส่ง สย.', 'f'],
    sent:     [PILE_SLA.original, 'ยังไม่ได้รับเอกสารตัวจริง', 's'],
    revise:   [PILE_SLA.pdf, 'ส่งแก้กลับแล้ว สย. ยังไม่ส่งคืน', 's'],
    pdf_ok:   [PILE_SLA.original, 'ยังไม่ได้รับเอกสารตัวจริง', 's']
  }[st];
}
function pileIsOverdue(r, now) {
  var since = pileStageStart(r);
  if (!since) return false;
  if (r.status === 'received' || r.status === 'pdf_back') return now >= pileDeadline(since);
  var rule = pileOverdueRule(r.status);
  return !!rule && (now - since) / 864e5 >= rule[0];
}
var PILE_ORDER = ['received', 'drawn', 'sent', 'pdf_back', 'revise', 'pdf_ok'];
var PILE_WAIT = {
  received: '🏭 รอเขียนแบบ/คำนวณ', drawn: '🏭 เขียนเสร็จ รอส่ง PDF ให้ สย.', sent: '📮 ส่ง สย. แล้ว รอเอกสารตัวจริง',
  pdf_back: '🏭 ได้ PDF แล้ว รอตรวจ', revise: '📮 ส่งแก้กลับ รอ สย.', pdf_ok: '📮 ตรวจผ่านแล้ว รอเอกสารตัวจริง'
};
function pileLoadAll() {
  var res = sb('get', 'pile_calc_requests?select=data');
  if (res.getResponseCode() >= 300) { Logger.log('pileLoadAll: ' + res.getContentText()); return null; }
  return JSON.parse(res.getContentText() || '[]').map(function (x) { return x.data || {}; }).filter(function (r) { return r.history && r.history.length; });
}
function pileLoadOpen() {
  var all = pileLoadAll();
  return all == null ? null : all.filter(function (r) { return PILE_ORDER.indexOf(r.status) >= 0; });
}
// เกินกำหนดมากี่วัน (นับวันที่เริ่มเกินเป็น 1) — ใช้ท้ายบรรทัดงานในสรุปเช้า
function pileOverdueDays(r, now) {
  var since = pileStageStart(r);
  if (!since) return 0;
  if (r.status === 'received' || r.status === 'pdf_back') return Math.max(1, Math.ceil((now - pileDeadline(since)) / 864e5));
  var rule = pileOverdueRule(r.status);
  return rule ? Math.max(1, Math.ceil((now - since) / 864e5 - rule[0])) : 0;
}
function pileSendChunks(lines) {
  var cur = [], len = 0;
  lines.forEach(function (l) {
    if (len + l.length > 3500 && cur.length) { sendPile(cur.join('\n')); cur = []; len = 0; }
    cur.push(l); len += l.length + 1;
  });
  if (cur.length) sendPile(cur.join('\n'));
}
// ทุกเช้า 08:00 (ทุกวัน): สรุปสถานะงานที่ยังไม่จบ ส่งเป็นข้อความธรรมดา (ไม่มีตัวหนา/ลิงก์ซ่อน) เพื่อกดคัดลอกจาก Telegram ไปวางใน LINE ให้คนอื่นรับรู้ได้เลย
// ส่งทุกวันแม้ไม่มีงานค้าง (บอกว่า "ไม่มีงานค้าง") · ข้อความเดียวจบ ยกเว้นยาวเกินขีดจำกัดของ Telegram
var TH_WD = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
var TH_MO = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
function pileThaiDate(ms) {
  var p = new Date(ms + 7 * 36e5);
  return 'วัน' + TH_WD[p.getUTCDay()] + 'ที่ ' + p.getUTCDate() + ' ' + TH_MO[p.getUTCMonth()] + ' ' + (p.getUTCFullYear() + 543);
}
function pileCalcDaily(force) {
  if (!pileChat()) return;
  var now = Date.now(), d0 = new Date(now);
  var hour = Number(Utilities.formatDate(d0, 'Asia/Bangkok', 'H'));
  var day = Utilities.formatDate(d0, 'Asia/Bangkok', 'yyyy-MM-dd');
  var props = PropertiesService.getScriptProperties();
  if (force !== true) {
    if (hour < 8 || hour > 11) return;   // ช่วง 08:00–11:59 (กันกรณีทริกเกอร์มาช้า/สคริปต์ล่ม แล้วกลับมาสาย) · ส่งวันละครั้ง
    if (props.getProperty('PILECALC_LAST') === day) return;
  }
  var all = pileLoadAll();
  if (all == null) return;
  if (force !== true) props.setProperty('PILECALC_LAST', day);
  var open = all.filter(function (r) { return PILE_ORDER.indexOf(r.status) >= 0; });
  var b0 = new Date(now + 7 * 36e5), midnight = Date.UTC(b0.getUTCFullYear(), b0.getUTCMonth(), b0.getUTCDate()) - 7 * 36e5;   // 00:00 วันนี้ (เวลาไทย)
  var doneY = all.filter(function (r) { var t = pileStageStart(r); return r.status === 'original' && t >= midnight - 864e5 && t < midnight; }).length;   // จบ (ได้เอกสารตัวจริง) เมื่อวาน
  var head = '📋 สรุปสถานะงานขอรายการคำนวณเสาเข็ม\nประจำ' + pileThaiDate(now);
  var tail = doneY ? '\n✅ เมื่อวานจบแล้ว ' + doneY + ' งาน (ได้เอกสารตัวจริง)' : '';
  if (!open.length) { sendPile(head + '\n\n✅ ไม่มีงานค้าง — ทุกงานได้เอกสารตัวจริงแล้ว' + tail); return; }
  var od = open.filter(function (r) { return pileIsOverdue(r, now); }).length;
  var L = [head, 'ยังไม่จบ ' + open.length + ' งาน' + (od ? ' · ⚠️ เกินกำหนด ' + od + ' งาน' : ' · ✅ ยังไม่เกินกำหนด')];
  // งานที่ครบเส้นตาย 16:00 วันนี้ (รอเขียนแบบ / รอตรวจ PDF)
  var dueToday = function (st) { return open.filter(function (r) { var dl = pileDeadline(pileStageStart(r)); return r.status === st && dl >= midnight && dl < midnight + 864e5; }).length; };
  var dD = dueToday('received'), dC = dueToday('pdf_back');
  if (dD + dC) L.push('⏱ วันนี้ต้องเสร็จภายใน 16:00 น.: ' + (dD + dC) + ' งาน (' + [dD ? 'เขียนแบบ ' + dD : '', dC ? 'ตรวจ PDF ' + dC : ''].filter(Boolean).join(' · ') + ')');
  PILE_ORDER.forEach(function (st) {
    var list = open.filter(function (r) { return r.status === st; });
    if (!list.length) return;
    list.sort(function (a, b) { return pileStageStart(a) - pileStageStart(b); });
    L.push('\n' + PILE_WAIT[st] + ' (' + list.length + ')');
    list.slice(0, 10).forEach(function (r, k) {
      var late = pileIsOverdue(r, now);
      L.push((k + 1) + ') ' + (late ? '⚠️ ' : '') + esc(r.code || 'ยังไม่มีรหัส') + ' ' + esc(r.project || '-') + (r.owner ? ' (' + esc(r.owner) + ')' : '') + (late ? ' — เกิน ' + pileOverdueDays(r, now) + ' วัน' : ''));
    });
    if (list.length > 10) L.push('… และอีก ' + (list.length - 10) + ' งาน');
  });
  if (tail) L.push(tail);
  L.push('\nดูรายละเอียด: ' + PILE_TRACK_URL + '\n(แท็บ คำขอ ในโปรแกรมเขียนแบบ)');
  pileSendChunks(L);
}
// 15:00 เตือนก่อนครบ 16:00 · 16:00 เตือนงานที่เลยกำหนด (ยังไม่เขียนแบบ/คำนวณเสร็จ) — วันละครั้ง/ช่วง, จันทร์–เสาร์
// ผูกกับรอบ 10 นาทีเดิม (ช่วงเวลากว้าง 30 นาที กันรอบที่พลาด)
function pileCalcDeadlineCheck(forceSlot) {
  if (!pileChat()) return;
  var now = Date.now(), d0 = new Date(now);
  var mins = Number(Utilities.formatDate(d0, 'Asia/Bangkok', 'H')) * 60 + Number(Utilities.formatDate(d0, 'Asia/Bangkok', 'm'));
  var dow = Number(Utilities.formatDate(d0, 'Asia/Bangkok', 'u'));
  var day = Utilities.formatDate(d0, 'Asia/Bangkok', 'yyyy-MM-dd');
  var slot = forceSlot || (mins >= 15 * 60 && mins < 15 * 60 + 30 ? 'PM1500' : mins >= PILE_DUE_MIN && mins < PILE_DUE_MIN + 30 ? 'OVER' : null);
  if (!slot || (!forceSlot && dow === 7)) return;
  var props = PropertiesService.getScriptProperties();
  if (!forceSlot && props.getProperty('PILECALC_' + slot) === day) return;
  var open = pileLoadOpen();
  if (open == null) return;
  if (!forceSlot) props.setProperty('PILECALC_' + slot, day);
  var inSlot = function (r) {
    var dl = pileDeadline(pileStageStart(r));
    return slot === 'OVER' ? dl <= now : dl > now && Utilities.formatDate(new Date(dl), 'Asia/Bangkok', 'yyyy-MM-dd') === day;
  };
  var byT = function (a, b) { return pileStageStart(a) - pileStageStart(b); };
  var draw = open.filter(function (r) { return r.status === 'received' && inSlot(r); }).sort(byT);
  var chk = open.filter(function (r) { return r.status === 'pdf_back' && inSlot(r); }).sort(byT);
  if (!draw.length && !chk.length) { if (forceSlot) sendPile('(ทดสอบ ' + slot + ') ไม่มีงานเข้าเงื่อนไข'); return; }
  var total = draw.length + chk.length;
  var L = [slot === 'OVER'
    ? '🚨 <b>เลยกำหนด 16:00 น. — มีงานค้าง ' + total + ' งาน</b>'
    : '⏰ <b>ใกล้ครบ 16:00 น. — มีงานที่ยังไม่เสร็จ ' + total + ' งาน</b>'];
  var section = function (title, list, hint) {
    if (!list.length) return;
    L.push('\n<b>' + title + '</b> (' + list.length + ')');
    list.slice(0, 15).forEach(function (r) {
      var since = pileStageStart(r);
      L.push('• ' + esc(r.code || 'ยังไม่มีรหัส') + ' ' + esc(r.project || '-')
        + (slot === 'OVER' ? ' — เลยกำหนดมา ' + pileAge(now - pileDeadline(since)) : ' — ' + hint + ' ' + Utilities.formatDate(new Date(since), 'Asia/Bangkok', 'H:mm') + ' น.'));
    });
  };
  section('🏭 ยังเขียนแบบ/คำนวณไม่เสร็จ', draw, 'เข้ามาเมื่อ');
  section('🏭 ได้ PDF กลับแล้ว ยังไม่ตรวจ', chk, 'PDF มาเมื่อ');
  L.push(slot === 'OVER' ? '\nช่วยเร่ง: เขียนแบบแล้วกด "บันทึกงาน" ในโปรแกรมเขียนแบบ (แท็บ คำขอ)' : '\nช่วยเร่งให้เสร็จก่อน 16:00 น.');
  L.push('<a href="' + PILE_TRACK_URL + '">👉 เปิดแท็บ คำขอ</a>');
  pileSendChunks(L);
}
// ทดสอบสรุปเช้า: กด Run → ส่งสรุปสถานะเข้ากลุ่มทันที (ไม่สนว่ากี่โมง) — ถ้ารัน pileCalcDaily ตรงๆ นอกเวลา 08:00–11:59 จะไม่ส่งอะไร
function testPileDaily() { pileCalcDaily(true); }
// ทดสอบ: กด Run ฟังก์ชันนี้ → ส่งสรุปงานเกินกำหนดเข้ากลุ่ม Rmc คำนวณเสาเข็ม ทันที (ไม่นับเป็นรอบของวัน)
function testPileCalc() {
  sendPile('✅ ทดสอบ: แจ้งเตือนขอรายการคำนวณเสาเข็ม เข้ากลุ่ม Rmc คำนวณเสาเข็ม ได้แล้ว');
  pileCalcDaily(true);
  pileCalcDeadlineCheck('PM1500');
  pileCalcDeadlineCheck('OVER');
}


// ── ลบไฟล์ PDF ของงานที่จบแล้ว (ประหยัดพื้นที่ Supabase) ─────────────────
// งานที่จบ = สถานะ "ได้เอกสารตัวจริงแล้ว"/"ยกเลิก" · เก็บไฟล์ PDF ไว้ PILE_KEEP_DAYS วันนับจากวันที่จบ แล้วลบ
// ลบเฉพาะไฟล์ PDF — ตัวคำขอ/ผลตรวจ PDF ยังอยู่ (ทำเครื่องหมาย pdfDeleted) · งานที่ยังไม่จบไม่ถูกลบเด็ดขาด
// ทำงานเองวันละครั้งช่วงตี 2 (ผูกกับรอบ 10 นาทีเดิม) · ทดลองดูก่อนลบ: Run testPileCleanup
var PILE_KEEP_DAYS = 15;
var PILE_BUCKET = 'pile-calc-pdf';
function pileStorage(method, path, payload) {
  var opts = { method: method, headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY, 'Content-Type': 'application/json' }, muteHttpExceptions: true };
  if (payload) opts.payload = JSON.stringify(payload);
  return UrlFetchApp.fetch(SUPABASE_URL + '/storage/v1/' + path, opts);
}
function pileCleanupPdf(mode) {   // mode: 'dry' = แค่รายงานว่าจะลบอะไร · 'force' = ลบเลยไม่รอเวลา · ไม่ใส่ = รอบอัตโนมัติ
  var now = Date.now(), d0 = new Date(now);
  var day = Utilities.formatDate(d0, 'Asia/Bangkok', 'yyyy-MM-dd');
  var props = PropertiesService.getScriptProperties();
  if (!mode) {
    if (Number(Utilities.formatDate(d0, 'Asia/Bangkok', 'H')) !== 2) return;
    if (props.getProperty('PILECLEAN_LAST') === day) return;
  }
  var res = sb('get', 'pile_calc_requests?select=data');
  if (res.getResponseCode() >= 300) { Logger.log('pileCleanupPdf: ' + res.getContentText()); return; }
  var limit = now - PILE_KEEP_DAYS * 864e5;
  var old = JSON.parse(res.getContentText() || '[]').map(function (x) { return x.data || {}; }).filter(function (r) {
    return (r.status === 'original' || r.status === 'cancel') && !r.pdfDeleted && r.history && r.history.length
      && r.history[r.history.length - 1].t <= limit;
  });
  if (!mode) props.setProperty('PILECLEAN_LAST', day);
  if (!old.length) { if (mode) sendPile('🧹 (ทดสอบ) ไม่มีงานที่จบเกิน ' + PILE_KEEP_DAYS + ' วัน — ไม่มี PDF ที่ต้องลบ'); return; }
  var lr = pileStorage('post', 'object/list/' + PILE_BUCKET, { prefix: '', limit: 1000, offset: 0 });
  if (lr.getResponseCode() >= 300) { Logger.log('pileCleanupPdf list: ' + lr.getContentText()); return; }
  var size = {};
  (JSON.parse(lr.getContentText() || '[]') || []).forEach(function (f) { size[f.name] = (f.metadata && f.metadata.size) || 0; });
  var targets = old.filter(function (r) { return size[r.id + '.pdf'] != null; });
  var names = targets.map(function (r) { return r.id + '.pdf'; });
  var mb = names.reduce(function (a, n) { return a + size[n]; }, 0) / 1048576;
  if (mode === 'dry') {
    sendPile('🧹 (ทดสอบ ยังไม่ได้ลบ) จะลบ PDF ของงานที่จบเกิน ' + PILE_KEEP_DAYS + ' วัน: ' + names.length + ' ไฟล์ (' + mb.toFixed(1) + ' MB) จากงาน ' + old.length + ' งาน\n'
      + old.slice(0, 15).map(function (r) { return '• ' + esc(r.code || 'ยังไม่มีรหัส') + ' ' + esc(r.project || '-'); }).join('\n'));
    return;
  }
  if (names.length) {
    var dr = pileStorage('delete', 'object/' + PILE_BUCKET, { prefixes: names });
    if (dr.getResponseCode() >= 300) { Logger.log('pileCleanupPdf delete: ' + dr.getContentText()); sendPile('⚠️ ลบ PDF ที่เก่าเกิน ' + PILE_KEEP_DAYS + ' วันไม่สำเร็จ (' + dr.getResponseCode() + ')'); return; }
  }
  // ทำเครื่องหมายว่าลบไฟล์แล้ว (รวมงานที่ไม่มีไฟล์ในที่เก็บ) จะได้ไม่ตรวจซ้ำ
  old.forEach(function (r) {
    r.pdfDeleted = true; r.pdfDeletedAt = now;
    sb('patch', 'pile_calc_requests?id=eq.' + encodeURIComponent(r.id), { data: r, updated_at: new Date().toISOString(), updated_by: 'ระบบลบไฟล์เก่า' });
  });
  if (names.length) sendPile('🧹 ลบไฟล์ PDF ของงานที่จบเกิน ' + PILE_KEEP_DAYS + ' วันแล้ว ' + names.length + ' ไฟล์ (' + mb.toFixed(1) + ' MB) · ตัวคำขอและผลตรวจยังอยู่ในระบบ');
}
// ทดลอง: ดูว่า "จะลบอะไร" โดยยังไม่ลบจริง (ส่งสรุปเข้ากลุ่ม)
function testPileCleanup() { pileCleanupPdf('dry'); }

// ── ส่งข้อความเข้ากลุ่ม → ระบบสร้างคำขอให้เอง ─────────────────────
// คนในกลุ่มวางข้อความคำขอ (รูปแบบเดียวกับที่วางในหน้า "รับคำขอใหม่") → บอทอ่าน แยกข้อมูล บันทึกเข้าฐานข้อมูล แล้วตอบกลับสรุปให้ตรวจ
// ต้องตั้งบอทเป็น "ผู้ดูแลกลุ่ม" (ไม่งั้นบอทไม่เห็นข้อความทั่วไป) · ตรวจข้อความใหม่ทุก 1 นาที (setupPileCalc)
// ตัวแยกข้อความ = โค้ดเดียวกับปุ่ม "แยกข้อมูล" ในหน้า pile-calc-request.html
var PileParse = (function () {
  const uid = () => Math.random().toString(36).slice(2, 9);
  const ORG_RE = /^(บริษัท|บจก|บมจ|หจก|ห้างหุ้นส่วน|โรงพยาบาล|รพ\.|โรงเรียน|มหาวิทยาลัย|วัด|อบต|อบจ|เทศบาล|องค์การ|กรม|สำนักงาน|การไฟฟ้า|การประปา|มูลนิธิ|สหกรณ์|กองทัพ|ศาล|ธนาคาร|นิติบุคคล|สมาคม|ร้าน|หมู่บ้าน)/;
  const cleanProject = s => (s || '').replace(/^\s*(?:ชื่อ)?(?:โ?ครงการ|ชื่องาน)\s*[:：.\-]?\s*/, '');
  const normOwner = s0 => {
    const s = (s0 || '').normalize('NFC').replace(/ํา/g, 'ำ').replace(/\s+/g, ' ').trim(); let m;
    if ((m = s.match(/^(?:บมจ\.?|บริษัทมหาชน|บริษัท\s*มหาชน)\s*(.+?)\s*(?:จำกัด)?\s*(?:\(?\s*มหาชน\s*\)?)?$/))) return `บริษัท ${m[1]} จำกัด (มหาชน)`;
    if ((m = s.match(/^(?:บจก\.?|บ\.|บริษัท)\s*(.+?)\s*(?:\(?\s*มหาชน\s*\)?)$/))) return `บริษัท ${m[1].replace(/\s*จำกัด$/, '')} จำกัด (มหาชน)`;
    if ((m = s.match(/^(?:บจก\.?|บ\.|บริษัท)\s*(.+?)\s*(?:จำกัด|จก\.?)?$/))) return `บริษัท ${m[1]} จำกัด`;
    if ((m = s.match(/^รพ\.?\s*(.+)$/))) return `โรงพยาบาล${m[1]}`;
    if ((m = s.match(/^(?:หจก\.?|ห้างหุ้นส่วนจำกัด)\s*(.+)$/))) return `ห้างหุ้นส่วนจำกัด ${m[1]}`;
    if ((m = s.match(/^(?:นางสาว|น\.ส\.|นาย|นาง|คุณ)\s*(.+)$/))) return 'คุณ' + m[1].trim();
    if (s && !ORG_RE.test(s) && !/^(ดร\.|ด\.ต|จ\.ส\.|ส\.อ|ร\.ต|ร\.ท|ร\.อ|พ\.ต|พ\.ท|พ\.อ|พล|ว่าที่|พระ|หม่อม|ม\.ร\.ว|Mr|Ms|Mrs)/i.test(s)) return 'คุณ' + s;
    return s;
  };
  const emptyItem = () => ({ id: uid(), section: 'I', std: 'tis', joint: 'single', hammer: '', drop: '', dowel: '', size: '', length: '', qa: '', qty: '', micro: false, segLen: '', segCount: '' });
  const emptyDraft = () => ({ project: '', owner: '', location: '', requester: '', hammer: '', drop: '', items: [emptyItem()] });
  function parseItem(line) {
    const sz = line.match(/(?:^|[^a-z])(?:I|ไอ|S|สี่เหลี่ยม|เสา)\s*-?\s*(0?\.\d{2}|\d{2})(?!\d)/i);
    if (!sz) return null;
    const it = emptyItem();
    if (/สี่เหลี่ยม|(?:^|[^a-z])S\s*-?\s*\d/i.test(line)) it.section = 'S';
    const v = parseFloat(sz[1]); it.size = String(v < 1 ? v : v / 100);
    const lens = [...line.replace(/\d*\s*DB\s*\d+\s*[x×*]\s*\d+(?:\.\d+)?/gi, ' ').matchAll(/[x×*]\s*(\d+(?:\.\d+)?)\s*(?:เมตร|ม|m)?(?!\s*ท่อน)/gi)].map(m => m[1]).filter(x => parseFloat(x) >= 1);   // ตัดเหล็กเสริม (4DB12x2.50) และ "x9ท่อน" ออก ไม่ให้ถูกนับเป็นความยาวเสา
    const len = line.match(/ยาว\s*(\d+(?:\.\d+)?)/);
    const seg = line.match(/(\d+(?:\.\d+)?)\s*(?:ม\.?|m\.?)\s*[x×*]?\s*(\d+)\s*ท่อน/i);
    if (len) it.length = len[1]; else if (lens.length) it.length = lens[lens.length - 1];
    const segShort = seg && parseFloat(seg[1]) <= 4;   // ท่อนสั้น ≤ 4 ม. = ไมโครไพล์ · "22ม. 2ท่อนต่อ" = เสาต่อเชื่อมปกติ ไม่ใช่ไมโครไพล์
    if (/ไมโคร|micro/i.test(line) || segShort) {
      it.micro = true;
      const ml = line.match(/(?:ไมโคร\S*|micro\S*)\s*(\d+(?:\.\d+)?)\s*(?:ม|m)/i);
      if (seg) { it.segLen = seg[1]; it.segCount = seg[2]; } else if (ml) it.segLen = ml[1];
      const c = line.match(/(\d+)\s*ท่อน/); if (c) it.segCount = c[1];
      if (!it.length && it.segLen && it.segCount) it.length = String(parseFloat(it.segLen) * parseInt(it.segCount));
      if (!it.segCount && it.segLen && it.length) it.segCount = String(Math.round(parseFloat(it.length) / parseFloat(it.segLen)));
    }
    if (!it.micro) { if (/ต\s*\/\s*ช|ตช|ต่อเชื่อม|ต่อ\s*เชื่อม|ท่อน\s*ต่อ|\d\s*ท่อน/.test(line)) it.joint = 'joined'; else it.joint = 'single'; } else it.joint = 'micro';
    if (!it.micro) { // ระยะแต่ละท่อน "10+11" / "5+5+4" (ไม่นับเหล็กเสริม DBxx) ผลรวมต้องเท่าความยาวเสา → เก็บเป็น segLen
      const sp = line.replace(/\d*\s*-?\s*DB\s*\d+\S*/gi, ' ').match(/(\d+(?:\.\d+)?)\s*\+\s*(\d+(?:\.\d+)?)(?:\s*\+\s*(\d+(?:\.\d+)?))?/);
      if (sp) { const parts = sp.slice(1).filter(Boolean).map(parseFloat), sum = parts.reduce((a, b) => a + b, 0);
        if (parts.every(v => v > 0) && (!it.length || Math.abs(sum - parseFloat(it.length)) < 0.011)) { it.segLen = parts.join('+'); it.segCount = String(parts.length); it.joint = 'joined'; if (!it.length) it.length = String(sum); } }
    }
    if (/โรงงาน|ธรรมดา/.test(line)) it.std = 'factory'; else if (/มอก|TIS/i.test(line)) it.std = 'tis';
    const qa = line.match(/Qa\.?\s*[=:]?\s*(\d+(?:\.\d+)?)/i) || line.match(/(\d+(?:\.\d+)?)\s*ตัน/); if (qa) it.qa = qa[1];
    const q = line.match(/(\d+)\s*ต้น/); if (q) it.qty = q[1];
    const dw = line.match(/(\d+)\s*-?\s*(DB|RB)\s*(\d+)\s*(?:mm\.?)?\s*(?:[x×*]\s*(\d+(?:\.\d+)?))?/i); if (dw && !/^(สล|สลัก|เหล็กเดือย|เสริมเหล็ก|เสริม|dowel)/i.test(line)) it.dowel = `${dw[1]}${dw[2].toUpperCase()}${dw[3]}${dw[4] ? '×' + parseFloat(dw[4]).toFixed(2) + ' ม.' : ''}`;
    return it;
  }
  
  function parseLine(txt) {
    const d = emptyDraft(); d.items = [];
    const street = /^(ถนน|ถ\.|แขวง|เขต|ตำบล|ต\.|อำเภอ|อ\.|จังหวัด|จ\.|ซอย|ซ\.)/;
    let last = null; const pend = {};
    const addLoc = s => { s = s.trim(); if (s) d.location = d.location ? d.location + ' ' + s : s; };
    const setOwner = s => {
      s = s.replace(/^[\s.:：\-–,]+/, '').trim();
      const m = s.match(/\s*(?:^|\s)(ต\.|ตำบล|อ\.|อำเภอ|จ\.|จังหวัด|แขวง|เขต|ถ\.|ถนน|ซ\.|ซอย|เลขที่|\d+\/\d+)/);
      if (m && m.index > 0) { addLoc(s.slice(m.index)); s = s.slice(0, m.index); }
      d.owner = normOwner(s);
    };
    txt.split(/\n/).map(l => l.trim()).filter(Boolean).forEach(l0 => {
      let l = l0;
      const ow = l.match(/(เจ้าของ(?:โครงการ)?|ลูกค้า)\s*[:：]?\s*(.+)$/);
      if (ow) { setOwner(ow[2]); l = l.slice(0, ow.index).trim(); if (l) step(l); last = 'loc'; return; }
      step(l);
    });
    function step(l) { let m; l = pileLeadStrip(l);
      const setLast = (k, v) => { if (d.items.length) d.items[d.items.length - 1][k] = v; else pend[k] = v; };
      if (/^(สล|สลัก|เหล็กเดือย|เสริมเหล็ก|เสริม|dowel)/i.test(l) && (m = l.match(/(\d+)\s*-?\s*(DB|RB)\s*(\d+)\s*(?:mm\.?)?\s*(?:[x×*]\s*(\d+(?:\.\d+)?))?/i))) { setLast('dowel', `${m[1]}${m[2].toUpperCase()}${m[3]}${m[4] ? '×' + parseFloat(m[4]).toFixed(2) + ' ม.' : ''}`); return; }
      if ((m = l.match(/ต[ุ้]{0,2}ม\D*?(\d+(?:\.\d+)?)/))   /* รับ ตุ้ม ทั้งสองลำดับ (สระ/วรรณยุกต์สลับกันได้) */) { setLast('hammer', m[1]); return; }
      if (/^(ยก|ระยะยก)/.test(l) && (m = l.match(/(\d+(?:\.\d+)?)/))) { setLast('drop', pileDropCm(m[1], l)); return; }
      if (/^Qa/i.test(l) && (m = l.match(/Qa\.?\s*[=:]?\s*(\d+(?:\.\d+)?)/i))) { setLast('qa', m[1]); return; }
      if (/^(ชื่อ)?(โ?ครงการ|ชื่องาน)/.test(l)) {
      let p = cleanProject(l); const sp = p.match(/\s(?:ต\.|ตำบล|อ\.|อำเภอ|จ\.|จังหวัด|แขวง|เขต|ถ\.|ถนน|ซ\.|ซอย)/);   // ชื่อโครงการกับที่อยู่อยู่บรรทัดเดียวกัน → แยกที่อยู่ไปช่องสถานที่
      if (sp && sp.index > 3) { addLoc(p.slice(sp.index).trim()); p = p.slice(0, sp.index).trim(); last = 'loc'; } else last = 'project';
      d.project = p; return;
    }
      if (/^(สถานที่|ที่ตั้ง|หน้างาน|ที่อยู่)/.test(l)) { d.location = l.replace(/^(สถานที่|ที่ตั้ง|หน้างาน|ที่อยู่)\s*[:：]?\s*/, ''); last = 'loc'; return; }
      if (/^(ผู้ขอ|เซลล์|sale|ผู้ส่ง)/i.test(l)) { d.requester = l.replace(/^(ผู้ขอ|เซลล์|sale|ผู้ส่ง)\s*[:：]?\s*/i, ''); return; }
      const it = parseItem(l); if (it) {
      if (!d.project) { const szm = l.match(/(?:^|[^a-z])(?:I|ไอ|S|สี่เหลี่ยม|เสา)\s*-?\s*(?:0?\.\d{2}|\d{2})(?!\d)/i); const pre = szm ? l.slice(0, szm.index).replace(/^\s*(?:ขอ|รบกวน)?\s*รายการ\s*คำนวณ\s*(?:เสาเข็ม)?\s*[-–:：]*\s*/, '').replace(/[\s\-–:：]+$/, '').trim() : ''; if (pre && pre.length >= 3 && /[ก-๙A-Za-z]/.test(pre)) { d.project = pre; } }
      d.items.push(it); last = 'item'; return;
    }
      if (!d.owner && d.project && /^(บริษัท|บจก|บมจ|หจก|ห้างหุ้นส่วน|คุณ|นาย|นาง|โรงพยาบาล|รพ\.|โรงเรียน|มหาวิทยาลัย|วัด|อบต|อบจ|เทศบาล|องค์การ|กรม|สำนักงาน|การไฟฟ้า|การประปา|มูลนิธิ|สหกรณ์)/.test(l)) { setOwner(l); last = 'loc'; return; }
      if (/^(ขอ|รบกวน)/.test(l)) return;
    if (/^(เสาเข็ม\s*)?(มอก|มาตรฐาน)\S*\s*(\(?pdf\)?)?\s*$/i.test(l)) return;
      if (street.test(l) && (d.location || last === 'loc')) { addLoc(l); last = 'loc'; }
      else if (last === 'project' && !street.test(l)) d.project += ' ' + l;
      else if (!d.project) { d.project = l; last = 'project'; }
      else if (!d.location) { d.location = l; last = 'loc'; }
      else if (last === 'loc') d.location += ' ' + l;
    }
    if (!d.items.length) d.items.push(emptyItem());
    d.items.forEach(i => Object.keys(pend).forEach(k => { if (!i[k]) i[k] = pend[k]; }));
    return d;
  }
  
  return { parseLine: parseLine, cleanProject: cleanProject, uid: uid };
})();

// ตัดคำนำหน้า "ขอรายการคำนวณ(เสาเข็ม)" ที่อยู่ก่อนคำว่า โครงการ ในบรรทัดเดียวกัน (ให้ "ขอรายการคำนวณเสาเข็ม โครงการ XXX" นับเป็นบรรทัดชื่อโครงการ)
// จัดข้อความที่คนพิมพ์หลายสำนวนให้เป็นมาตรฐานก่อนอ่าน: เลขไทย → 0-9 • ทศนิยมจุลภาค (17,00 → 17.00) • "ไอ22 ยาว 17" → "I22x17"
// • ตุ้ม/ยก/Qa ที่เขียนต่อท้ายบรรทัดเสา หรือหลายค่าในบรรทัดเดียว → แยกเป็นบรรทัดละค่า (ตัวอ่านรอรับทีละบรรทัด)
function pileNorm(text) {
  var t = String(text || '')
    .replace(/[๐-๙]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0x0e50 + 48); })
    .replace(/(\d),(\d{1,2})(?!\d)/g, '$1.$2')
    .replace(/([IiSsไอ])\s*-?\s*(0?\.\d{2}|\d{2})\s*ยาว\s*(?=\d)/g, '$1$2x');
  return t.split('\n').map(function (line) {
    return line.replace(/\s+(?=(?:น้ำหนัก\s*)?ต[ุ้]{0,2}ม\s*[:=]?\s*\d|(?:ระยะ\s*)?ยก\s*[:=]?\s*\d|Qa\s*[:=.]?\s*\d)/gi, '\n');
  }).join('\n');
}
function pileDropCm(v, l) {   // "ยก 0.25 ม." = 25 ซม. (ค่าน้อยกว่า 3 ที่ไม่ได้ระบุ ซม./cm ถือเป็นเมตร)
  var n = parseFloat(v);
  return (n > 0 && n < 3 && !/ซม|cm/i.test(l)) ? String(Math.round(n * 100)) : String(v);
}
function pileLeadStrip(l) {
  return String(l).replace(/^\s*(?:ขอ|รบกวน(?:ขอ)?)?\s*รายการ\s*คำนวณ\s*(?:เสาเข็ม)?\s*[-–:：]*\s*(?=(?:ชื่อ)?(?:โ?ครงการ|ชื่องาน))/, '');
}
function pileAutoSplit(L, n) {   // แบ่งความยาวเสาต่อเชื่อมเท่ากันเป็นเมตรเต็ม เศษไปท่อนท้าย (เหมือนโปรแกรมเขียนแบบ: 17 → 8+9, 21 → 10+11)
  var base = Math.floor(L / n + 1e-9), a = [], i, extra;
  for (i = 0; i < n; i++) a.push(base);
  extra = Math.round((L - base * n) * 100) / 100;
  for (i = n - 1; i >= 0 && extra >= 1 - 1e-9; i--) { a[i] += 1; extra = Math.round((extra - 1) * 100) / 100; }
  a[n - 1] = Math.round((a[n - 1] + extra) * 100) / 100;
  return a;
}
function pileShape(i) {   // รูปร่างเสาบรรทัดเดียว: ขนาด ยาว ท่อน (ระยะท่อน) มาตรฐาน จำนวนต้น
  var n = parseFloat(String(i.size).replace(/,/g, '')), cm = isNaN(n) ? '?' : Math.round(n < 1 ? n * 100 : n);
  var len = parseFloat(String(i.length).replace(/,/g, ''));
  var segN = parseInt(i.segCount, 10), segL = String(i.segLen || '');
  var s = (i.section || 'I') + '-' + cm + ' ยาว ' + (isNaN(len) ? '?' : len) + ' ม.';
  if (i.micro || i.joint === 'micro') s += ' ไมโครไพล์' + (segN > 1 ? ' ' + segN + ' ท่อน' : '');
  else if (i.joint === 'joined') { var nPc = segN > 1 ? Math.min(3, segN) : 2; s += ' ' + nPc + ' ท่อนต่อเชื่อม' + (segL.indexOf('+') >= 0 ? ' (' + segL + ')' : (len > 0 ? ' (' + pileAutoSplit(len, nPc).join('+') + ')' : '')); }
  if (i.std === 'factory') s += ' โรงงาน';
  if (i.qty) s += ' × ' + i.qty + ' ต้น';
  return s;
}
function pileBlowParts(i) {   // ค่าตอก เรียงเหมือนที่ผู้ขอพิมพ์: ตุ้ม / ยก / Qa
  return [i.hammer ? 'ตุ้ม ' + i.hammer + ' ตัน' : '', i.drop ? 'ยก ' + i.drop + ' ซม.' : '', i.qa ? 'Qa ' + i.qa + ' ตัน' : ''].filter(function (x) { return x; });
}
function pileSpec(i) {   // รูปร่าง + เหล็กเสริม + ค่าตอก ในบรรทัดเดียว (ใช้ในข้อความสั้นๆ)
  var s = pileShape(i), blow = pileBlowParts(i);
  if (String(i.dowel || '').trim()) s += ' เหล็กเสริม ' + String(i.dowel).trim();
  return s + (blow.length ? ' • ' + blow.join(' ') : ' • ไม่มีค่าใบ blow');
}
// บล็อกข้อมูลคำขอในข้อความเทเลแกรม เรียงเหมือนที่ผู้ขอพิมพ์: โครงการ / เจ้าของ / สถานที่ / ผู้ขอ แล้วเสาแต่ละต้นแยกบล็อก (รูปร่าง / เหล็กเสริม / ตุ้ม ยก Qa)
function pileBlock(o) {
  var r = [];
  if (o.code !== undefined) r.push('• <b>' + esc(o.code || 'ยังไม่มีรหัส') + '</b>');
  r.push('โครงการ: ' + esc(o.project || '-'));
  if (o.owner) r.push('เจ้าของ: ' + esc(o.owner));
  if (o.location) r.push('สถานที่: ' + esc(o.location));
  if (o.requester) r.push('ผู้ขอ: ' + esc(o.requester));
  var items = o.items || [];
  if (items.length) {
    items.forEach(function (i, k) {
      var blow = pileBlowParts(i);
      r.push('');
      r.push((items.length > 1 ? 'เสา ' + (k + 1) + ': ' : 'เสา: ') + esc(pileShape(i)));
      if (String(i.dowel || '').trim()) r.push('     เหล็กเสริม ' + esc(String(i.dowel).trim()));
      r.push('     ' + (blow.length ? esc(blow.join(' • ')) : 'ไม่มีค่าใบ blow'));
    });
  } else if (o.spec) { r.push(''); r.push('เสา: ' + esc(o.spec)); }
  return r.join('\n');
}
function pileKey(project, items) {
  return String(project || '').replace(/\s+/g, '').toLowerCase() + '|' + items.map(function (i) { return [i.section, Number(i.size), Number(i.length)].join('/'); }).join(',');
}
// ส่งซ้ำ: เทียบข้อความใหม่กับงานเดิม (จับคู่เสาด้วย ชนิด/ขนาด/ความยาว) — เปลี่ยนเฉพาะค่าที่ข้อความใหม่ระบุจริง ค่าที่ไม่ได้ระบุไม่ถูกลบ
var PILE_FLD = [['std', 'มาตรฐาน'], ['joint', 'รอยต่อ'], ['segLen', 'ระยะท่อน'], ['dowel', 'เสริมเหล็ก'], ['hammer', 'ตุ้ม'], ['drop', 'ยก'], ['qa', 'Qa'], ['qty', 'จำนวน']];
function pileFldText(k, v) {
  if (v == null || String(v).trim() === '') return '-';
  if (k === 'std') return v === 'factory' ? 'โรงงาน' : 'มอก.';
  if (k === 'joint') return { single: 'ท่อนเดี่ยว', joined: 'ต่อเชื่อม', micro: 'ไมโครไพล์' }[v] || String(v);
  return String(v);
}
function pileMerge(oldR, d, items) {
  var out = JSON.parse(JSON.stringify(oldR)), ch = [];
  var same = function (a, b) { return String(a == null ? '' : a).trim() === String(b == null ? '' : b).trim(); };
  [['owner', 'เจ้าของ'], ['location', 'สถานที่']].forEach(function (f) {
    var nv = String(d[f[0]] || '').trim();
    if (nv && !same(out[f[0]], nv)) { ch.push(f[1] + ': ' + (out[f[0]] || '-') + ' → ' + nv); out[f[0]] = nv; }
  });
  items.forEach(function (ni) {
    var oi = (out.items || []).filter(function (x) { return x.section === ni.section && Number(x.size) === Number(ni.size) && Number(x.length) === Number(ni.length); })[0];
    if (!oi) return;
    var lab = (ni.section || 'I') + '-' + Number(ni.size).toFixed(2) + '×' + Number(ni.length).toFixed(2) + ' ม.';
    PILE_FLD.forEach(function (f) {
      var nv = ni[f[0]];
      if (nv == null || String(nv).trim() === '') return;
      if (!same(oi[f[0]], nv)) { ch.push(lab + ' ' + f[1] + ': ' + pileFldText(f[0], oi[f[0]]) + ' → ' + pileFldText(f[0], nv)); oi[f[0]] = nv; }
    });
  });
  return { data: out, changes: ch };
}
function pileTelegramPoll() {
  if (!TELEGRAM_TOKEN || !pileChat()) return;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    var props = PropertiesService.getScriptProperties();
    var offset = Number(props.getProperty('PILETG_OFFSET') || 0);
    var url = 'https://api.telegram.org/bot' + TELEGRAM_TOKEN + '/getUpdates?timeout=0&limit=100&allowed_updates=' + encodeURIComponent('["message"]') + (offset ? '&offset=' + offset : '');
    var j = JSON.parse(UrlFetchApp.fetch(url, { muteHttpExceptions: true }).getContentText() || '{}');
    if (!j.ok) { Logger.log('pileTelegramPoll: ' + (j.description || 'getUpdates ล้มเหลว')); return; }
    if (j.result && j.result.length) Logger.log('pileTelegramPoll: รับ ' + j.result.length + ' ข้อความ');
    var ups = j.result || [];
    if (!ups.length) return;
    props.setProperty('PILETG_OFFSET', String(ups[ups.length - 1].update_id + 1));  // ยืนยันก่อนประมวลผล → ไม่ทำซ้ำ
    ups.forEach(function (u) {
      try { handlePileMessage(u.message); } catch (err) {
        Logger.log('handlePileMessage: ' + err.message + ' @ ' + (err.stack || ''));
        var mm = u.message;
        if (mm && mm.chat && String(mm.chat.id) === String(pileChat())) sendPile('⚠️ <b>ระบบรับคำขอขัดข้อง ยังไม่ได้บันทึก</b>\nสาเหตุ: ' + esc(err.message) + '\nลองส่งข้อความใหม่อีกครั้ง ถ้ายังไม่ได้ให้แจ้งผู้ดูแลระบบ', mm.message_id);
      }
    });
  } finally { lock.releaseLock(); }
}
function handlePileMessage(m) {
  if (m && m.migrate_from_chat_id && foremanChat() && String(m.migrate_from_chat_id) === String(foremanChat())) {   // กลุ่มรายงานโฟร์แมนถูกอัปเกรดเป็นซูเปอร์กรุ๊ป → ใช้ไอดีใหม่
    PropertiesService.getScriptProperties().setProperty('FOREMAN_CHAT_ID', String(m.chat.id));
  }
  if (m && m.migrate_from_chat_id && String(m.migrate_from_chat_id) === String(pileChat())) {   // กลุ่มถูกอัปเกรดเป็นซูเปอร์กรุ๊ป → ใช้ไอดีใหม่
    PropertiesService.getScriptProperties().setProperty('PILE_CHAT_ID', String(m.chat.id)); return;
  }
  if (m && m.chat && !(m.from && m.from.is_bot)) {   // รายงานโฟร์แมน (กลุ่มคำนวณเสาเข็ม หรือกลุ่มที่ตั้งด้วย /foremanchat)
    var t0 = String(m.text || m.caption || '').trim();
    if (/^\/foremanchat(@\w+)?\b/i.test(t0)) { foremanRegisterChat(m); return; }
    if (t0 && m.reply_to_message && isForemanChat(m.chat.id) && /^แก้\s/.test(t0)) { handleForemanEdit(m, t0); return; }
    if (t0 && isForemanChat(m.chat.id) && isBlowMsg(t0)) { handleBlowCount(m, t0); return; }   // นับ Blow count 30 ฟุต → ตอบระดับดิน
    if (t0 && isForemanChat(m.chat.id) && /แจ้ง\s*เสา\s*เฟล|เสาเฟล/.test(t0.split('\n')[0])) {
      handleForemanText(m, t0, m.from ? ((m.from.first_name || '') + ' ' + (m.from.last_name || '')).trim() || m.from.username || '' : '');
      return;
    }
  }
  if (!m || !m.chat || String(m.chat.id) !== String(pileChat())) return;   // รับเฉพาะกลุ่มคำนวณเสาเข็ม
  if (m.from && m.from.is_bot) return;
  var text = pileNorm(String(m.text || m.caption || '').trim());
  if (!text || text.charAt(0) === '/') return;
  var sender = m.from ? ((m.from.first_name || '') + ' ' + (m.from.last_name || '')).trim() || m.from.username || '' : '';
  // หลายโครงการในข้อความเดียว (มีบรรทัดขึ้นต้น "โครงการ ..." ตั้งแต่ 2 บรรทัด) → แยกเป็นงานละโครงการ ข้อความก่อนโครงการแรก (เช่น ทักทาย) ไม่นับ
  var ls = text.split(/\n/), starts = [];
  ls.forEach(function (l, i) { if (/^\s*(ชื่อ)?(โ?ครงการ|ชื่องาน)/.test(pileLeadStrip(l))) starts.push(i); });
  if (starts.length >= 2) {
    starts.forEach(function (st, k) { handlePileText(m, ls.slice(st, k + 1 < starts.length ? starts[k + 1] : ls.length).join('\n'), sender); });
    return;
  }
  handlePileText(m, text, sender);
}
function handlePileText(m, text, sender) {
  var d = PileParse.parseLine(text);
  var items = d.items.filter(function (i) { return i.size || i.length; });
  var project = PileParse.cleanProject(d.project).trim();
  var lines = text.split(/\n/).filter(function (x) { return x.trim(); }).length;
  var looksLikeRequest = /(โ?ครงการ|ชื่องาน)\s*[:：]?/.test(text) && lines >= 2;
  // ข้อความคุยทั่วไป (เช่น "รับทราบ") ไม่นับ — ต้องมีเสาที่ระบุทั้งขนาดและความยาว และมีอย่างน้อย 2 บรรทัด
  var complete = items.length > 0 && items.every(function (i) { return i.size && i.length; }) && lines >= 2;
  if (!complete) {
    if (looksLikeRequest || (items.length && lines >= 2)) sendPile('⚠️ <b>อ่านคำขอไม่ครบ ยังไม่ได้บันทึก</b>\n' + (project ? '' : '• ไม่พบชื่อโครงการ (ขึ้นต้นบรรทัดด้วย "โครงการ ...")\n') + (items.length ? '' : '• ไม่พบขนาด/ความยาวเสา เช่น I0.22×18.00 เมตร\n') + (items.length && !items.every(function (i) { return i.size && i.length; }) ? '• มีเสาที่ขนาดหรือความยาวไม่ครบ\n' : '') + 'ช่วยส่งใหม่ให้ครบ หรือกรอกเองในหน้าติดตาม', m.message_id);
    return;
  }
  if (!project) { sendPile('⚠️ <b>ไม่พบชื่อโครงการ ยังไม่ได้บันทึก</b>\nขึ้นต้นบรรทัดด้วย "โครงการ ..." แล้วส่งใหม่', m.message_id); return; }
  // กันส่งซ้ำ: ชื่อโครงการ + เสาชุดเดียวกัน ที่ยังไม่จบ/ไม่ยกเลิก
  var res = sb('get', 'pile_calc_requests?select=data');
  if (res.getResponseCode() >= 300) { Logger.log('pile intake get: ' + res.getContentText()); sendPile('⚠️ บันทึกไม่ได้ (เชื่อมฐานข้อมูลไม่สำเร็จ) ลองส่งใหม่อีกครั้ง', m.message_id); return; }
  var key = pileKey(project, items), dup = null;
  JSON.parse(res.getContentText() || '[]').forEach(function (row) {
    var r = row.data || {};
    if (!dup && r.status !== 'cancel' && r.status !== 'original' && pileKey(PileParse.cleanProject(r.project), (r.items || []).filter(function (i) { return i.size || i.length; })) === key) dup = r;
  });
  if (dup) {
    var mg = pileMerge(dup, d, items);
    var head = '• <b>' + esc(dup.code || 'ยังไม่มีรหัส') + '</b> ' + esc(dup.project || '');
    var chTxt = mg.changes.map(function (c) { return '   • ' + esc(c); }).join('\n');
    if (!mg.changes.length) { sendPile('ℹ️ <b>มีคำขอนี้อยู่ในระบบแล้ว</b> (ไม่สร้างซ้ำ)\n' + head + '\nสถานะ: ' + esc(PILE_STL[dup.status] || dup.status), m.message_id); return; }
    if (dup.status === 'received') {   // ยังไม่มีใครเริ่มทำ → แก้งานเดิมให้ (บันทึกลงรายการแก้ไข ไม่ขยับเส้นตาย 16:00)
      mg.data.edits = (mg.data.edits || []).concat([{ t: Date.now(), by: sender, note: 'แก้จากข้อความ Telegram: ' + mg.changes.join(' · ') }]);
      var up = sb('patch', 'pile_calc_requests?id=eq.' + encodeURIComponent(dup.id), { data: mg.data, updated_at: new Date().toISOString(), updated_by: sender || 'Telegram' });
      if (up.getResponseCode() >= 300) { Logger.log('pile intake patch: ' + up.getContentText()); sendPile('⚠️ แก้คำขอเดิมไม่ได้ (' + up.getResponseCode() + ') ลองส่งใหม่อีกครั้ง', m.message_id); return; }
      sendPile('✏️ <b>แก้คำขอเดิมให้แล้ว</b> (งานยังไม่เริ่มทำ)\n' + head + '\n' + chTxt + '\n<a href="' + PILE_TRACK_URL + '">👉 เปิดแท็บ คำขอ</a>', m.message_id);
      return;
    }
    sendPile('⚠️ <b>มีคำขอนี้อยู่แล้ว แต่ข้อมูลต่างจากในระบบ — ไม่ได้แก้ทับ</b>\n' + head + '\nสถานะ: ' + esc(PILE_STL[dup.status] || dup.status) + ' (งานเริ่มแล้ว)\nข้อความใหม่ต่างจากในระบบ:\n' + chTxt + '\nถ้าต้องแก้ ให้ฝ่ายผลิตแก้ในหน้าติดตาม (ปุ่ม "แก้ไข" ในรายละเอียดงาน)', m.message_id);
    return;
  }
  var nr = {
    id: PileParse.uid(), code: null, project: project, owner: (d.owner || '').trim(), location: (d.location || '').trim(),
    requester: (d.requester || '').trim() || sender, hammer: d.hammer || '', drop: d.drop || '', items: items,
    status: 'received', revisions: 0, check: null, lineRaw: text,
    history: [{ status: 'received', t: Date.now(), note: 'นำเข้าจากข้อความ Telegram', by: sender }]
  };
  var ins = sb('post', 'pile_calc_requests', [{ id: nr.id, data: nr, updated_at: new Date().toISOString(), updated_by: sender || 'Telegram' }]);
  if (ins.getResponseCode() >= 300) { Logger.log('pile intake insert: ' + ins.getContentText()); sendPile('⚠️ บันทึกไม่ได้ (' + ins.getResponseCode() + ') ลองส่งใหม่อีกครั้ง', m.message_id); return; }
  var L = ['🆕 <b>รับคำขอคำนวณเสาเข็มเข้าระบบแล้ว</b>', pileBlock({ project: nr.project, owner: nr.owner, location: nr.location, requester: nr.requester, items: items })];
  L.push('\n' + pileDueHint());
  L.push('ถ้าอ่านผิด ส่งข้อความแก้ใหม่ในกลุ่มนี้ได้ (ระบบแก้ให้ ถ้ายังไม่เริ่มทำ)');
  L.push('<a href="' + PILE_TRACK_URL + '">👉 เปิดแท็บ คำขอ (โปรแกรมเขียนแบบ)</a>');
  sendPile(L.join('\n'), m.message_id);
}
// ── รายงานโฟร์แมน: ข้อความ "แจ้งเสาเฟล" ในกลุ่ม → บันทึกเข้าตาราง foreman_reports (แท็บ "รายงานโฟร์แมน") ──────────
// รับจากกลุ่มคำนวณเสาเข็ม (ค่าเริ่มต้น) หรือกลุ่มที่ตั้งด้วยคำสั่ง /foremanchat (ผู้ดูแลกลุ่มพิมพ์ในกลุ่มนั้น)
// ตัวอ่านข้อความชุดเดียวกับหน้าเว็บ (ช่อง "วางข้อความ" ในหน้ารายงานโฟร์แมน)
var ForemanParse = (function () {
  // ตัวอ่านข้อความ "แจ้งเสาเฟล" จากโฟร์แมน (ใช้ซ้ำทั้งหน้าเว็บและ Apps Script — แก้ที่นี่ที่เดียวแล้ว build ใส่ทั้งสองที่)
  // ข้อความตัวอย่าง:
  //   แจ้งเสาเฟล
  //   หน่วยงาน : ทาวน์โฮม ค.ส.ล. 2 ชั้นบ้านแกรนด์สิริ (บางแขม)
  //   เสา I0.18x14.00ม.ต/ช(ธรรมดา)
  //   ท่อนแรก 7 ม. (7/10/69)
  //   ท่อนสอง7ม. (7/10/69)
  //   เสาโรงงาน: บ่อตะกั่ว
  //   จำนวน: เฟลเป็นต้นที่2จากตอกไปแล้ว30ต้น
  //   หน้างานสรุปแซม2ต้นครับ
  //   สาเหตุที่คิด :
  function foremanParse(text, opt) {
    opt = opt || {};
    var t = String(text || '').replace(/\r/g, '').replace(/[​ ]/g, ' ');
    var lines = t.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    var r = { drive_date: opt.date || '', factory: '', size: '', length_m: '', kind: '', fail_of: '', customer: '', site: '', cast_dates: '', foreman: opt.sender || '', fix: '', remark: '', segs: '', crane: '', cause: '' };
    var val = function (l, re) { var m = l.match(re); return m ? m[m.length - 1].trim() : null; };
    var segs = [], dts = [], tail = [], causeParts = [], inCause = false;
    var cleanFactory = function (s) { return /บ่อ\s*ตะกั่ว/.test(s) ? 'บ่อตะกั่ว' : /บาง\s*เลน/.test(s) ? 'บางเลน' : s.replace(/^[:：\s]+/, '').trim(); };
    var normDate = function (s) { return String(s || '').trim(); };   // วันที่หน้าเสา เก็บตามที่เขียน
    var toIso = function (s) {   // วันที่ตอก: 7/10/69 · 7/10/2569 · 7-10-26 → 2026-10-07 (ปี 2 หลัก ≥60 = พ.ศ.)
      var m = String(s || '').match(/(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{2,4})/);
      if (!m) return '';
      var d = +m[1], mo = +m[2], y = +m[3];
      if (y < 100) y = y >= 60 ? y + 2500 - 543 : y + 2000; else if (y > 2400) y -= 543;
      if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
      return y + '-' + (mo < 10 ? '0' : '') + mo + '-' + (d < 10 ? '0' : '') + d;
    };
    lines.forEach(function (l) {
      if (inCause && !/^(?:โฟร์?แมน|ผู้แจ้ง|ผู้รายงาน|วันที่ตอก)\s*[:：]/.test(l)) { causeParts.push(l); return; }   // หลังบรรทัด "สาเหตุที่คิด" ทุกบรรทัดที่ตามมาเป็นข้อความสาเหตุ
      var v;
      if ((v = val(l, /^(?:หน่วยงาน|โครงการ|หน้างาน|ไซต์งาน|ไซต์)\s*[:：]\s*(.*)$/))) { r.site = v; return; }
      if ((v = val(l, /^(?:ชื่อ)?ลูกค้า\s*[:：]\s*(.*)$/))) { r.customer = v; return; }
      if ((v = val(l, /^(?:เสา)?โรงงาน\s*[:：]?\s*(.*)$/)) !== null && /โรงงาน\s*[:：]?/.test(l) && !/มาตรฐาน/.test(l)) { if (v) r.factory = cleanFactory(v); return; }
      if ((v = val(l, /^(?:วันที่ตอก\s*[:：]?|วันที่\s*[:：])\s*(.*)$/))) { var iso = toIso(v); if (iso) r.drive_date = iso; return; }
      if ((v = val(l, /^(?:โฟร์?แมน|ผู้แจ้ง|ผู้รายงาน)\s*[:：]\s*(.*)$/))) { r.foreman = v; return; }
      if ((v = val(l, /^สาเหตุ(?:ที่คิด)?\s*[:：]?\s*(.*)$/)) !== null && /^สาเหตุ/.test(l)) { inCause = true; if (v) causeParts.push(v); return; }   // โฟร์แมนบางคนพิมพ์สาเหตุต่อท้ายหลายบรรทัด → รวมให้
      if ((v = val(l, /^ปั้นจั่น\s*[:：]?\s*(.*)$/)) !== null && /^ปั้นจั่น/.test(l)) { r.crane = 'ปั้นจั่น ' + v; return; }
      // ท่อนแรก 7 ม. (7/10/69) / ท่อนสอง7ม. / ท่อนที่ 3 8 ม.
      var sg = l.match(/^ท่อน(?:แรก|สอง|สาม|สี่|ที่\s*\d+|\d+)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*(?:ม\.?|m\.?|เมตร)?\s*(?:\(([^)]*)\))?/);
      if (sg) { segs.push(parseFloat(sg[1])); if (sg[2]) dts.push(normDate(sg[2])); return; }
      // เสา I0.18x14.00ม.ต/ช(ธรรมดา)
      var pl = l.match(/^(?:เสา(?:เข็ม)?)?\s*[:：]?\s*(I|ไอ|S|SQ|สี่เหลี่ยม)\s*-?\s*(0?\.\d{2}|\d{2})\s*[x×*]\s*(?:0?\.\d{2}\s*[x×*]\s*)?(\d+(?:\.\d+)?)\s*(?:เมตร|ม\.?|m\.?)?\s*(.*)$/i);
      if (pl && !r.size) {
        var sec = /^(S|SQ|สี่)/i.test(pl[1]) ? 'S' : 'I', sv = parseFloat(pl[2]);
        r.size = sec + String(Math.round(sv < 1 ? sv * 100 : sv));
        r.length_m = String(parseFloat(pl[3]));
        var rest = pl[4] || '';
        var joint = /ต\s*\/\s*ช|ตช|ต่อเชื่อม|ต่อ\s*เชื่อม/.test(rest) ? 'ช' : /ด\s*\/\s*|เดี่ยว|ท่อนเดียว/.test(rest) ? 'ด' : '';
        var std = /โรงงาน|ธรรมดา|รง\b|\/\s*รง/.test(rest) ? 'รง' : /มอก|TIS/i.test(rest) ? 'มอก' : '';
        r.kind = [joint, std].filter(Boolean).join('/');
        return;
      }
      if (inCause) causeParts.push(l); else tail.push(l);
    });
    var all = lines.join(' ');
    // เฟลจากกี่ต้น: "เฟลเป็นต้นที่2จากตอกไปแล้ว30ต้น" → 2/30 · "เฟล 1 ต้น จาก 60" → 1/60 · "1/60"
    var fm = all.match(/ต้นที่\s*(\d+)\s*จาก\S*?\s*(\d+)\s*ต้น/) || all.match(/เฟล\s*(\d+)\s*ต้น\s*จาก\D{0,12}(\d+)/) || all.match(/จำนวน\s*[:：]?\s*(\d+)\s*[\/／]\s*(\d+)/);
    if (fm) r.fail_of = fm[1] + '/' + fm[2];
    // วิธีแก้: "สรุปแซม2ต้น" → แซม 2 ต้น · รอสรุป
    var fx = all.match(/(แซม|เสริม|เปลี่ยน)\s*(\d+)\s*ต้น/);
    if (fx) r.fix = fx[1] + ' ' + fx[2] + ' ต้น'; else if (/รอ\s*สรุป/.test(all)) r.fix = 'รอสรุป';
    if (segs.length) r.segs = segs.map(function (x) { return String(x); }).join('+');
    if (dts.length) r.cast_dates = dts.join('-');   // เสา 2 ท่อน = 2 วันที่หล่อ (วันเดียวกันก็เก็บ 2 ค่า เช่น 7/10/69-7/10/69)
    r.cause = causeParts.join(' '); if (!r.remark) r.remark = 'Fail';
    var missing = [];
    if (!r.size || !r.length_m) missing.push('ขนาด/ความยาวเสา (เช่น "เสา I0.18x14.00ม.ต/ช")');
    if (!r.site && !r.customer) missing.push('หน่วยงาน/หน้างาน (บรรทัด "หน่วยงาน : ...")');
    var looks = /แจ้ง\s*เสา\s*เฟล|เสาเฟล|เฟลเป็นต้น/.test(all) || (r.size && r.site && /เฟล|แซม|แตก|หัก|ร้าว/.test(all));
    return { looks: looks, ok: !missing.length, missing: missing, row: r, unread: tail };
  }

  return { parse: foremanParse };
})();
function foremanChat() { return PropertiesService.getScriptProperties().getProperty('FOREMAN_CHAT_ID') || ''; }
function isForemanChat(id) { var f = foremanChat(); return String(id) === String(pileChat()) || (f && String(id) === String(f)); }
function tgReply(chat, text, replyTo) {
  if (!TELEGRAM_TOKEN || !chat) return;
  var body = { chat_id: chat, text: text, parse_mode: 'HTML', disable_web_page_preview: true };
  if (replyTo) { body.reply_to_message_id = replyTo; body.allow_sending_without_reply = true; }
  UrlFetchApp.fetch('https://api.telegram.org/bot' + TELEGRAM_TOKEN + '/sendMessage', { method: 'post', contentType: 'application/json', payload: JSON.stringify(body), muteHttpExceptions: true });
}
// พิมพ์ /foremanchat ในกลุ่มที่ต้องการรับรายงานโฟร์แมน (เฉพาะผู้ดูแลกลุ่ม)
function foremanRegisterChat(m) {
  var uid = m.from && m.from.id;
  var r = JSON.parse(UrlFetchApp.fetch('https://api.telegram.org/bot' + TELEGRAM_TOKEN + '/getChatMember?chat_id=' + encodeURIComponent(m.chat.id) + '&user_id=' + encodeURIComponent(uid), { muteHttpExceptions: true }).getContentText() || '{}');
  var st = r.ok && r.result ? r.result.status : '';
  if (st !== 'creator' && st !== 'administrator') { tgReply(m.chat.id, '⚠️ ตั้งกลุ่มรับรายงานโฟร์แมนได้เฉพาะผู้ดูแลกลุ่ม', m.message_id); return; }
  PropertiesService.getScriptProperties().setProperty('FOREMAN_CHAT_ID', String(m.chat.id));
  tgReply(m.chat.id, '✅ ตั้งกลุ่มนี้เป็นกลุ่มรับรายงานเสาเฟลจากโฟร์แมนแล้ว — ส่งข้อความขึ้นต้น "แจ้งเสาเฟล" ได้เลย ระบบบันทึกเข้าแท็บ "รายงานโฟร์แมน" ให้', m.message_id);
}
// ── นับ Blow count 30 ฟุต: โฟร์แมนส่งข้อความ (หน่วยงาน / เสา / นับ 30 ฟุต / รวม N ครั้ง) → บอทตอบระดับดินกลับ ──────────
// ดินอ่อน ≤ 300 · ดินปานกลาง 301–599 แบ่งเฝ้าระวัง 3 ระดับเท่าๆ กัน · ดินแข็ง ≥ 600 = ต้องเพิ่มสเต็งคอนกรีตช่วย (เกณฑ์เดียวกับแท็บ "นับ Blow count" ในหน้ารายงานโฟร์แมน)
var BLOW_SOFT = 300, BLOW_HARD = 600;
var BLOW_LEVELS = [
  { e: '🟢', name: 'ดินอ่อน', tag: 'ปกติ', act: 'ตอกตามปกติ' },
  { e: '🟡', name: 'ดินปานกลาง', tag: 'เฝ้าระวังระดับ 1', act: 'เฝ้าระวัง — ตอกต่อตามปกติ ติดตามค่านับเสาต้นถัดไป' },
  { e: '🟠', name: 'ดินปานกลาง', tag: 'เฝ้าระวังระดับ 2', act: 'เฝ้าระวังใกล้ชิด — แจ้งฝ่ายผลิตเตรียมสูตรสเต็งคอนกรีตสูง ตรวจหัวเสา/ปลายเสาทุกต้น' },
  { e: '🔶', name: 'ดินปานกลาง', tag: 'เฝ้าระวังระดับ 3 (ใกล้ดินแข็ง)', act: 'ใกล้ดินแข็ง — แจ้งฝ่ายผลิตปรับเป็นสเต็งคอนกรีตสูงสำหรับเสาล็อตถัดไป' },
  { e: '🔴', name: 'ดินแข็ง', tag: 'ต้องเพิ่มสเต็งคอนกรีต', act: 'ถึงเกณฑ์ดินแข็ง — ต้องเพิ่มสเต็งคอนกรีตช่วย แจ้งฝ่ายผลิตเปลี่ยนเป็นสูตรสเต็งคอนกรีตสูงทันที' }
];
function isBlowMsg(t) { return /นับ\s*\d{2,3}\s*ฟุต/.test(t) && /\d{2,4}\s*ครั้ง/.test(t) && !/แจ้ง\s*เสา\s*เฟล/.test(t.split('\n')[0]); }
function blowParse(text) {
  var lines = String(text).replace(/\r/g, '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
  var pileRe = /(?:^|\s)(?:เสา(?:เข็ม)?\s*)?(I|ไอ|S|สี่เหลี่ยม)\s*-?\s*(0?\.\d{2}|\d{2})\s*[x×*]\s*(?:0?\.\d{2}\s*[x×*]\s*)?(\d+(?:\.\d+)?)\s*(?:เมตร|ม\.?|m\.?)?\s*(.*)$/i;
  var pile = '', pi = -1, psize = '', plen = null;
  lines.forEach(function (l, i) {
    if (pi >= 0) return;
    var m = l.match(pileRe);
    if (m) { pi = i; var sz = parseFloat(m[2]); psize = (/^(S|สี่)/i.test(m[1]) ? 'S' : 'I') + Math.round(sz < 1 ? sz * 100 : sz); plen = parseFloat(m[3]); pile = (/^(S|สี่)/i.test(m[1]) ? 'S' : 'I') + Math.round(sz < 1 ? sz * 100 : sz) + ' × ' + parseFloat(m[3]).toFixed(2) + ' ม.' + (m[4] ? ' ' + m[4].replace(/^[\s,.:]+/, '').trim() : ''); }
  });
  var rep = '';
  lines.forEach(function (l) { var r0 = l.match(/^(?:ผู้แจ้ง|โฟร์?แมน|ผู้รายงาน)\s*[:：]\s*(.+)$/); if (r0) rep = r0[1].trim(); });
  var site = (pi >= 0 ? lines.slice(0, pi) : lines.filter(function (l) { return !/ครั้ง|ฟุต/.test(l); })).filter(function (l) { return !/^(?:ผู้แจ้ง|โฟร์?แมน|ผู้รายงาน)\s*[:：]/.test(l); }).map(function (l) { return l.replace(/^(?:หน่วยงาน|โครงการ|หน้างาน)\s*[:：]?\s*/, ''); }).filter(Boolean).join(' ');
  var all = lines.join(' ');
  var cm = all.match(/(?:รวม|ได้|นับได้)\D{0,12}(\d{2,4})\s*(?:ครั้ง|blow)/i) || all.match(/(\d{2,4})\s*ครั้ง/);
  var fm = all.match(/(\d{2,3})\s*ฟุต/);
  return { site: site, pile: pile, size: psize, length_m: plen, count: cm ? Number(cm[1]) : null, feet: fm ? Number(fm[1]) : 30, reporter: rep };
}
function blowLevelIdx(n) {
  var step = (BLOW_HARD - BLOW_SOFT) / 3;
  if (n <= BLOW_SOFT) return 0;
  if (n >= BLOW_HARD) return 4;
  return n <= Math.round(BLOW_SOFT + step) ? 1 : n <= Math.round(BLOW_SOFT + 2 * step) ? 2 : 3;
}
function handleBlowCount(m, text) {
  var b = blowParse(text);
  var nameSrc = '', reporter = b.reporter;
  if (!reporter) { var fwdN = foremanForwardName(m); reporter = fwdN || (m.from ? ((m.from.first_name || '') + ' ' + (m.from.last_name || '')).trim() || m.from.username || '' : ''); nameSrc = fwdN ? 'ชื่อต้นทางที่ส่งต่อมา' : 'ชื่อผู้ส่งข้อความ'; }
  if (b.count == null) { tgReply(m.chat.id, '⚠️ อ่านจำนวนครั้งไม่ได้ — ระบุเช่น "นับ 30 ฟุต รวม 382 ครั้ง"', m.message_id); return; }
  var idx = blowLevelIdx(b.count), lv = BLOW_LEVELS[idx], step = (BLOW_HARD - BLOW_SOFT) / 3;
  var e1 = Math.round(BLOW_SOFT + step), e2 = Math.round(BLOW_SOFT + 2 * step);
  var out = '🔨 <b>ผลนับ Blow count ' + b.feet + ' ฟุต</b>'
    + (b.site ? '\nหน่วยงาน : ' + esc(b.site) : '') + (b.pile ? '\nเสา : ' + esc(b.pile) : '')
    + '\nนับได้ : <b>' + b.count + ' ครั้ง</b> / ' + b.feet + ' ฟุต (เฉลี่ย ' + (b.count / b.feet).toFixed(1) + ' ครั้ง/ฟุต)'
    + (reporter ? '\nผู้แจ้ง : ' + esc(reporter) + (nameSrc ? ' (' + nameSrc + ')' : '') : '')
    + '\nผล : ' + lv.e + ' <b>' + lv.name + ' — ' + lv.tag + '</b>'
    + (idx >= 2 ? '\nการดำเนินการ : ' + lv.act : '')   // ปกติ/เฝ้าระวัง 1 ไม่ต้องมีบรรทัดนี้ · เฝ้าระวัง 2 ขึ้นไปบอกสิ่งที่ต้องทำ
    + '\n<i>เกณฑ์ ครั้ง/30 ฟุต: ≤' + BLOW_SOFT + ' ดินอ่อน · ' + (BLOW_SOFT + 1) + '–' + e1 + ' เฝ้าระวัง 1 · ' + (e1 + 1) + '–' + e2 + ' เฝ้าระวัง 2 · ' + (e2 + 1) + '–' + (BLOW_HARD - 1) + ' เฝ้าระวัง 3 · ≥' + BLOW_HARD + ' ดินแข็ง</i>';
  // บันทึกประวัติ (ตาราง blow_counts — รัน supabase-blow-counts.sql) · ข้อความเดียวกันซ้ำไม่บันทึกซ้ำ
  var day = Utilities.formatDate(new Date((m.date || Math.floor(Date.now() / 1000)) * 1000), 'Asia/Bangkok', 'yyyy-MM-dd');
  var note = '';
  try {
    var q = 'blow_counts?select=id&count_date=eq.' + day + '&blows=eq.' + b.count + (b.site ? '&site=eq.' + encodeURIComponent(b.site) : '');
    var ex = sb('get', q);
    if (ex.getResponseCode() >= 300) note = '\n⚠️ <i>ยังไม่ได้บันทึกประวัติ (ยังไม่ได้รัน supabase-blow-counts.sql)</i>';
    else if (JSON.parse(ex.getContentText() || '[]').length) note = '\nℹ️ <i>มีรายการนี้ในประวัติแล้ว</i>';
    else {
      var ins = sb('post', 'blow_counts', [{ count_date: day, site: b.site || null, pile: b.pile || null, size: b.size || null, length_m: b.length_m, blows: b.count, feet: b.feet, reporter: reporter || null, source: 'telegram' }], true);
      if (ins.getResponseCode() >= 300) { Logger.log('blow insert: ' + ins.getContentText()); note = '\n⚠️ <i>บันทึกประวัติไม่สำเร็จ</i>'; }
      else { var bid = ''; try { bid = JSON.parse(ins.getContentText() || '[]')[0].id; } catch (e2) {}
        if (bid) note = '\nรหัส Blow count #' + bid + '\n<i>ข้อมูลไม่ตรง (เช่น ผู้แจ้ง)? ตอบ (Reply) ข้อความนี้ว่า เช่น\nแก้ ผู้แจ้ง ชื่อโฟร์แมน\nแก้ วันที่ 3/11/69\nแก้ หน่วยงาน ชื่อใหม่</i>'; }
    }
  } catch (err) { Logger.log('blow save: ' + err.message); }
  tgReply(m.chat.id, out + note, m.message_id);
}
function handleForemanText(m, text, sender) {
  var d = new Date((m.date || Math.floor(Date.now() / 1000)) * 1000);
  var day = Utilities.formatDate(d, 'Asia/Bangkok', 'yyyy-MM-dd');
  var o = ForemanParse.parse(text, { date: day, sender: '' });
  var chat = m.chat.id;
  var nameSrc = '';
  if (!o.row.foreman) { var fwd = foremanForwardName(m); o.row.foreman = fwd || sender; nameSrc = fwd ? 'ชื่อต้นทางที่ส่งต่อมา' : 'ชื่อผู้ส่งข้อความ'; }
  if (!o.ok) {
    tgReply(chat, '⚠️ <b>อ่านแจ้งเสาเฟลไม่ครบ ยังไม่ได้บันทึก</b>\nขาด: ' + o.missing.map(esc).join(' · ') + '\n\nรูปแบบ:\nแจ้งเสาเฟล\nหน่วยงาน : ชื่อหน้างาน\nเสา I0.22x15.00ม.ต/ช(มอก)\nท่อนแรก 8 ม. (วันหล่อ)\nท่อนสอง 7 ม. (วันหล่อ)\nเสาโรงงาน: บางเลน\nจำนวน: เฟลเป็นต้นที่ 1 จากตอกไปแล้ว 60 ต้น\nหน้างานสรุปแซม 1 ต้น\nสาเหตุที่คิด :', m.message_id);
    return;
  }
  var r = o.row;
  var q = 'foreman_reports?select=id&drive_date=eq.' + encodeURIComponent(r.drive_date) + '&size=eq.' + encodeURIComponent(r.size) + '&length_m=eq.' + encodeURIComponent(r.length_m)
    + (r.site ? '&site=eq.' + encodeURIComponent(r.site) : '') + (r.fail_of ? '&fail_of=eq.' + encodeURIComponent(r.fail_of) : '');
  var ex = sb('get', q);
  if (ex.getResponseCode() >= 300) { Logger.log('foreman get: ' + ex.getContentText()); tgReply(chat, '⚠️ บันทึกไม่ได้ (เชื่อมฐานข้อมูลไม่สำเร็จ หรือยังไม่ได้รัน supabase-foreman-reports.sql) ลองส่งใหม่อีกครั้ง', m.message_id); return; }
  var summary = '• วันที่ตอก: ' + foremanThDate(r.drive_date) + (m.date && r.drive_date === day ? ' (วันที่ส่งข้อความ)' : '') + '\n• ' + esc(r.size) + ' × ' + esc(r.length_m) + ' ม.' + (r.kind ? ' (' + esc(r.kind) + ')' : '') + (r.segs ? ' ท่อน ' + esc(r.segs) : '')
    + '\n• หน้างาน: ' + esc(r.site || r.customer || '-') + (r.factory ? '\n• โรงงาน: ' + esc(r.factory) : '')
    + (r.fail_of ? '\n• เฟลจากกี่ต้น: ' + esc(r.fail_of) : '') + (r.fix ? '\n• แก้ไข: ' + esc(r.fix) : '') + (r.remark && r.remark !== 'Fail' ? '\n• ปัญหา: ' + esc(r.remark) : '')
    + '\n• โฟร์แมน: ' + esc(r.foreman || '-') + (nameSrc ? ' (' + nameSrc + ')' : '') + (r.cast_dates ? '\n• วันที่หน้าเสา: ' + esc(r.cast_dates) : '') + (r.cause ? '\n• สาเหตุที่คิด: ' + esc(r.cause) : '');
  if (JSON.parse(ex.getContentText() || '[]').length) { tgReply(chat, 'ℹ️ <b>มีรายงานนี้ในระบบแล้ว</b> (ไม่บันทึกซ้ำ)\n' + summary, m.message_id); return; }
  var row = { drive_date: r.drive_date, factory: r.factory || null, size: r.size, length_m: Number(r.length_m), kind: r.kind || null, fail_of: r.fail_of || null, customer: r.customer || null, site: r.site || null,
    cast_dates: r.cast_dates || null, foreman: r.foreman || null, fix: r.fix || null, remark: r.remark || null, segs: r.segs || null, crane: r.crane || null, source: 'telegram', created_by: sender || null };
  if (r.cause) row.cause = r.cause;   // คอลัมน์ cause ต้องรัน SQL ล่าสุดก่อน (ส่งเฉพาะเมื่อมีข้อความ กันบันทึกปกติพัง)
  var ins = sb('post', 'foreman_reports', [row], true);
  if (ins.getResponseCode() >= 300) { Logger.log('foreman insert: ' + ins.getContentText()); tgReply(chat, '⚠️ บันทึกไม่ได้ (' + ins.getResponseCode() + ')' + (/cause/.test(ins.getContentText()) ? ' — ยังไม่ได้รัน SQL ล่าสุด (supabase-foreman-reports.sql) เพื่อเพิ่มช่อง สาเหตุที่คิด' : ' ลองส่งใหม่อีกครั้ง'), m.message_id); return; }
  var newId = ''; try { newId = JSON.parse(ins.getContentText() || '[]')[0].id; } catch (e) {}
  tgReply(chat, '✅ <b>บันทึกรายงานเสาเฟลแล้ว</b>' + (newId ? ' · รหัสรายการ #' + newId : '') + '\n' + summary + '\n<a href="' + DASHBOARD_URL + '">👉 ดู/แก้ไขในแท็บ รายงานโฟร์แมน (เมนู อื่นๆ)</a>'
    + '\n\n<i>ข้อมูลไม่ตรง? ตอบ (Reply) ข้อความนี้ว่า เช่น\nแก้ โฟร์แมน ชานนท์\nแก้ วันที่ตอก 28/10/69\nแก้ ลูกค้า บจก.xxx</i>', m.message_id);
}
function foremanForwardName(m) {
  var o = m.forward_origin;
  if (o) { if (o.sender_user) return ((o.sender_user.first_name || '') + ' ' + (o.sender_user.last_name || '')).trim(); if (o.sender_user_name) return o.sender_user_name; }
  if (m.forward_from) return ((m.forward_from.first_name || '') + ' ' + (m.forward_from.last_name || '')).trim();
  return m.forward_sender_name || '';
}
function foremanThDate(iso) { var p = String(iso).split('-'); return Number(p[2]) + '/' + Number(p[1]) + '/' + (Number(p[0]) + 543); }
function foremanIso(s) {   // 28/10/69 · 28/10/2569 · 28-10-26 → 2026-10-28 (ปี 2 หลัก ≥60 = พ.ศ.)
  var m = String(s || '').match(/(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{2,4})/);
  if (!m) return '';
  var d = +m[1], mo = +m[2], y = +m[3];
  if (y < 100) y = y >= 60 ? y + 2500 - 543 : y + 2000; else if (y > 2400) y -= 543;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  return y + '-' + (mo < 10 ? '0' : '') + mo + '-' + (d < 10 ? '0' : '') + d;
}
// แก้รายการที่บอทบันทึกให้ โดยตอบข้อความของบอท: "แก้ โฟร์แมน ชานนท์" · "แก้ วันที่ตอก 28/10/69" ฯลฯ (เขียนได้หลายบรรทัด)
var FOREMAN_EDIT_FIELDS = { 'โฟร์แมน': 'foreman', 'วันที่ตอก': 'drive_date', 'วันที่หน้าเสา': 'cast_dates', 'โรงงาน': 'factory', 'ลูกค้า': 'customer', 'หน้างาน': 'site', 'ปัญหา': 'remark', 'สาเหตุที่คิด': 'cause', 'สาเหตุ': 'cause', 'เฟลจาก': 'fail_of', 'เฟล': 'fail_of', 'แก้ไข': 'fix', 'วิธีแก้': 'fix', 'ท่อน': 'segs', 'ท่อนต่อ': 'segs', 'ปั้นจั่น': 'crane', 'ประเภท': 'kind', 'ขนาด': 'size', 'ยาว': 'length_m', 'ความยาว': 'length_m' };
var BLOW_EDIT_FIELDS = { 'ผู้แจ้ง': 'reporter', 'โฟร์แมน': 'reporter', 'ผู้รายงาน': 'reporter', 'วันที่': 'count_date', 'หน่วยงาน': 'site', 'หน้างาน': 'site', 'เสา': 'pile', 'นับได้': 'blows', 'จำนวน': 'blows', 'ครั้ง': 'blows', 'ระยะ': 'feet', 'ฟุต': 'feet', 'หมายเหตุ': 'note' };
function handleBlowEdit(m, text, id) {
  var chat = m.chat.id, patch = {}, done = [], bad = [];
  text.split(/\n/).forEach(function (l) {
    var mm = l.trim().match(/^แก้\s*(ผู้แจ้ง|โฟร์แมน|ผู้รายงาน|วันที่|หน่วยงาน|หน้างาน|เสา|นับได้|จำนวน|ครั้ง|ระยะ|ฟุต|หมายเหตุ)\s*[:：]?\s*(.+)$/);
    if (!mm) return;
    var col = BLOW_EDIT_FIELDS[mm[1]], v = mm[2].trim();
    if (col === 'count_date') { v = foremanIso(v); if (!v) { bad.push('วันที่ (อ่านวันที่ไม่ได้ เช่น 3/11/69)'); return; } }
    else if (col === 'blows' || col === 'feet') { var nn = parseInt(String(v).replace(/[^0-9]/g, ''), 10); if (!isFinite(nn)) { bad.push(mm[1]); return; } v = nn; }
    patch[col] = v; done.push(mm[1] + ' → ' + (col === 'count_date' ? foremanThDate(v) : v));
  });
  if (!done.length) { tgReply(chat, '⚠️ อ่านคำสั่งแก้ไม่ได้' + (bad.length ? ' — ' + bad.join(', ') : '') + '\nตัวอย่าง: แก้ ผู้แจ้ง ชื่อโฟร์แมน · แก้ นับได้ 400', m.message_id); return; }
  patch.updated_at = new Date().toISOString();
  var up = sb('patch', 'blow_counts?id=eq.' + id, patch);
  if (up.getResponseCode() >= 300) { Logger.log('blow edit: ' + up.getContentText()); tgReply(chat, '⚠️ แก้ไม่สำเร็จ (' + up.getResponseCode() + ')', m.message_id); return; }
  var lvLine = patch.blows != null ? '\nผลใหม่ : ' + BLOW_LEVELS[blowLevelIdx(patch.blows)].e + ' ' + BLOW_LEVELS[blowLevelIdx(patch.blows)].name + ' — ' + BLOW_LEVELS[blowLevelIdx(patch.blows)].tag : '';
  tgReply(chat, '✏️ <b>แก้รายการ Blow count #' + id + ' แล้ว</b>\n' + done.map(function (x) { return '• ' + esc(x); }).join('\n') + lvLine + (bad.length ? '\n⚠️ ข้าม: ' + esc(bad.join(', ')) : ''), m.message_id);
}
function handleForemanEdit(m, text) {
  var rm = m.reply_to_message, chat = m.chat.id;
  var bm = rm && rm.from && rm.from.is_bot ? String(rm.text || '').match(/รหัส Blow count\s*#(\d+)/) : null;
  if (bm) { handleBlowEdit(m, text, bm[1]); return; }   // ตอบข้อความผล Blow count → แก้ประวัติ Blow count
  var idm = rm && rm.from && rm.from.is_bot ? String(rm.text || '').match(/รหัสรายการ\s*#(\d+)/) : null;
  if (!idm) { tgReply(chat, 'ℹ️ ต้องตอบ (Reply) ข้อความ "บันทึกรายงานเสาเฟลแล้ว" ของบอท ถึงจะแก้รายการนั้นได้', m.message_id); return; }
  var patch = {}, done = [], bad = [];
  text.split(/\n/).forEach(function (l) {
    var mm = l.trim().match(/^แก้\s*(โฟร์แมน|วันที่ตอก|วันที่หน้าเสา|โรงงาน|ลูกค้า|หน้างาน|ปัญหา|สาเหตุที่คิด|สาเหตุ|เฟลจาก|เฟล|แก้ไข|วิธีแก้|ท่อนต่อ|ท่อน|ปั้นจั่น|ประเภท|ขนาด|ความยาว|ยาว)\s*[:：]?\s*(.+)$/);
    if (!mm) return;
    var col = FOREMAN_EDIT_FIELDS[mm[1]], v = mm[2].trim();
    if (col === 'drive_date') { v = foremanIso(v); if (!v) { bad.push('วันที่ตอก (อ่านวันที่ไม่ได้ เช่น 28/10/69)'); return; } }
    else if (col === 'length_m') { v = parseFloat(v); if (!isFinite(v)) { bad.push('ความยาว'); return; } }
    else if (col === 'size') v = v.toUpperCase().replace(/\s+/g, '');
    patch[col] = v; done.push(mm[1] + ' → ' + (col === 'drive_date' ? foremanThDate(v) : v));
  });
  if (!done.length) { tgReply(chat, '⚠️ อ่านคำสั่งแก้ไม่ได้' + (bad.length ? ' — ' + bad.join(', ') : '') + '\nตัวอย่าง: แก้ โฟร์แมน ชานนท์ · แก้ วันที่ตอก 28/10/69', m.message_id); return; }
  patch.updated_at = new Date().toISOString();
  var up = sb('patch', 'foreman_reports?id=eq.' + idm[1], patch);
  if (up.getResponseCode() >= 300) { Logger.log('foreman edit: ' + up.getContentText()); tgReply(chat, '⚠️ แก้ไม่สำเร็จ (' + up.getResponseCode() + ')', m.message_id); return; }
  tgReply(chat, '✏️ <b>แก้รายการ #' + idm[1] + ' แล้ว</b>\n' + done.map(function (x) { return '• ' + esc(x); }).join('\n') + (bad.length ? '\n⚠️ ข้าม: ' + esc(bad.join(', ')) : ''), m.message_id);
}
// ตั้งให้ตรวจข้อความในกลุ่มทุก 1 นาที — กด Run ครั้งเดียว (รันซ้ำได้ ไม่ซ้อน)
function setupPileCalc() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'pileTelegramPoll') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('pileTelegramPoll').timeBased().everyMinutes(1).create();
  // สรุปเช้าไม่พึ่งทริกเกอร์เตือนซ่อม: ตั้งทริกเกอร์ของตัวเองทุกวัน 08:00 (เวลาไทย)
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'pileCalcDaily') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('pileCalcDaily').timeBased().atHour(8).everyDays(1).inTimezone('Asia/Bangkok').create();
  sendPile('✅ ระบบรับคำขอจากข้อความพร้อมแล้ว — วางข้อความคำขอ (เหมือนที่วางในหน้า "รับคำขอใหม่") ในกลุ่มนี้ ระบบจะบันทึกให้เองภายใน 1 นาที\nต้องมี: บรรทัด "โครงการ ..." + เสา เช่น I0.22×18.00 เมตร (อย่างน้อย 2 บรรทัด)');
}

// ── ติดตั้ง: กด Run ฟังก์ชันนี้ครั้งเดียว (รันซ้ำได้ ไม่ซ้อน) ───────────
function setup() {
  stopReminder(true);
  ScriptApp.newTrigger('repairReminderCheck').timeBased().everyMinutes(10).create();
  ScriptApp.newTrigger('routineCheck').timeBased().atHour(8).everyDays(1).inTimezone('Asia/Bangkok').create();
  ScriptApp.newTrigger('weeklySummary').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(8).inTimezone('Asia/Bangkok').create();
  sendTelegram('✅ ระบบแจ้งซ่อมพร้อมใช้งาน — เตือนงานซ่อมค้างทุก 10 นาที · รอบงานประจำ/เปิดใบงาน PM ทุกวัน 08:00 · สรุปทุกวันจันทร์ 08:00');
  routineCheck();
  Logger.log('ตั้งเตือนงานค้างทุก 10 นาที + รอบงานประจำ/PM ทุกวัน 08:00 + สรุปทุกวันจันทร์ 08:00 แล้ว');
}
// ยกเลิกการเตือนทั้งหมด (ถ้าต้องการหยุด)
function stopReminder(silent) {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    var h = t.getHandlerFunction();
    if (h === 'repairReminderCheck' || h === 'routineCheck' || h === 'weeklySummary' || h === 'pileTelegramPoll' || h === 'pileCalcDaily') ScriptApp.deleteTrigger(t);
  });
  if (silent !== true) Logger.log('ยกเลิกการเตือนทั้งหมดแล้ว');
}
