// ====== วางต่อท้ายสคริปต์เดิมใน Apps Script (ห้ามวางทับของเดิม) ======

// ============================================================
// แจ้งเตือนตาม "แผนเก็บลูกปูน" (ลงแผนในแอป QC → ตาราง cube_plan)
// 1 ชุด = 3 ก้อน = 1 อายุ · ชุดตั้งต้น NP325 1/3/5/7 · PCE325, NP345 1/7 (ทุกสูตรเลือก 1/3/5/7 ได้) · รวมไม่เกิน 8 ชุด/วัน
// ตั้ง Trigger 1 ตัว 08:00 (กด Run setupCubePlanAlert ครั้งเดียว):
//   ① 📅 วันนี้เก็บลูกปูนอะไร กี่ชุด อายุเท่าไร (ถ้าวันนี้ไม่มีแผน = เงียบ)
//   ② 🚨 แผนที่ลงอายุ 1 วัน ถึงกำหนดทดสอบเมื่อวาน แต่ยังไม่มีผลเข้าระบบ
//   ③ ⚠️ มีผลอายุ 1 วันของสูตรที่ไม่อยู่ในแผน หรือซ้ำเกิน 1 ชุด (เฉพาะวันที่ลงแผนไว้)
//      (ผลตรงตามแผน = เงียบ)
// เช็กแค่ "อายุ 1 วัน" — มีผล 1 วัน = เก็บตามแผนแล้ว · วันไหนทำไม่ครบ 8 ชุดได้ ไม่เตือน
// จับคู่ด้วย "วันที่เก็บ + ชื่อสูตรตัวหน้า" (NP325 4000 นับเป็น NP325)
// เข้ากลุ่ม QC (TELEGRAM_CHAT_QC)
// ============================================================
var CUBE_STD_AGES = { NP325: [1, 3, 5, 7], PCE325: [1, 7], NP345: [1, 7] };   // ใช้เมื่อแผนรุ่นเก่าไม่ได้ระบุอายุ (ages = null)

function cubeKey_(s) { return normFormula(s).split(' ')[0].toUpperCase(); }

function cubeYmd_(offsetDays) {
  return Utilities.formatDate(new Date(Date.now() + (offsetDays || 0) * 86400000), 'Asia/Bangkok', 'yyyy-MM-dd');
}

// อายุของแผน 1 แถว: ระบุไว้ใช้ตามนั้น · null = ชุดตั้งต้นของสูตร (ไม่รู้จัก = 1, 7)
function cubeAges_(p) {
  var a = (p.ages && p.ages.length !== undefined) ? p.ages : (CUBE_STD_AGES[cubeKey_(p.formula)] || [1, 7]);
  return a.map(Number).sort(function (x, y) { return x - y; });
}

function cubePlanMorning() {
  try {
    var today = cubeYmd_(0);

    // ① แผนวันนี้
    var plan = qcGet('cube_plan?select=formula,ages&plan_date=eq.' + today + '&order=formula');
    if (plan && plan.length) {
      var sets = 0;
      var lines = [];
      plan.forEach(function (p) {
        var ages = cubeAges_(p);
        if (!ages.length) return;                      // ปิดอายุหมด = ไม่ทำสูตรนี้
        sets += ages.length;
        lines.push('• ' + p.formula + ' — ' + ages.length + ' ชุด (อายุ ' + ages.join(', ') + ' วัน)');
      });
      if (lines.length) {
        sendTelegram('📅 <b>วันนี้เก็บลูกปูน</b> ' + qcThaiDate(today) + '\n' + lines.join('\n') +
                     '\nรวม ' + sets + ' ชุด (' + (sets * 3) + ' ก้อน)', tgChatQC());
      }
    }

    // ②③ เช็กผลอายุ 1 วัน: วันเก็บ = 2 วันก่อน → ทดสอบเมื่อวาน
    var yest = cubeYmd_(-1), pd = cubeYmd_(-2);
    var plans = qcGet('cube_plan?select=plan_date,formula,ages&plan_date=eq.' + pd);
    if (plans === null || !plans.length) return;       // ไม่ได้ลงแผนวันนั้น — ไม่เทียบ
    var results = qcGet('concrete_results?select=sample_date,formula_name,age_days&sample_date=eq.' + pd + '&age_days=eq.1&limit=500');
    if (results === null) return;                       // อ่านฐานข้อมูลไม่ได้ — ไม่เดาว่า "ไม่มีผล" จะได้ไม่เตือนผิด
    var count = {};
    results.forEach(function (r) { var k = cubeKey_(r.formula_name); count[k] = (count[k] || 0) + 1; });

    var planned = {}, missing = [], extra = [];
    plans.forEach(function (p) {
      if (cubeAges_(p).indexOf(1) < 0) return;          // แผนนี้ไม่ได้ลงอายุ 1 วัน
      var k = cubeKey_(p.formula);
      planned[k] = true;
      if (!count[k]) missing.push('• ' + p.formula + ' — เก็บ ' + qcThaiDate(pd) + ' · ยังไม่มีผลอายุ 1 วัน');
    });
    Object.keys(count).forEach(function (k) {
      if (!planned[k]) extra.push('• ' + k + ' — มีผลอายุ 1 วัน ' + count[k] + ' ชุด แต่ไม่อยู่ในแผน');
      else if (count[k] > 1) extra.push('• ' + k + ' — มีผลอายุ 1 วัน ' + count[k] + ' ชุด (แผนลง 1 ชุด) เกินแผน/กรอกซ้ำหรือไม่?');
    });
    if (!missing.length && !extra.length) return;       // ตรงตามแผน ไม่ต้องแจ้งอะไร

    var msg = '';
    if (missing.length) {
      msg += '🚨 <b>ยังไม่มีผลลูกปูนตามแผน</b>\nกำหนดทดสอบเมื่อวาน ' + qcThaiDate(yest) + '\n\n' + missing.join('\n') +
             '\n\nรบกวนตรวจว่าลืมเก็บ/ลืมทดสอบ/ลืมกรอกผลไหม';
    }
    if (extra.length) {
      msg += (msg ? '\n\n' : '') + '⚠️ <b>ผลลูกปูนไม่ตรงแผน</b>\nเก็บเมื่อ ' + qcThaiDate(pd) + '\n\n' + extra.join('\n');
    }
    sendTelegram(msg, tgChatQC());
  } catch (err) {
    Logger.log('cubePlanMorning error: ' + err.message);
  }
}

// ติดตั้ง Trigger 08:00 ให้เอง — กด Run ครั้งเดียว (รันซ้ำได้ ไม่ซ้อน)
function setupCubePlanAlert() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'cubePlanMorning') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('cubePlanMorning').timeBased().atHour(8).everyDays(1).inTimezone('Asia/Bangkok').create();
  sendTelegram('✅ ตั้งแจ้งเตือนแผนเก็บลูกปูนแล้ว — 08:00 ทุกเช้า: บอกสูตร/ชุดที่ต้องเก็บวันนี้ + เตือนถ้าผลอายุ 1 วันไม่ตรงแผน', tgChatQC());
}

// ทดสอบ: รันเหมือน 08:00 ทันที (ถ้ามีแผนวันนี้ / ผลไม่ตรงแผน จะส่งเข้ากลุ่ม QC จริง)
function testCubePlanAlert() { cubePlanMorning(); }
