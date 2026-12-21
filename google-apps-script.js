// ============================================================
// Google Apps Script — sync Google Sheet → Supabase
// วิธีใช้:
//   1. เปิด Google Sheet → Extensions → Apps Script
//   2. วางโค้ดทั้งหมดนี้ แทนที่โค้ดเดิม
//   3. แก้ SUPABASE_URL และ SUPABASE_KEY ด้านล่าง
//   4. กด Save → Run "syncAll" ครั้งแรก (อนุญาต permission)
//   5. ตั้ง trigger: Triggers → Add → onEdit / time-driven
// ============================================================

const SUPABASE_URL = 'https://npxzerdirspwunuckcqr.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5weHplcmRpcnNwd3VudWNrY3FyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODAxMjUxMjIsImV4cCI6MjA5NTcwMTEyMn0.4C1MucMeqPozXSfErLM44at7dykfzfFQvpVnoqmrMQI';
const SS_MAIN_ID   = '16keXb-jdSY6UOk1r-ZpR4ZqIYUfu9hQK7U1x7hDCof0';
const SS_DAMAGE_ID = '1VYLouTO0BpHkLPnsEZWA2-JsTHqmPM0U1v8GfyTRIoM';

// ============================================================
// MAIN: sync ข้อมูลทั้งหมดจาก Sheet → Supabase
// ============================================================
function syncAll() {
  var ok = withScriptLock(function() { syncAllCore(); }, 2000);
  if (!ok) {
    try { SpreadsheetApp.getUi().alert('⏳ มีการ sync กำลังทำงานอยู่ — รอสักครู่แล้วลองใหม่'); } catch (e) {}
    return;
  }
  const msg = '✅ Sync สำเร็จ! ข้อมูลอัปเดตแล้ว' + (SYNC_WARNINGS.length ? '\n\n' + SYNC_WARNINGS.join('\n') : '');
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) {
    Logger.log(msg);
  }
}

function syncAllCore() {
  const ss = SpreadsheetApp.openById(SS_MAIN_ID);
  SYNC_WARNINGS = [];

  writeComputedColumns(ss);
  syncMonthly(ss);
  syncDecades(ss);
  syncCauses(ss);

  // เพิ่มคอลัมน์ใหม่ถ้ายังไม่มี (ทำอัตโนมัติ ไม่ต้องกดเอง)
  addPersonnelColumns(ss);

  // sync ข้อมูลเสียหาย (อยู่ใน Sheet การผลิตเดิม)
  syncDamageItems(ss);
  syncDamageSales(ss);
  syncPendingWork(ss);
  Logger.log('✅ Sync core เสร็จ');
}

// ============================================================
// คำนวณ % ผลิต และ ส่วนต่างสต็อค แล้วเขียนกลับลง Sheet "รายเดือน"
// % ผลิต = MAX(คิวผลิตจริง/(170×วันผลิต), แพผลิต/(12×วันผลิต)) × 100
// ส่วนต่างสต็อค = สต็อคจริง − (สต็อคเดือนก่อน + ผลิต − ขนส่ง)
// ============================================================
function writeComputedColumns(ss) {
  const sheet = ss.getSheetByName('รายเดือน');
  if (!sheet) { Logger.log('ไม่พบ Sheet "รายเดือน"'); return; }

  const allValues = sheet.getDataRange().getValues();
  if (allValues.length < 2) return;

  const headers = allValues[0];
  const col = {};
  headers.forEach((h, i) => { col[String(h).trim()] = i; });

  // ตรวจสอบคอลัมน์ที่ต้องการ
  const needCols = ['ปี','เดือน','คิวผลิตจริง','แพผลิต','วันผลิต','คิวขนส่ง','สต็อคคงเหลือ'];
  for (const c of needCols) {
    if (col[c] === undefined) { Logger.log(`❌ ไม่พบคอลัมน์ "${c}" — ข้าม writeComputedColumns`); return; }
  }

  // หาหรือสร้างคอลัมน์ % ผลิต และ ส่วนต่างสต็อค
  function ensureCol(name) {
    let idx = col[name];
    if (idx === undefined) {
      idx = headers.length;
      col[name] = idx;
      headers.push(name);
      sheet.getRange(1, idx + 1).setValue(name)
        .setBackground('#d9ead3').setFontWeight('bold').setHorizontalAlignment('center');
    }
    return idx;
  }
  const pctCol  = ensureCol('% ผลิต');
  const diffCol = ensureCol('ส่วนต่างสต็อค');

  // เรียงแถวข้อมูล (ปี, เดือน) เพื่อคำนวณสต็อคสะสม
  const dataRows = [];
  for (let i = 1; i < allValues.length; i++) {
    const r = allValues[i];
    const yr = Number(r[col['ปี']]), mo = Number(r[col['เดือน']]);
    if (!yr || !mo) continue;
    dataRows.push({ rowIdx: i, yr, mo, r });
  }
  dataRows.sort((a, b) => a.yr !== b.yr ? a.yr - b.yr : a.mo - b.mo);

  // คำนวณและเขียนทีละแถว
  const prevStock = {}; // key = "yr-mo" → stock value

  for (const d of dataRows) {
    const r = d.r;
    const produced     = Number(r[col['คิวผลิตจริง']]) || 0;
    const raftProduced = Number(r[col['แพผลิต']])       || 0;
    const days         = Number(r[col['วันผลิต']])       || 1;
    const transport    = Number(r[col['คิวขนส่ง']])      || 0;
    const stock        = Number(r[col['สต็อคคงเหลือ']]) || 0;

    // % ผลิต
    const pctQ = produced      / (170 * days) * 100;
    const pctR = raftProduced  / (12  * days) * 100;
    const pct  = Math.max(pctQ, pctR);

    // ส่วนต่างสต็อค (ต้องรู้สต็อคเดือนก่อน)
    let diff = '';
    const prevKey = d.mo === 1
      ? `${d.yr - 1}-12`
      : `${d.yr}-${d.mo - 1}`;
    if (prevStock[prevKey] !== undefined) {
      diff = stock - (prevStock[prevKey] + produced - transport);
    }

    // บันทึก stock เดือนนี้ไว้ใช้เดือนหน้า
    prevStock[`${d.yr}-${d.mo}`] = stock;

    // เขียนลง sheet
    sheet.getRange(d.rowIdx + 1, pctCol  + 1).setValue(produced > 0 ? Math.round(pct * 10) / 10 : '');
    sheet.getRange(d.rowIdx + 1, diffCol + 1).setValue(diff === '' ? '' : Math.round(diff * 10) / 10);
  }

  Logger.log(`✅ writeComputedColumns: คำนวณ ${dataRows.length} แถว`);
}

// ============================================================
// เสาเสีย: sync 4 sheets → damage_* tables
// ============================================================
function readSheetRows(ss, name) {
  const sheet = ss.getSheetByName(name);
  if (!sheet) { Logger.log('ไม่พบ Sheet "' + name + '"'); return null; }
  const rows = sheet.getDataRange().getValues();
  if (rows.length < 2) return { headers: [], data: [] };
  const headers = rows[0];
  const col = {}; headers.forEach((h, i) => { col[String(h).trim()] = i; });
  return { col, rows };
}

function syncDamageYearly(ss) {
  const r = readSheetRows(ss, 'เสาเสีย-รายปี'); if (!r) return;
  const c = r.col;
  const data = r.rows.slice(1).filter(x => x[c['ปี']]);
  const recs = data.map(x => ({ year: Number(x[c['ปี']]), sales: Number(x[c['ยอดขาย']]) || null, loss: Number(x[c['มูลค่าเสียหาย']]) || null }));
  if (recs.length) {
    deleteFromSupabase('damage_yearly', 'year=gte.0');
    upsertToSupabase('damage_yearly', recs, 'year');
  }
  Logger.log('✅ เสาเสีย-รายปี: ' + recs.length + ' แถว');
}

function syncDamageMonthly(ss) {
  const r = readSheetRows(ss, 'เสาเสีย-รายเดือน'); if (!r) return;
  const c = r.col;
  const data = r.rows.slice(1).filter(x => x[c['ปี']] && x[c['เดือน']]);
  const recs = data.map(x => ({ year: Number(x[c['ปี']]), month: Number(x[c['เดือน']]), sales: Number(x[c['ยอดขาย']]) || null, loss: Number(x[c['มูลค่าเสียหาย']]) || null }));
  if (recs.length) {
    const years = [...new Set(recs.map(v => v.year))];
    years.forEach(y => deleteFromSupabase('damage_monthly', 'year=eq.' + y));
    upsertToSupabase('damage_monthly', recs, 'year,month');
  }
  Logger.log('✅ เสาเสีย-รายเดือน: ' + recs.length + ' แถว');
}

function syncDamageCauses(ss) {
  const r = readSheetRows(ss, 'เสาเสีย-สาเหตุ'); if (!r) return;
  const c = r.col;
  const data = r.rows.slice(1).filter(x => x[c['ปี']] && x[c['สาเหตุ']]);
  const recs = data.map((x, i) => ({ year: Number(x[c['ปี']]), sort_order: i + 1, cause_name: String(x[c['สาเหตุ']]), value: Number(x[c['มูลค่า']]) || 0 }));
  if (recs.length) {
    const years = [...new Set(recs.map(v => v.year))];
    years.forEach(y => deleteFromSupabase('damage_causes', 'year=eq.' + y));
    upsertToSupabase('damage_causes', recs, 'year,sort_order');
  }
  Logger.log('✅ เสาเสีย-สาเหตุ: ' + recs.length + ' แถว');
}

function syncDamageCustomers(ss) {
  const r = readSheetRows(ss, 'เสาเสีย-ลูกค้า'); if (!r) return;
  const c = r.col;
  const data = r.rows.slice(1).filter(x => x[c['ปี']] && x[c['ลูกค้า']]);
  const recs = data.map((x, i) => ({ year: Number(x[c['ปี']]), sort_order: i + 1, customer_name: String(x[c['ลูกค้า']]), count: Number(x[c['จำนวนครั้ง']]) || 0 }));
  if (recs.length) {
    const years = [...new Set(recs.map(v => v.year))];
    years.forEach(y => deleteFromSupabase('damage_customers', 'year=eq.' + y));
    upsertToSupabase('damage_customers', recs, 'year,sort_order');
  }
  Logger.log('✅ เสาเสีย-ลูกค้า: ' + recs.length + ' แถว');
}

// ============================================================
// สร้าง 4 sheets เสาเสีย พร้อมข้อมูลเริ่มต้น (รันครั้งเดียว)
// เลือกฟังก์ชัน setupDamageSheets แล้วกด Run
// ============================================================
function setupDamageSheets() {
  const ss = SpreadsheetApp.openById('16keXb-jdSY6UOk1r-ZpR4ZqIYUfu9hQK7U1x7hDCof0');

  function mk(name, headers, rows) {
    let sh = ss.getSheetByName(name);
    if (sh) ss.deleteSheet(sh);
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    if (rows.length) sh.getRange(2, 1, rows.length, headers.length).setValues(rows);
    const hr = sh.getRange(1, 1, 1, headers.length);
    hr.setBackground('#d65b5b').setFontColor('#FFFFFF').setFontWeight('bold').setHorizontalAlignment('center');
    sh.setFrozenRows(1);
    sh.autoResizeColumns(1, headers.length);
  }

  mk('เสาเสีย-รายปี', ['ปี','ยอดขาย','มูลค่าเสียหาย'], [
    [2565,201534492.77,1668996.73],
    [2566,229414514.05,1632024.54],
    [2568,195137597.38,1459639.97],
    [2569,87867775.23,582095.78],
  ]);

  mk('เสาเสีย-รายเดือน', ['ปี','เดือน','ยอดขาย','มูลค่าเสียหาย'], [
    [2569,1,17345153.30,110734.79],
    [2569,2,19459745.47,87310.30],
    [2569,3,21730581.59,134545.11],
    [2569,4,11730756.37,67319.12],
    [2569,5,17601538.50,182186.46],
  ]);

  mk('เสาเสีย-สาเหตุ', ['ปี','สาเหตุ','มูลค่า'], [
    [2569,'เสาเข็ม Fail',223526.62],
    [2569,'เสาร้าวในกอง/ขนส่ง/ปีกแตก',104645.72],
    [2569,'เสาเข็มหัวแตก',51108.10],
    [2569,'ตอกเอียง/เทสต์ไม่ผ่าน/ผิดหมุด',47622.16],
    [2569,'พนักงานบริษัท',40865],
    [2569,'เสาเสียในสต๊อค',34270],
    [2569,'ผู้รับเหมา',30398.08],
    [2569,'สั่งผลิตผิด/ส่งผิด/ปรับปรุง',28666.32],
    [2569,'เสาเข็มหายจากนับสต๊อค',15005],
    [2569,'ปั้นจั่นลากหัก/ชน',5988.79],
    [2569,'อื่นๆ',0],
    [2569,'ตอกสไลด์',0],
    [2569,'เสาเข็มบริษัทอื่น',0],
  ]);

  mk('เสาเสีย-ลูกค้า', ['ปี','ลูกค้า','จำนวนครั้ง'], [
    [2569,'บจก.วิทวี',5],[2569,'คุณนงลักษณ์',4],[2569,'บ.ดับบลิวเฮ้าส์',4],
    [2569,'บจก.เคพีวาย',2],[2569,'บจก.กาญจนเควต',2],[2569,'บ้านพักอาศัย (คุณสนิท)',2],
    [2569,'บจก.ไทยร็อคเฟอร์เทค',2],[2569,'บจก.อาร์ตคอนกรีต',2],[2569,'คุณติณน์',2],
    [2569,'บจก.ทีวายเค',1],[2569,'บ.หอมศีล',1],[2569,'บจก.เหรียญทอง',1],
    [2569,'บจก.ไอยราวาณิชย์',1],[2569,'บ.ไทยมั่นคงพลาสติก',1],[2569,'บจก.พีช พลัส พร็อพเพอร์ตี้',1],
    [2569,'บจก.บุญโสฬส',1],[2569,'บจก.เอรอส',1],[2569,'บจก.บีบี เอสเตท',1],
    [2569,'บจก.ลิ้มพัฒนาดีซีเมนต์',1],[2569,'เอริชเฮ้าส์',1],[2569,'บจก.โกเด้นไพรซ์',1],
  ]);

  try { SpreadsheetApp.getUi().alert('✅ สร้าง 4 sheets เสาเสียแล้ว — กด syncAll เพื่อส่งขึ้น Supabase'); }
  catch(e) { Logger.log('✅ สร้าง 4 sheets เสาเสียแล้ว'); }
}

// ============================================================
// Sync Sheet "รายเดือน" → production_monthly
// ============================================================
function syncMonthly(ss) {
  const sheet = ss.getSheetByName('รายเดือน');
  if (!sheet) { Logger.log('ไม่พบ Sheet "รายเดือน"'); return; }

  const rows = sheet.getDataRange().getValues();
  const headers = rows[0];
  const col = {};
  headers.forEach((h, i) => { col[h] = i; });

  // กรองเฉพาะแถวที่มีข้อมูลจริง (ต้องมีคิวผลิตจริง > 0)
  const producedIdx = col['คิวผลิตจริง'];
  const data = rows.slice(1).filter(r => {
    if (!r[0] || !r[1]) return false; // ต้องมี ปี และ เดือน
    if (producedIdx === undefined) return false;
    const val = r[producedIdx];
    return val !== '' && val !== null && Number(val) > 0;
  });

  if (data.length === 0) { Logger.log('ไม่มีข้อมูลรายเดือน'); return; }

  const records = data.map(r => ({
    year:          Number(r[col['ปี']]),
    month:         Number(r[col['เดือน']]),
    order_qty:     col['คิวสั่งผลิต']   !== undefined ? (Number(r[col['คิวสั่งผลิต']])   || null) : null,
    produced:      col['คิวผลิตจริง']    !== undefined ? (Number(r[col['คิวผลิตจริง']])    || null) : null,

    cancel:        col['ค้าง-ยกเลิก']   !== undefined ? (Number(r[col['ค้าง-ยกเลิก']])   || null) : null,
    days:          col['วันผลิต']        !== undefined ? (Number(r[col['วันผลิต']])        || null) : null,
    per_day:       col['เฉลี่ยคิว/วัน'] !== undefined ? (Number(r[col['เฉลี่ยคิว/วัน']]) || null) : null,
    transport:     col['คิวขนส่ง']       !== undefined ? (Number(r[col['คิวขนส่ง']])       || null) : null,
    stock:         col['สต็อคคงเหลือ']  !== undefined ? (Number(r[col['สต็อคคงเหลือ']])  || null) : null,
    // คิวแผ่นกันดิน (ไม่บังคับ) — ส่งเฉพาะเมื่อชีทมีหัวคอลัมน์นี้ · ต้องรัน SQL supabase-panel-production.sql ก่อน
    ...(col['คิวแผ่นกันดิน'] !== undefined ? { panel_produced: Number(r[col['คิวแผ่นกันดิน']]) || null } : {}),
    ...(col['คิวขนส่งแผ่นกันดิน'] !== undefined ? { panel_transport: Number(r[col['คิวขนส่งแผ่นกันดิน']]) || null } : {}),
    raft_order:    col['แพสั่ง']         !== undefined ? (Number(r[col['แพสั่ง']])         || null) : null,
    raft_produced: col['แพผลิต']         !== undefined ? (Number(r[col['แพผลิต']])         || null) : null,
    raft_cancel:   col['แพค้าง']         !== undefined ? (Number(r[col['แพค้าง']])         || null) : null,
    is_sample:     (() => {
      const k = 'ข้อมูลจริง (TRUE=จริง)';
      const v = col[k] !== undefined ? r[col[k]] : true;
      return v === false || v === 'FALSE' ? true : false;
    })(),
  }));

  // ลบข้อมูลปีที่มีใน Sheet ก่อน แล้ว insert ใหม่ทั้งหมด
  const years = [...new Set(records.map(r => r.year))];
  years.forEach(y => deleteFromSupabase('production_monthly', `year=eq.${y}`));
  upsertToSupabase('production_monthly', records, 'year,month');
  Logger.log(`✅ รายเดือน: sync ${records.length} แถว (ลบ+insert ใหม่)`);
}

// ============================================================
// Sync Sheet "คุณภาพ10วัน" → quality_decade
// ============================================================
function syncDecades(ss) {
  const sheet = ss.getSheetByName('คุณภาพ10วัน');
  if (!sheet) { return; }

  const rows = sheet.getDataRange().getValues();
  const data = rows.slice(1).filter(r => r[0] && r[1]);

  if (data.length === 0) return;

  const records = data.map(r => ({
    year:         Number(r[0]),
    sort_order:   Number(r[1]),
    label:        String(r[2]),
    strength:     r[3] !== '' ? Number(r[3]) : null,
    cement_total: r[4] !== '' ? Number(r[4]) : null,
    cement_big:   r[5] !== '' ? Number(r[5]) : null,
    cement_i18:   r[6] !== '' ? Number(r[6]) : null,
    rock34:       r[7] !== '' ? Number(r[7]) : null,
    rock1:        r[8] !== '' ? Number(r[8]) : null,
    sand:         r[9] !== '' ? Number(r[9]) : null,
  }));

  const years = [...new Set(records.map(r => r.year))];
  years.forEach(y => deleteFromSupabase('quality_decade', `year=eq.${y}`));
  upsertToSupabase('quality_decade', records, 'year,sort_order');
  Logger.log(`✅ คุณภาพ10วัน: sync ${records.length} แถว (ลบ+insert ใหม่)`);
}

// ============================================================
// Sync Sheet "สาเหตุค้าง" → cancel_causes
// ============================================================
function syncCauses(ss) {
  const sheet = ss.getSheetByName('สาเหตุค้าง');
  if (!sheet) { Logger.log('ไม่พบ Sheet "สาเหตุค้าง"'); return; }

  const rows = sheet.getDataRange().getValues();
  const data = rows.slice(1).filter(r => r[0] && r[1] !== '');

  if (data.length === 0) return;

  const records = data.map(r => ({
    year:         Number(r[0]),
    month:        Number(r[1]),
    cause_index:  Number(r[2]),
    cause_label:  String(r[3]),
    count:        Number(r[4]) || 0,
  }));

  const years = [...new Set(records.map(r => r.year))];
  years.forEach(y => deleteFromSupabase('cancel_causes', `year=eq.${y}`));
  upsertToSupabase('cancel_causes', records, 'year,month,cause_index');
  Logger.log(`✅ สาเหตุค้าง: sync ${records.length} แถว (ลบ+insert ใหม่)`);
}

// ============================================================
// Helper: ลบ records จาก Supabase ตาม filter
// ============================================================
function deleteFromSupabase(table, filter) {
  const url = `${SUPABASE_URL}/rest/v1/${table}?${filter}`;
  const options = {
    method: 'delete',
    headers: {
      'apikey': SUPABASE_KEY,
      'Authorization': `Bearer ${SUPABASE_KEY}`,
    },
    muteHttpExceptions: true,
  };
  const response = UrlFetchApp.fetch(url, options);
  const code = response.getResponseCode();
  if (code !== 200 && code !== 204) {
    Logger.log(`⚠️ Delete ${table}: ${code}`);
  }
}

// ============================================================
// Helper: truncate damage_items (ลบทุกแถวแน่นอน)
// ============================================================
function truncateDamageItems() {
  var url = SUPABASE_URL + '/rest/v1/damage_items?id=gt.0';
  var res = UrlFetchApp.fetch(url, {
    method: 'delete',
    headers: {
      'apikey': SUPABASE_KEY,
      'Authorization': 'Bearer ' + SUPABASE_KEY,
      'Prefer': 'return=minimal'
    },
    muteHttpExceptions: true
  });
  Logger.log('truncate damage_items: HTTP ' + res.getResponseCode());
  Utilities.sleep(500);
}

// ============================================================
// Helper: insert records เป็น batch (ไม่ใช้ on_conflict=id)
// ============================================================
function insertInBatches(table, records, batchSize) {
  const url = `${SUPABASE_URL}/rest/v1/${table}`;
  for (let i = 0; i < records.length; i += batchSize) {
    const batch = records.slice(i, i + batchSize);
    const res = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      headers: {
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`,
        'Prefer': 'return=minimal',
      },
      payload: JSON.stringify(batch),
      muteHttpExceptions: true,
    });
    const code = res.getResponseCode();
    if (code !== 200 && code !== 201) {
      Logger.log(`❌ insert batch ${i}: HTTP ${code} — ${res.getContentText()}`);
      throw new Error(`Insert error: ${code}`);
    }
    Logger.log(`✅ insert batch ${i}–${Math.min(i+batchSize, records.length)-1}`);
  }
}

// ============================================================
// Helper: upsert records ไปยัง Supabase
// ============================================================
// แถวที่คีย์ซ้ำกันในชุดเดียว (เช่น ปี+เดือน ซ้ำ 2 แถวในชีท) ทำให้ Supabase ปฏิเสธทั้งชุด (error 21000)
// และเพราะลบข้อมูลปีนั้นไปก่อนแล้ว ตารางบนเว็บจะว่างเปล่า -> รวมแถวซ้ำ (ใช้แถวล่างสุด) แล้วแจ้งเตือนว่าซ้ำที่ไหน
var SYNC_WARNINGS = [];
function dedupeByKeys(table, records, onConflict) {
  const keys = onConflict.split(',');
  const map = {}, order = [], dups = {};
  records.forEach(r => {
    const k = keys.map(c => r[c]).join('/');
    if (map[k] !== undefined) dups[k] = (dups[k] || 1) + 1; else order.push(k);
    map[k] = r;
  });
  const dupKeys = Object.keys(dups);
  if (dupKeys.length) {
    const msg = `⚠️ ${table}: แถวซ้ำ (${keys.join('+')}) = ${dupKeys.map(k => k + ' ×' + dups[k]).join(', ')} — ใช้แถวล่างสุด ควรลบแถวซ้ำในชีท`;
    Logger.log(msg);
    SYNC_WARNINGS.push(msg);
  }
  return order.map(k => map[k]);
}

function upsertToSupabase(table, records, onConflict) {
  if (!records || records.length === 0) return;
  records = dedupeByKeys(table, records, onConflict);

  const url = `${SUPABASE_URL}/rest/v1/${table}?on_conflict=${onConflict}`;

  const options = {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'apikey': SUPABASE_KEY,
      'Authorization': `Bearer ${SUPABASE_KEY}`,
      'Prefer': 'resolution=merge-duplicates',
    },
    payload: JSON.stringify(records),
    muteHttpExceptions: true,
  };

  const response = UrlFetchApp.fetch(url, options);
  const code = response.getResponseCode();

  if (code !== 200 && code !== 201) {
    Logger.log(`❌ Error ${table}: ${code} — ${response.getContentText()}`);
    throw new Error(`Supabase error ${code}: ${response.getContentText()}`);
  }
}

// ============================================================
// Auto-sync เมื่อแก้ไข Sheet (trigger onEdit)
// ============================================================
function onEdit(e) {
  const sheetName = e.source.getActiveSheet().getName();
  const validSheets = ['รายเดือน', 'คุณภาพ10วัน', 'สาเหตุค้าง',
    'รับคืนสินค้า-เสียหายหน้างาน บางเลน รหัสREB-ROB',
    'เสียหายในโรงงานบางเลน รหัสID',
    'ยอดขายประจำเดือน'];

  if (!validSheets.includes(sheetName)) return;

  autoFillBillFailCause_(e);   // เลือกสาเหตุ Fail แถวเดียว → แถวอื่นของบิลเดียวกันเติมให้ · รวมช่องประเภทตามบิลที่รวมเลขที่ไว้

  // ห้าม sync ทันที — เดิมแก้ 1 เซลล์ = sync 1 รอบ ทำให้หลายรอบทับกันจนข้อมูลเบิ้ล
  // เปลี่ยนเป็นตั้งเวลาไว้ แก้รวดเดียวหลายเซลล์จะ sync แค่ครั้งเดียวหลังหยุดพิมพ์
  scheduleSync();
}

function syncAll_silent() {
  try {
    const ss = SpreadsheetApp.openById(SS_MAIN_ID);
    SYNC_WARNINGS = [];
    syncMonthly(ss);
    syncDecades(ss);
    syncCauses(ss);
    syncDamageItems(ss);
    syncDamageSales(ss);
    Logger.log('✅ Auto-sync สำเร็จ');
    if (SYNC_WARNINGS.length) { try { ss.toast(SYNC_WARNINGS.join('\n'), '⚠️ Sync: พบแถวซ้ำ', 15); } catch (e) {} }
  } catch(e) {
    Logger.log('❌ Auto-sync error: ' + e.message);
  }
}

// ============================================================
// สร้าง Menu ใน Google Sheet
// ============================================================
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('📊 Sync Dashboard')
    .addItem('🔄 Sync ทันที', 'syncAll')
    .addItem('📥 ดึงยอดจากแดชบอร์ด', 'pullRaftFromDaily')
    .addItem('🔽 ตั้ง Dropdown ประเภท', 'setupTypeDropdowns')
    .addItem('👷 ตั้ง Dropdown ชื่อพนักงาน (เสาร้าว)', 'setupCrackWorkerDropdown')
    .addSeparator()
    .addItem('🔍 ตรวจสุขภาพชีท', 'checkDamageSheets')
    .addItem('🧹 เติมเลขบิลที่เว้นว่าง', 'fillBlankBillRowsREB')
    .addSeparator()
    .addItem('📋 ดู Log', 'showLog')
    .addToUi();

  buildMonthMenu();
}

// รวมคอลัมน์ G (ประเภทเสียหาย) เข้า H (สาเหตุ) — รันครั้งเดียว
function mergeCauseToH() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheetName = 'เสียหายในโรงงานบางเลน รหัสID';
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) { SpreadsheetApp.getUi().alert('ไม่พบ Sheet: ' + sheetName); return; }

  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;

  const colG = 7; // G = ประเภทเสียหาย
  const colH = 8; // H = สาเหตุ

  const gVals = sheet.getRange(2, colG, lastRow - 1, 1).getValues();
  const hVals = sheet.getRange(2, colH, lastRow - 1, 1).getValues();

  const newH = [];
  const clearG = [];

  for (let i = 0; i < gVals.length; i++) {
    const g = String(gVals[i][0] || '').trim();
    const h = String(hVals[i][0] || '').trim();

    if (g && !h) {
      newH.push([g]);   // H ว่าง → ย้าย G มาใส่ H
      clearG.push([i + 2, true]);
    } else if (g && h) {
      newH.push([g + ' — ' + h]);  // ทั้งคู่มี → รวมกัน
      clearG.push([i + 2, true]);
    } else {
      newH.push([h]);   // G ว่าง → เก็บ H เดิม
    }
  }

  sheet.getRange(2, colH, newH.length, 1).setValues(newH);
  clearG.forEach(([row]) => sheet.getRange(row, colG).clearContent());

  SpreadsheetApp.getUi().alert('✅ รวมสาเหตุเข้าคอลัมน์ H เรียบร้อย\nคอลัมน์ G ถูกล้างแล้ว');
}

// ผสานเซลล์คอลัมน์ I ตาม H และใส่ dropdown เฉพาะแถวที่ G = "ผู้รับเหมา"
// ============================================================
// ปิดเงื่อนไขตัวกรองชั่วคราว แล้วคืนค่าเดิมให้ครบ
// ใช้ครอบงานที่แตะโครงสร้างชีท (merge / ซ่อนแถว) ซึ่งทำบนแถวที่ถูกกรองซ่อนไม่ได้
// ============================================================
function withFilterSuspended(sheet, fn) {
  var f = sheet.getFilter();
  if (!f) { fn(); return; }

  var saved = [];
  var lastCol = sheet.getLastColumn();
  for (var c = 1; c <= lastCol; c++) {
    var cr = null;
    try { cr = f.getColumnFilterCriteria(c); } catch (e) {}
    if (cr) { saved.push({ col: c, criteria: cr }); f.removeColumnFilterCriteria(c); }
  }

  try {
    fn();
  } finally {
    var cur = sheet.getFilter();
    if (cur) {
      saved.forEach(function(s) {
        try { cur.setColumnFilterCriteria(s.col, s.criteria); } catch (e) {}
      });
    }
  }
}

function setupContractorColumn(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;

  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
  const colG = headers.indexOf('ประเภทเสียหาย') + 1; // 1-based
  const colH = headers.indexOf('สาเหตุ') + 1;
  const colI = headers.indexOf('ชุดผู้รับเหมา') + 1;
  if (!colG || !colH || !colI) { Logger.log('⚠️ ไม่พบคอลัมน์ที่ต้องการใน ID sheet'); return; }

  const contractorChoices = ['ชุดยกเสาข้างใน','ชุดยกเสาด้านนอก','ชุดเข้าแบบ','ชุดถอดแบบ','ชุดจี้คอนกรีต','คนขับรถ'];
  const rule = SpreadsheetApp.newDataValidation()
    .requireValueInList(contractorChoices, true)
    .setAllowInvalid(true)
    .build();

  // ล้าง dropdown เดิมให้เกลี้ยงก่อนทั้งสองคอลัมน์ ตลอดทั้งชีท (ไม่ใช่แค่ถึง lastRow)
  // ถ้าล้างเฉพาะแถวที่ประเภทไม่ตรง แถวที่อยู่ในกลุ่ม merge จะถูกข้าม ทำให้ dropdown เก่าค้าง
  const maxRows = sheet.getMaxRows();
  const colJ = headers.indexOf('ชื่อพนักงาน') + 1;
  if (colJ > 0) sheet.getRange(2, colJ, maxRows - 1, 1).clearDataValidations();
  sheet.getRange(2, colI, maxRows - 1, 1).clearDataValidations();

  // อ่าน merge ranges ของคอลัมน์ H
  const merges = sheet.getRange(2, colH, lastRow - 1, 1).getMergedRanges();
  const mergedRows = new Set(); // แถวที่อยู่ใน merge range แล้ว

  // ล้าง merge เก่าในคอลัมน์ I ก่อน
  sheet.getRange(2, colI, lastRow - 1, 1).breakApart();

  // อ่านค่าคอลัมน์ G ทั้งหมด
  const gVals = sheet.getRange(2, colG, lastRow - 1, 1).getValues();

  merges.forEach(mr => {
    const startRow = mr.getRow();
    const numRows  = mr.getNumRows();
    const typeVal  = String(sheet.getRange(startRow, colG).getValue() || '').trim();

    // ผสาน I เฉพาะถ้า G = ผู้รับเหมา
    if (/รับเหมา/i.test(typeVal)) {
      if (numRows > 1) {
        sheet.getRange(startRow, colI, numRows, 1).merge();
      }
      sheet.getRange(startRow, colI).setDataValidation(rule);
    }

    for (let r = startRow; r < startRow + numRows; r++) mergedRows.add(r);
  });

  // แถวที่ไม่ได้ merge — ตรวจ G แต่ละแถว
  for (let i = 0; i < gVals.length; i++) {
    const row = i + 2;
    if (mergedRows.has(row)) continue;
    const typeVal = String(gVals[i][0] || '').trim();
    if (/รับเหมา/i.test(typeVal)) {
      sheet.getRange(row, colI).setDataValidation(rule);
    } else {
      sheet.getRange(row, colI).clearDataValidations();
    }
  }

  Logger.log('✅ ID: ตั้ง dropdown + merge ชุดผู้รับเหมาเรียบร้อย');
}

// จัดคอลัมน์ ID: ลบ ชุดคนงาน, ให้ ชุดผู้รับเหมา=I, ชื่อพนักงาน=J
function fixIDColumns() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('เสียหายในโรงงานบางเลน รหัสID');
  if (!sheet) { SpreadsheetApp.getUi().alert('ไม่พบ Sheet ID'); return; }

  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => String(h).trim());

  // ลบคอลัมน์ที่ชื่อ "ชุดคนงาน" ออก (จากขวาไปซ้าย)
  for (let i = headers.length - 1; i >= 0; i--) {
    if (headers[i] === 'ชุดคนงาน') {
      sheet.deleteColumn(i + 1);
      Logger.log(`🗑️ ลบคอลัมน์ "ชุดคนงาน" (col ${i+1})`);
    }
  }

  // อ่าน headers ใหม่
  const h2 = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
  const idxContractor = h2.indexOf('ชุดผู้รับเหมา'); // 0-based
  const idxEmployee   = h2.indexOf('ชื่อพนักงาน');

  // ถ้า ชุดผู้รับเหมา อยู่หลัง ชื่อพนักงาน → สลับตำแหน่ง
  if (idxContractor > idxEmployee && idxContractor >= 0 && idxEmployee >= 0) {
    const lastRow = sheet.getLastRow();
    const colC = idxContractor + 1; // 1-based
    const colE = idxEmployee + 1;

    // copy ข้อมูลสลับกัน
    const cVals = sheet.getRange(1, colC, lastRow, 1).getValues();
    const eVals = sheet.getRange(1, colE, lastRow, 1).getValues();
    sheet.getRange(1, colE, lastRow, 1).setValues(cVals);
    sheet.getRange(1, colC, lastRow, 1).setValues(eVals);
    Logger.log('✅ สลับ ชุดผู้รับเหมา ↔ ชื่อพนักงาน แล้ว');
  }

  SpreadsheetApp.getUi().alert('✅ จัดคอลัมน์เรียบร้อย\nI = ชุดผู้รับเหมา | J = ชื่อพนักงาน');
}

function showLog() {
  SpreadsheetApp.getUi().alert(
    'ดู Log ได้ที่:\nApps Script → View → Logs (Ctrl+Enter)'
  );
}

// ============================================================
// Sync Sheet "รายการเสียหาย" → damage_items
// คอลัมน์ใน Sheet: ปี | เดือน | รหัส | ลูกค้า | ประเภท | สาเหตุ | มูลค่า(บาท)
// รหัส: REB = รับคืนสินค้า, ROB = เสียหายหน้างาน, ID = เสียหายในโรงงาน
// ============================================================
// Helper: แปลงชื่อเดือนไทย → เลขเดือน 1-12
// ============================================================
function parseThaiMonthYear(text) {
  const MONTHS = {
    'มกราคม':1,'กุมภาพันธ์':2,'มีนาคม':3,'เมษายน':4,
    'พฤษภาคม':5,'มิถุนายน':6,'กรกฎาคม':7,'สิงหาคม':8,
    'กันยายน':9,'ตุลาคม':10,'พฤศจิกายน':11,'ธันวาคม':12
  };
  const s = String(text).trim();
  for (const [name, num] of Object.entries(MONTHS)) {
    if (s.includes(name)) {
      const yearMatch = s.match(/\d{4}/);
      const year = yearMatch ? Number(yearMatch[0]) : null;
      return { month: num, year };
    }
  }
  return null;
}

// Helper: แปลงตัวเลขที่อาจมี comma เช่น "11,730,756.37" → number
function toNum(val) {
  if (val === null || val === undefined || val === '') return 0;
  if (typeof val === 'number') return val;
  return Number(String(val).replace(/,/g, '')) || 0;
}

// Helper: แปลง วันที่ "7/4/69" หรือ Date object → { month, year (พ.ศ.) }
function parseDateCell(val) {
  if (!val) return null;
  // ถ้าเป็น Date object จาก Google Sheet
  if (val instanceof Date) {
    const m = val.getMonth() + 1;
    const y = val.getFullYear() + 543; // ค.ศ. → พ.ศ.
    return { month: m, year: y };
  }
  // ถ้าเป็น string เช่น "7/4/69"
  const s = String(val).trim();
  const parts = s.split('/');
  if (parts.length === 3) {
    const m = Number(parts[1]);
    let y = Number(parts[2]);
    if (y < 100) y += 2500; // 69 → 2569
    return { month: m, year: y };
  }
  return null;
}

// ============================================================
// Sync Sheet "รับคืนสินค้า-เสียหายหน้างาน บางเลน รหัสREB-ROB"
// และ "เสียหายในโรงงานบางเลน รหัสID" → damage_items
// ============================================================
// อ่านค่าจากชีทโดยกระจายค่าของเซลล์ที่ merge ไว้ให้ครบทุกแถว/คอลัมน์ในกลุ่ม
// (Sheets คืนค่าให้เฉพาะเซลล์ซ้ายบนของ merge ที่เหลือเป็นค่าว่าง)
// skipHeaders = ชื่อหัวคอลัมน์ที่ "ห้าม" กระจายค่า merge
// สำคัญมากสำหรับคอลัมน์ยอดเงิน/จำนวน: เซลล์ที่ merge ไว้คือค่าเดียวของทั้งกลุ่ม
// ถ้ากระจายลงทุกแถวจะกลายเป็นนับซ้ำตามจำนวนแถวที่ merge
function readValuesExpandingMerges(sheet, skipHeaders) {
  const values = sheet.getDataRange().getValues();
  if (!values.length) return values;

  const skip = {};
  if (skipHeaders && skipHeaders.length) {
    const headers = values[0].map(function(h) { return String(h).trim(); });
    skipHeaders.forEach(function(name) {
      const i = headers.indexOf(name);
      if (i >= 0) skip[i + 1] = true;      // เก็บเป็นเลขคอลัมน์ฐาน 1
    });
  }

  sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn())
    .getMergedRanges().forEach(function(m) {
      const r0 = m.getRow(), c0 = m.getColumn();
      const v = values[r0 - 1][c0 - 1];
      for (let r = r0; r < r0 + m.getNumRows(); r++) {
        for (let c = c0; c < c0 + m.getNumColumns(); c++) {
          if (skip[c]) continue;
          if (values[r - 1] !== undefined) values[r - 1][c - 1] = v;
        }
      }
    });
  return values;
}

// คอลัมน์ที่เป็นตัวเลขต่อแถว — ห้ามกระจายค่า merge
var NO_MERGE_SPREAD = ['ยอดเงินสุทธิ', 'จำนวน/คัน', 'หักเงินผู้รับเหมา'];

function syncDamageItems(ss) {
  const records = [];

  // --- Sheet 1: REB-ROB ---
  // คอลัมน์: เดือน/ปี | เลขที่ใบรับคืน | รายการสินค้า | จำนวน/คัน | ยอดเงินสุทธิ | ประเภท | สาเหตุ... | ชื่อลูกค้า
  const sheetRR = ss.getSheetByName('รับคืนสินค้า-เสียหายหน้างาน บางเลน รหัสREB-ROB');
  if (!sheetRR) {
    Logger.log('⚠️ ไม่พบ Sheet REB-ROB');
  } else {
    const rows = readValuesExpandingMerges(sheetRR, NO_MERGE_SPREAD);
    const headers = rows[0].map(h => String(h).trim());
    // หา index คอลัมน์
    const ci = {};
    headers.forEach((h, i) => { ci[h] = i; });

    // คอลัมน์อาจใช้ชื่อต่างกัน — map อัตโนมัติ
    const colMonthYear      = ci['เดือน/ปี']        ?? 0;
    const colBillNo         = ci['เลขที่ใบรับคืน']  ?? 1;
    const colProduct        = ci['รายการสินค้า']    ?? 2;
    const colQty            = ci['จำนวน/คัน']       ?? 3;
    const colAmount         = ci['ยอดเงินสุทธิ']    ?? 4;
    const colType           = ci['ประเภท']           ?? 5;
    const colCause          = headers.findIndex(h => h.includes('สาเหตุ'));  // G
    const colCustomer       = ci['ชื่อลูกค้า']       ?? 7;
    const colContractor     = ci['ชุดผู้รับเหมา']    ?? -1;
    const colEmployee       = ci['ชื่อพนักงาน']      ?? -1;

    let lastYM           = null;
    let lastBillNo       = '';
    let lastCode         = 'REB';
    let lastCustomer     = null;
    let lastCause        = null;
    let lastType         = null;
    let lastContractor   = null;
    let lastEmployee     = null;

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];

      const billCell = String(r[colBillNo] || '').trim();
      if (billCell) {
        lastBillNo = billCell;

        // ดึง code_type จากเลขที่บิล
        const codeMatch = billCell.match(/^(REB|ROB)/i);
        lastCode = codeMatch ? codeMatch[1].toUpperCase() : 'REB';

        // ดึง ปี/เดือน จากเลขที่บิล เช่น REB6904-0001 → 69=ปี 04=เดือน
        const ymFromBill = billCell.match(/(?:REB|ROB)(\d{2})(\d{2})-/i);
        if (ymFromBill) {
          lastYM = { year: Number('25' + ymFromBill[1]), month: Number(ymFromBill[2]) };
        }

        lastCustomer   = String(r[colCustomer]   || '').trim() || null;
        lastType       = String(r[colType]        || '').trim() || null;
        lastCause      = colCause >= 0 ? (String(r[colCause] || '').trim() || null) : null;
        lastContractor = colContractor >= 0 ? (String(r[colContractor] || '').trim() || null) : null;
        lastEmployee   = colEmployee >= 0 ? (String(r[colEmployee] || '').trim() || null) : null;
      }

      if (!lastYM || !lastBillNo) continue;

      const amount = toNum(r[colAmount]);
      if (amount === 0) continue;

      records.push({
        year:             lastYM.year,
        month:            lastYM.month,
        code_type:        lastCode,
        damage_group:     'รับคืน-เสียหายหน้างาน',
        customer_name:    lastCustomer,
        cause:            lastType || lastCause,
        reason:           lastCause,
        amount:           amount,
        bill_no:          lastBillNo,
        product_name:     String(r[colProduct] || '').trim() || null,
        qty:              toNum(r[colQty]) || null,
        contractor_team:  lastContractor,
        employee_name:    lastEmployee,
      });
    }
    Logger.log(`REB-ROB: อ่านได้ ${records.length} แถว`);
  }

  // --- Sheet 2: ID ---
  // คอลัมน์: วันที่ | เลขที่บิล | รายการสินค้า | จำนวน/คัน | ยอดเงินสุทธิ | หักเงินผู้รับเหมา | ประเภทเสียหาย | สาเหตุ
  const countBefore = records.length;
  const sheetID = ss.getSheetByName('เสียหายในโรงงานบางเลน รหัสID');
  if (!sheetID) {
    Logger.log('⚠️ ไม่พบ Sheet ID');
  } else {
    const rows = readValuesExpandingMerges(sheetID, NO_MERGE_SPREAD);
    const headers = rows[0].map(h => String(h).trim());
    const ci = {};
    headers.forEach((h, i) => { ci[h] = i; });

    const colBillNo      = ci['เลขที่บิล']         ?? 0;
    const colProductID   = ci['รายการสินค้า']      ?? 2;
    const colQtyID       = ci['จำนวน/คัน']         ?? 3;
    const colAmount      = ci['ยอดเงินสุทธิ']      ?? 3;
    const colType        = ci['ประเภทเสียหาย']     ?? 5;
    const colCause       = ci['สาเหตุ']            ?? 6;
    const colContractorID = ci['ชุดผู้รับเหมา']   ?? -1;
    const colEmployeeID   = ci['ชื่อพนักงาน']      ?? -1;

    let lastYM = null; // carry forward year/month

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];

      // ดึง ปี/เดือน จากเลขที่บิลก่อน (น่าเชื่อถือกว่า date cell)
      // รูปแบบ: ID2-6904-001 → 69=ปี, 04=เดือน
      const bill = String(r[colBillNo] || '').trim();
      if (bill) {
        const m = bill.match(/ID\d*-(\d{2})(\d{2})-/i);
        if (m) {
          lastYM = { year: Number('25' + m[1]), month: Number(m[2]) };
        }
      }

      if (!lastYM) continue;

      const amount = toNum(r[colAmount]);
      // รับทั้ง + และ - (บางแถวเป็นการปรับปรุง)
      if (amount === 0) continue;

      const typeVal = String(r[colType] || '').trim() || null;
      const cause   = String(r[colCause] || '').trim() || null;

      const contractorID = colContractorID >= 0 ? (String(r[colContractorID] || '').trim() || null) : null;
      const employeeID   = colEmployeeID   >= 0 ? (String(r[colEmployeeID]   || '').trim() || null) : null;

      records.push({
        year:             lastYM.year,
        month:            lastYM.month,
        code_type:        'ID',
        damage_group:     'เสียหายในโรงงาน',
        customer_name:    null,
        cause:            typeVal || cause,
        reason:           cause,
        amount:           amount,
        bill_no:          bill || null,
        product_name:     String(r[colProductID] || '').trim() || null,
        qty:              toNum(r[colQtyID]) || null,
        contractor_team:  contractorID,
        employee_name:    employeeID,
      });
    }
    Logger.log(`ID: อ่านได้ ${records.length - countBefore} แถว`);
  }

  if (records.length === 0) { Logger.log('damage_items: ไม่มีข้อมูล'); return; }

  // ลบทั้งหมดก่อน แล้ว insert ใหม่
  truncateVerified('damage_items');
  insertInBatches('damage_items', records, 200);
  Logger.log(`✅ damage_items: sync รวม ${records.length} แถว`);
}

// ============================================================
// เพิ่มคอลัมน์ ชุดผู้รับเหมา และ ชื่อพนักงาน ในชีทเสียหาย (ถ้ายังไม่มี)
// รันครั้งเดียวจาก Menu หรือ Script Editor
// ============================================================
function addPersonnelColumns(ss) {
  if (!ss) ss = SpreadsheetApp.openById(SS_MAIN_ID);

  // REB-ROB: เฉพาะชื่อพนักงาน (blowcount) ลบ ชุดผู้รับเหมา ออกถ้ามี
  const sheetRR = ss.getSheetByName('รับคืนสินค้า-เสียหายหน้างาน บางเลน รหัสREB-ROB');
  if (sheetRR) {
    const headersRR = sheetRR.getRange(1, 1, 1, sheetRR.getLastColumn()).getValues()[0].map(h => String(h).trim());
    // ลบคอลัมน์ ชุดผู้รับเหมา ออก (ถ้ามี) — ต้องลบจากขวาไปซ้าย
    for (let i = headersRR.length - 1; i >= 0; i--) {
      if (headersRR[i] === 'ชุดผู้รับเหมา') {
        sheetRR.deleteColumn(i + 1);
        Logger.log('🗑️ REB-ROB: ลบคอลัมน์ "ชุดผู้รับเหมา" ออกแล้ว');
      }
    }
    // เพิ่ม ชื่อพนักงาน ถ้ายังไม่มี
    const headersRR2 = sheetRR.getRange(1, 1, 1, sheetRR.getLastColumn()).getValues()[0].map(h => String(h).trim());
    if (!headersRR2.includes('ชื่อพนักงาน')) {
      sheetRR.getRange(1, sheetRR.getLastColumn() + 1).setValue('ชื่อพนักงาน');
      Logger.log('✅ REB-ROB: เพิ่มคอลัมน์ "ชื่อพนักงาน"');
    }
  }

  // ID: ชุดผู้รับเหมา (I) + ชื่อพนักงาน (J)
  const sheetID = ss.getSheetByName('เสียหายในโรงงานบางเลน รหัสID');
  if (sheetID) {
    let headersID = sheetID.getRange(1, 1, 1, sheetID.getLastColumn()).getValues()[0].map(h => String(h).trim());
    let nextColID = sheetID.getLastColumn() + 1;

    if (!headersID.includes('ชุดผู้รับเหมา')) {
      sheetID.getRange(1, nextColID).setValue('ชุดผู้รับเหมา');
      Logger.log('✅ ID: เพิ่มคอลัมน์ "ชุดผู้รับเหมา"');
      nextColID++;
      headersID = sheetID.getRange(1, 1, 1, sheetID.getLastColumn()).getValues()[0].map(h => String(h).trim());
    }
    if (!headersID.includes('ชื่อพนักงาน')) {
      sheetID.getRange(1, nextColID).setValue('ชื่อพนักงาน');
      Logger.log('✅ ID: เพิ่มคอลัมน์ "ชื่อพนักงาน"');
    }

    // dropdown ชุดผู้รับเหมา เฉพาะแถวที่ G = ผู้รับเหมา
    // ต้องปิดตัวกรองชั่วคราว — Sheets ผสานเซลล์บนแถวที่ถูกกรองซ่อนไว้ไม่ได้
    withFilterSuspended(sheetID, function() { setupContractorColumn(sheetID); });
  }
}

// ============================================================
// Sync Sheet "ยอดขายประจำเดือน" → damage_sales
// คอลัมน์: เดือน/ปี | ยอดขาย/บาท | ยอดขายแผ่นกันดิน/บาท (คอลัมน์ C — ไม่บังคับ)
// (เดือน/ปี เป็นชื่อเดือนไทย เช่น "เมษายน 2569")
// ส่ง panel_sales เฉพาะเมื่อชีทมีหัวคอลัมน์ C — ต้องรัน SQL supabase-damage-panel-sales.sql ก่อน ไม่งั้นทั้งชุดบันทึกไม่ผ่าน
// ============================================================
function syncDamageSales(ss) {
  const sheet = ss.getSheetByName('ยอดขายประจำเดือน');
  if (!sheet) { Logger.log('⚠️ ไม่พบ Sheet "ยอดขายประจำเดือน"'); return; }

  const rows = sheet.getDataRange().getValues();
  if (rows.length < 2) return;

  const hasPanelCol = String(rows[0][2] || '').trim() !== '';
  const records = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const ym = parseThaiMonthYear(r[0]);
    if (!ym) continue;
    const sales = toNum(r[1]);
    const panel = hasPanelCol ? toNum(r[2]) : 0;
    if (sales === 0 && panel === 0) continue;
    const rec = { year: ym.year, month: ym.month, sales };
    if (hasPanelCol) rec.panel_sales = panel;
    records.push(rec);
  }

  if (records.length === 0) { Logger.log('damage_sales: ไม่มีข้อมูล'); return; }

  const years = [...new Set(records.map(r => r.year))];
  years.forEach(y => deleteFromSupabase('damage_sales', `year=eq.${y}`));
  upsertToSupabase('damage_sales', records, 'year,month');
  Logger.log(`✅ damage_sales: sync ${records.length} แถว`);
}

// ============================================================
// สร้าง 3 Tab เสียหายใน Spreadsheet การผลิต (รันครั้งเดียว)
// เลือก setupDamageDetailSheets → Run
// ============================================================
function setupDamageDetailSheets() {
  const ss = SpreadsheetApp.openById(SS_MAIN_ID);

  // ลบ Sheet เก่าที่ชื่อผิด (ถ้ามี)
  ['รายการเสียหาย','ยอดขาย-รายเดือน'].forEach(name => {
    const old = ss.getSheetByName(name);
    if (old) ss.deleteSheet(old);
  });

  function mk(name, headers, sampleRows, color) {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    else sh.clearContents();
    sh.getRange(1, 1, 1, headers.length).setValues([headers])
      .setBackground(color).setFontColor('#fff').setFontWeight('bold')
      .setHorizontalAlignment('center');
    if (sampleRows.length) {
      sh.getRange(2, 1, sampleRows.length, headers.length).setValues(sampleRows);
    }
    sh.setFrozenRows(1);
    sh.autoResizeColumns(1, headers.length);
    Logger.log('✅ สร้าง Sheet: ' + name);
  }

  // Tab 1: ยอดขายประจำเดือน
  mk('ยอดขายประจำเดือน',
    ['เดือน/ปี', 'ยอดขาย/บาท'],
    [
      ['มกราคม 2569', 17345153.30],
      ['กุมภาพันธ์ 2569', 19459745.47],
      ['มีนาคม 2569', 21730581.59],
      ['เมษายน 2569', 11730756.37],
      ['พฤษภาคม 2569', 17601538.50],
    ],
    '#38761d'
  );

  // Tab 2: REB-ROB
  mk('รับคืนสินค้า-เสียหายหน้างาน บางเลน รหัสREB-ROB',
    ['เดือน/ปี','เลขที่ใบรับคืน','รายการสินค้า','จำนวน/คัน','ยอดเงินสุทธิ','ประเภท','สาเหตุ/รูปคืน-เสียหน้างาน','ชื่อลูกค้า','หน่วยงานของลูกค้า'],
    [
      ['เมษายน 2569','REB6904-0001','เสาเข็ม I-0.26x9.00 เมตร',1,3500,'เสาร้าวในกอง/ขนส่ง/ปีกแตก','','บจก.ตัวอย่าง','บางเลน'],
      ['เมษายน 2569','ROB6904-0001','เสาเข็ม I-0.22x7.00 เมตร',2,5040,'เสาเข็ม Fail','','คุณตัวอย่าง','อยุธยา'],
    ],
    '#b45f06'
  );

  // Tab 3: ID — คอลัมน์ A = เดือน/ปี (สูตรอัตโนมัติ), B = เลขที่บิล
  const shID = (()=>{
    const name = 'เสียหายในโรงงานบางเลน รหัสID';
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    else sh.clearContents();

    const headers = ['เดือน/ปี','เลขที่บิล','รายการสินค้า','จำนวน/คัน','ยอดเงินสุทธิ','หักเงินผู้รับเหมา','ประเภทเสียหาย','สาเหตุ'];
    sh.getRange(1,1,1,headers.length).setValues([headers])
      .setBackground('#1155cc').setFontColor('#fff').setFontWeight('bold').setHorizontalAlignment('center');

    // ข้อมูลตัวอย่างแถว 2
    sh.getRange(2,2,1,7).setValues([['ID2-6904-001','เสาเข็ม I-0.18x7.00 เมตร',1,1861.80,'','อื่นๆ','ปรับปรุงสินค้า']]);

    // สูตร เดือน/ปี ใน A2:A500 — ดึงจากเลขที่บิล (คอลัมน์ B)
    const formulas = [];
    for(let row=2;row<=500;row++){
      formulas.push(['=IFERROR(IF(B'+row+'="","",CHOOSE(VALUE(MID(REGEXEXTRACT(B'+row+',"\\d{4}"),3,2)),"มกราคม","กุมภาพันธ์","มีนาคม","เมษายน","พฤษภาคม","มิถุนายน","กรกฎาคม","สิงหาคม","กันยายน","ตุลาคม","พฤศจิกายน","ธันวาคม")&" 25"&LEFT(REGEXEXTRACT(B'+row+',"\\d{4}"),2)),"")']);
    }
    sh.getRange(2,1,499,1).setFormulas(formulas);

    sh.setFrozenRows(1);
    sh.autoResizeColumns(1,headers.length);
    Logger.log('✅ สร้าง Sheet: ' + name);
    return sh;
  })();

  // Tab 2 REB-ROB: เพิ่มสูตร เดือน/ปี อัตโนมัติใน col A (ดึงจาก col B = เลขที่ใบรับคืน)
  const shRR = ss.getSheetByName('รับคืนสินค้า-เสียหายหน้างาน บางเลน รหัสREB-ROB');
  if (shRR) {
    const fmlsRR = [];
    for(let row=2;row<=500;row++){
      fmlsRR.push(['=IFERROR(IF(B'+row+'="","",CHOOSE(VALUE(MID(REGEXEXTRACT(B'+row+',"\\d{4}"),3,2)),"มกราคม","กุมภาพันธ์","มีนาคม","เมษายน","พฤษภาคม","มิถุนายน","กรกฎาคม","สิงหาคม","กันยายน","ตุลาคม","พฤศจิกายน","ธันวาคม")&" 25"&LEFT(REGEXEXTRACT(B'+row+',"\\d{4}"),2)),"")']);
    }
    shRR.getRange(2,1,499,1).setFormulas(fmlsRR);
    Logger.log('✅ ใส่สูตร เดือน/ปี ใน REB-ROB Sheet');
  }

  try {
    SpreadsheetApp.getUi().alert('✅ สร้าง Sheets สำเร็จ!\nคอลัมน์ A "เดือน/ปี" คำนวณจากเลขที่บิลอัตโนมัติ');
  } catch(e) {
    Logger.log('✅ setupDamageDetailSheets สำเร็จ');
  }
}

// ============================================================
// sync งานรอผลิต → Supabase pending_work
// ============================================================
function syncPendingWork(ss) {
  var sheet = ss.getSheetByName('งานรอผลิต');
  if (!sheet) { Logger.log('⚠️ ไม่พบ Sheet "งานรอผลิต" — ข้าม'); return; }

  var rows = sheet.getDataRange().getValues();
  if (rows.length < 2) { Logger.log('⚠️ งานรอผลิต: ไม่มีข้อมูล'); return; }

  var data = rows.slice(1).filter(function(r){ return r[0] && r[1] !== ''; }).map(function(r) {
    var d = r[0];
    var dateStr = d instanceof Date
      ? Utilities.formatDate(d, 'Asia/Bangkok', 'yyyy-MM-dd')
      : String(d).slice(0, 10);
    return { updated_date: dateStr, value_m3: Number(r[1]) || null };
  });

  deleteFromSupabase('pending_work', 'id=gte.1');
  if (data.length > 0) insertInBatches('pending_work', data, 200);
  Logger.log('✅ pending_work: ' + data.length + ' แถว');
}

// ============================================================
// เมนู 📅 เลือกเดือน — กรองแถวในชีทที่เปิดอยู่
// รองรับ 2 รูปแบบคอลัมน์ A:
//   แบบ A: A = ปี (2568) และ B = เดือน (1-12)   → แท็บ รายเดือน
//   แบบ B: A = "มกราคม 2568"                     → แท็บ REB-ROB / ID
// แถวที่ A ว่าง = ใช้เดือนของแถวก่อนหน้า
// ไม่เกี่ยวข้องกับส่วน Sync ใดๆ
// ============================================================

var MONTH_MENU_TH = ['','มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน',
                     'กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];

// อ่านคีย์เดือน "2568-01" ของทุกแถว
function readMonthKeys(sh) {
  var n = sh.getLastRow() - 1;
  if (n < 1) return [];
  var vals = sh.getRange(2, 1, n, 2).getValues();
  var keys = [], last = '';
  for (var i = 0; i < n; i++) {
    var a = vals[i][0], b = vals[i][1], key = '';

    if (typeof a === 'number' && typeof b === 'number' && a > 2400 && b >= 1 && b <= 12) {
      key = a + '-' + (b < 10 ? '0' + b : b);
    } else if (a) {
      var parsed = parseThaiMonthYear(a);
      if (parsed && parsed.year && parsed.month) {
        key = parsed.year + '-' + (parsed.month < 10 ? '0' + parsed.month : parsed.month);
      }
    }

    if (key) last = key;
    keys.push(last);
  }
  return keys;
}

function fmtMonthKey(key) {
  var p = key.split('-');
  return MONTH_MENU_TH[parseInt(p[1], 10)] + ' ' + p[0];
}

function buildMonthMenu() {
  var ui = SpreadsheetApp.getUi();
  var menu = ui.createMenu('📅 เลือกเดือน');
  var sh = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();

  if (sh && sh.getLastRow() > 1) {
    var seen = {};
    readMonthKeys(sh).forEach(function(k) { if (k) seen[k] = true; });
    Object.keys(seen).sort().reverse().forEach(function(k) {
      var p = k.split('-');
      menu.addItem(fmtMonthKey(k), 'showM_' + p[0] + '_' + p[1]);
    });
  }

  menu.addSeparator();
  menu.addItem('✅ แสดงทั้งหมด', 'monthShowAll');
  menu.addItem('🔒 แค่เดือนล่าสุด', 'monthShowLatest');
  menu.addToUi();
}

// ============================================================
// กรองเดือนผ่าน "ตัวกรอง" ของ Google Sheets เอง (ไม่ใช่ซ่อนแถวตรงๆ)
// เพื่อให้กรองซ้อนกับคอลัมน์อื่นได้ เช่น เดือน + ประเภทเสียหาย
// และไม่ไปปลดแถวที่ตัวกรองอื่นซ่อนไว้
// ============================================================

// คืนตัวกรองของชีท ถ้ายังไม่มีหรือครอบไม่ครบข้อมูล จะสร้างใหม่ให้ครอบทั้งตาราง
function getOrCreateFilter(sh) {
  var f = sh.getFilter();
  if (f) {
    var rg = f.getRange();
    var coversAll = rg.getRow() === 1
      && rg.getLastRow() >= sh.getLastRow()
      && rg.getLastColumn() >= sh.getLastColumn();
    if (coversAll) return f;
    f.remove();   // ครอบไม่ครบทุกแถว → สร้างใหม่
  }
  return sh.getDataRange().createFilter();
}

// ชีทนี้เก็บเดือนแบบไหน
//   'yearmonth' = คอลัมน์ A ปี + B เดือน (ตัวเลข)
//   'thaimonth' = คอลัมน์ A เป็น "สิงหาคม 2569"
function detectMonthFormat(sh) {
  var n = Math.min(sh.getLastRow() - 1, 50);
  if (n < 1) return 'thaimonth';
  var v = sh.getRange(2, 1, n, 2).getValues();
  for (var i = 0; i < v.length; i++) {
    if (typeof v[i][0] === 'number' && typeof v[i][1] === 'number'
        && v[i][0] > 2400 && v[i][1] >= 1 && v[i][1] <= 12) return 'yearmonth';
  }
  return 'thaimonth';
}

function filterMonthKey(key) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  if (!sh || sh.getLastRow() <= 1) return;

  sh.showRows(2, sh.getLastRow() - 1);   // ล้างการซ่อนแถวแบบเก่าที่อาจค้างอยู่
  var f = getOrCreateFilter(sh);
  var p = key.split('-'), year = Number(p[0]), month = Number(p[1]);

  if (detectMonthFormat(sh) === 'yearmonth') {
    f.setColumnFilterCriteria(1, SpreadsheetApp.newFilterCriteria().whenNumberEqualTo(year).build());
    f.setColumnFilterCriteria(2, SpreadsheetApp.newFilterCriteria().whenNumberEqualTo(month).build());
  } else {
    // Sheets ไม่รองรับ setVisibleValues → ต้องระบุกลับด้านเป็น "ค่าที่ให้ซ่อน"
    // เว้นค่าว่างไว้ไม่ซ่อน เพื่อให้แถวที่คอลัมน์ A ว่าง (เซลล์ merge / แถวต่อเนื่อง) ยังแสดงอยู่
    var label = MONTH_MENU_TH[month] + ' ' + year;
    var colA = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
    var seen = {}, hidden = [];
    colA.forEach(function(r) {
      var v = (r[0] === null || r[0] === undefined) ? '' : String(r[0]).trim();
      if (v === '' || v === label) return;
      if (!seen[v]) { seen[v] = true; hidden.push(v); }
    });
    f.setColumnFilterCriteria(1, SpreadsheetApp.newFilterCriteria().setHiddenValues(hidden).build());
    f.removeColumnFilterCriteria(2);
  }
}

// ล้างเฉพาะเงื่อนไขของคอลัมน์เดือน — ตัวกรองคอลัมน์อื่น (เช่น ประเภทเสียหาย) ยังอยู่ครบ
function monthShowAll() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  if (!sh || sh.getLastRow() <= 1) return;
  sh.showRows(2, sh.getLastRow() - 1);
  var f = sh.getFilter();
  if (!f) return;
  f.removeColumnFilterCriteria(1);
  if (detectMonthFormat(sh) === 'yearmonth') f.removeColumnFilterCriteria(2);
}

function monthShowLatest() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  if (!sh || sh.getLastRow() <= 1) return;
  var latest = '';
  readMonthKeys(sh).forEach(function(k) { if (k && k > latest) latest = k; });
  if (!latest) { SpreadsheetApp.getUi().alert('ไม่พบข้อมูลเดือนในคอลัมน์ A'); return; }
  filterMonthKey(latest);
  SpreadsheetApp.getUi().alert('✅ แสดงเฉพาะ ' + fmtMonthKey(latest)
    + '\n\nใช้ตัวกรองของ Sheets แล้ว — กรองคอลัมน์อื่นซ้อนได้เลย');
}

 function showM_2565_01(){filterMonthKey('2565-01');} function showM_2565_02(){filterMonthKey('2565-02');} function showM_2565_03(){filterMonthKey('2565-03');} function showM_2565_04(){filterMonthKey('2565-04');} function showM_2565_05(){filterMonthKey('2565-05');} function showM_2565_06(){filterMonthKey('2565-06');} function showM_2565_07(){filterMonthKey('2565-07');} function showM_2565_08(){filterMonthKey('2565-08');} function showM_2565_09(){filterMonthKey('2565-09');} function showM_2565_10(){filterMonthKey('2565-10');} function showM_2565_11(){filterMonthKey('2565-11');} function showM_2565_12(){filterMonthKey('2565-12');}
 function showM_2566_01(){filterMonthKey('2566-01');} function showM_2566_02(){filterMonthKey('2566-02');} function showM_2566_03(){filterMonthKey('2566-03');} function showM_2566_04(){filterMonthKey('2566-04');} function showM_2566_05(){filterMonthKey('2566-05');} function showM_2566_06(){filterMonthKey('2566-06');} function showM_2566_07(){filterMonthKey('2566-07');} function showM_2566_08(){filterMonthKey('2566-08');} function showM_2566_09(){filterMonthKey('2566-09');} function showM_2566_10(){filterMonthKey('2566-10');} function showM_2566_11(){filterMonthKey('2566-11');} function showM_2566_12(){filterMonthKey('2566-12');}
 function showM_2567_01(){filterMonthKey('2567-01');} function showM_2567_02(){filterMonthKey('2567-02');} function showM_2567_03(){filterMonthKey('2567-03');} function showM_2567_04(){filterMonthKey('2567-04');} function showM_2567_05(){filterMonthKey('2567-05');} function showM_2567_06(){filterMonthKey('2567-06');} function showM_2567_07(){filterMonthKey('2567-07');} function showM_2567_08(){filterMonthKey('2567-08');} function showM_2567_09(){filterMonthKey('2567-09');} function showM_2567_10(){filterMonthKey('2567-10');} function showM_2567_11(){filterMonthKey('2567-11');} function showM_2567_12(){filterMonthKey('2567-12');}
 function showM_2568_01(){filterMonthKey('2568-01');} function showM_2568_02(){filterMonthKey('2568-02');} function showM_2568_03(){filterMonthKey('2568-03');} function showM_2568_04(){filterMonthKey('2568-04');} function showM_2568_05(){filterMonthKey('2568-05');} function showM_2568_06(){filterMonthKey('2568-06');} function showM_2568_07(){filterMonthKey('2568-07');} function showM_2568_08(){filterMonthKey('2568-08');} function showM_2568_09(){filterMonthKey('2568-09');} function showM_2568_10(){filterMonthKey('2568-10');} function showM_2568_11(){filterMonthKey('2568-11');} function showM_2568_12(){filterMonthKey('2568-12');}
 function showM_2569_01(){filterMonthKey('2569-01');} function showM_2569_02(){filterMonthKey('2569-02');} function showM_2569_03(){filterMonthKey('2569-03');} function showM_2569_04(){filterMonthKey('2569-04');} function showM_2569_05(){filterMonthKey('2569-05');} function showM_2569_06(){filterMonthKey('2569-06');} function showM_2569_07(){filterMonthKey('2569-07');} function showM_2569_08(){filterMonthKey('2569-08');} function showM_2569_09(){filterMonthKey('2569-09');} function showM_2569_10(){filterMonthKey('2569-10');} function showM_2569_11(){filterMonthKey('2569-11');} function showM_2569_12(){filterMonthKey('2569-12');}
 function showM_2570_01(){filterMonthKey('2570-01');} function showM_2570_02(){filterMonthKey('2570-02');} function showM_2570_03(){filterMonthKey('2570-03');} function showM_2570_04(){filterMonthKey('2570-04');} function showM_2570_05(){filterMonthKey('2570-05');} function showM_2570_06(){filterMonthKey('2570-06');} function showM_2570_07(){filterMonthKey('2570-07');} function showM_2570_08(){filterMonthKey('2570-08');} function showM_2570_09(){filterMonthKey('2570-09');} function showM_2570_10(){filterMonthKey('2570-10');} function showM_2570_11(){filterMonthKey('2570-11');} function showM_2570_12(){filterMonthKey('2570-12');}
 function showM_2571_01(){filterMonthKey('2571-01');} function showM_2571_02(){filterMonthKey('2571-02');} function showM_2571_03(){filterMonthKey('2571-03');} function showM_2571_04(){filterMonthKey('2571-04');} function showM_2571_05(){filterMonthKey('2571-05');} function showM_2571_06(){filterMonthKey('2571-06');} function showM_2571_07(){filterMonthKey('2571-07');} function showM_2571_08(){filterMonthKey('2571-08');} function showM_2571_09(){filterMonthKey('2571-09');} function showM_2571_10(){filterMonthKey('2571-10');} function showM_2571_11(){filterMonthKey('2571-11');} function showM_2571_12(){filterMonthKey('2571-12');}
 function showM_2572_01(){filterMonthKey('2572-01');} function showM_2572_02(){filterMonthKey('2572-02');} function showM_2572_03(){filterMonthKey('2572-03');} function showM_2572_04(){filterMonthKey('2572-04');} function showM_2572_05(){filterMonthKey('2572-05');} function showM_2572_06(){filterMonthKey('2572-06');} function showM_2572_07(){filterMonthKey('2572-07');} function showM_2572_08(){filterMonthKey('2572-08');} function showM_2572_09(){filterMonthKey('2572-09');} function showM_2572_10(){filterMonthKey('2572-10');} function showM_2572_11(){filterMonthKey('2572-11');} function showM_2572_12(){filterMonthKey('2572-12');}

// ============================================================
// ทำคอลัมน์ "ประเภท" เป็น Dropdown — กันพิมพ์ผิด/พิมพ์ไม่ตรงกัน
// รันจากเมนู 📊 Sync Dashboard → 🔽 ตั้ง Dropdown ประเภท
// ============================================================

// ประเภทของชีท REB-ROB (รับคืน-เสียหายหน้างาน)
var TYPES_REB_ROB = [
  'รับคืนสินค้าใช้ได้',
  'เสาเข็ม Fail',
  'เสาร้าวในกอง/จากขนส่ง/ปีกแตก',
  'ปั้นจั่นลากหัก/ชน',
  'เสาเข็มหัวแตก',
  'ตอกเอียง/เทสต์ไม่ผ่าน/ผิดหมุด',
  'ตอกสไลด์'
];

// ประเภทของชีท ID (เสียหายในโรงงาน)
var TYPES_ID = [
  'ผู้รับเหมา',
  'พนักงานบริษัท',
  'เสาเสียในสต็อค',
  'เสาเข็มหายจากนับสต็อค',
  'เสาเข็มสั่งผลิตผิด/ส่งผิด/ปรับปรุง',
  'ย้ายไปบ่อตะกั่ว'
];

function setupTypeDropdowns() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var msg = [];

  msg.push(applyDropdown(ss, 'รับคืนสินค้า-เสียหายหน้างาน บางเลน รหัสREB-ROB', 'ประเภท', TYPES_REB_ROB));
  msg.push(applyDropdown(ss, 'เสียหายในโรงงานบางเลน รหัสID', 'ประเภทเสียหาย', TYPES_ID));

  SpreadsheetApp.getUi().alert(msg.join('\n'));
}

// ใส่ Data Validation ให้คอลัมน์ที่ระบุ (หาโดยชื่อหัวคอลัมน์)
function applyDropdown(ss, sheetName, headerName, list) {
  var sh = ss.getSheetByName(sheetName);
  if (!sh) return '⚠️ ไม่พบ Sheet: ' + sheetName;

  var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]
                  .map(function(h) { return String(h).trim(); });
  var col = headers.indexOf(headerName) + 1;
  if (col === 0) return '⚠️ ไม่พบคอลัมน์ "' + headerName + '" ใน ' + sheetName;

  var lastRow = Math.max(sh.getLastRow(), 2);
  var rows = lastRow - 1 + 500;   // เผื่อแถวใหม่อีก 500 แถว
  var rule = SpreadsheetApp.newDataValidation()
    .requireValueInList(list, true)     // true = โชว์ลูกศร dropdown
    .setAllowInvalid(false)             // พิมพ์นอกรายการไม่ได้ ค่าเดิมที่ผิดจะขึ้นสามเหลี่ยมแดง
    .setHelpText('เลือกจากรายการเท่านั้น — ถ้าต้องเพิ่มประเภทใหม่ ให้แก้ที่ Apps Script')
    .build();
  sh.getRange(2, col, rows, 1).setDataValidation(rule);

  // นับค่าที่ไม่ตรงรายการ เพื่อให้รู้ว่าต้องไปแก้กี่ช่อง
  var vals = sh.getRange(2, col, Math.max(sh.getLastRow() - 1, 1), 1).getValues();
  var bad = 0;
  vals.forEach(function(r) {
    var v = String(r[0]).trim();
    if (v && list.indexOf(v) < 0) bad++;
  });

  return '✅ ' + sheetName.slice(0, 22) + '… คอลัมน์ "' + headerName + '"'
       + (bad ? '\n   ⚠️ มี ' + bad + ' ช่องที่ค่าไม่ตรงรายการ (ขึ้นสามเหลี่ยมแดง) — แก้ให้ตรงด้วย' : '\n   ทุกช่องตรงรายการแล้ว');
}

// ============================================================
// เติมเลขบิล + ข้อมูลกำกับ ให้แถวที่เว้นว่างในชีท REB-ROB
//
// ชีทนี้เขียนเลขบิลไว้ "แถวสุดท้าย" ของกลุ่ม แถวบนเว้นว่าง
// ทำให้ระบบจับกลุ่มผิด → เติมค่าจากแถวล่างขึ้นบนให้ครบทุกแถว
//
// วิธีใช้: เมนู 📊 Sync Dashboard → 🧹 เติมเลขบิลที่เว้นว่าง
//   1. ครั้งแรกจะแสดงตัวอย่างว่าจะแก้แถวไหนบ้าง (ยังไม่เขียนทับ)
//   2. กดยืนยันแล้วจึงเขียนลงชีท
// ============================================================

var REB_SHEET_NAME = 'รับคืนสินค้า-เสียหายหน้างาน บางเลน รหัสREB-ROB';

function fillBlankBillRowsREB() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(REB_SHEET_NAME);
  var ui = SpreadsheetApp.getUi();
  if (!sh) { ui.alert('⚠️ ไม่พบ Sheet ' + REB_SHEET_NAME); return; }

  var lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
  if (lastRow < 2) { ui.alert('ไม่มีข้อมูล'); return; }

  // อ่านแบบกระจายค่า merge — แถวที่อยู่ในกลุ่ม merge ถือว่ามีเลขบิลแล้ว ไม่ต้องเติมซ้ำ
  var values  = readValuesExpandingMerges(sh, NO_MERGE_SPREAD);
  var headers = values[0].map(function(h) { return String(h).trim(); });

  var cBill   = headers.indexOf('เลขที่ใบรับคืน');
  var cAmount = headers.indexOf('ยอดเงินสุทธิ');
  if (cBill < 0 || cAmount < 0) { ui.alert('⚠️ ไม่พบคอลัมน์ "เลขที่ใบรับคืน" หรือ "ยอดเงินสุทธิ"'); return; }

  // คอลัมน์ที่ต้องเติมตามเลขบิล (เว้น "เดือน/ปี" ไว้ เพราะเป็นสูตรที่คำนวณจากเลขบิลเอง)
  var fillNames = ['เลขที่ใบรับคืน', 'ประเภท', 'ชื่อลูกค้า', 'หน่วยงานของลูกค้า', 'ชื่อพนักงาน'];
  var cCause = headers.findIndex(function(h) { return h.indexOf('สาเหตุ') >= 0; });
  var fillCols = fillNames.map(function(n) { return headers.indexOf(n); }).filter(function(i) { return i >= 0; });
  if (cCause >= 0) fillCols.push(cCause);

  // ไล่จากล่างขึ้นบน — แถวที่เลขบิลว่างจะรับค่าจากแถวถัดไปด้านล่าง
  var below = null, plan = [], orphan = [];
  for (var r = lastRow - 1; r >= 1; r--) {          // index ใน values (แถวจริง = r+1)
    var bill   = String(values[r][cBill] || '').trim();
    var amount = toNum(values[r][cAmount]);

    if (bill) { below = r; continue; }
    if (amount === 0) continue;                      // แถวว่างเปล่า ข้าม

    if (below === null) { orphan.push(r + 1); continue; }   // ไม่มีบิลด้านล่างให้อ้างอิง

    var changes = [];
    fillCols.forEach(function(c) {
      if (String(values[r][c] || '').trim() === '') {
        var v = values[below][c];
        if (String(v || '').trim() !== '') changes.push({ col: c, val: v });
      }
    });
    if (changes.length) plan.push({ row: r + 1, bill: String(values[below][cBill]).trim(), changes: changes });
  }
  plan.reverse();

  if (plan.length === 0) {
    ui.alert('✅ ไม่มีแถวที่ต้องเติม — เลขบิลครบทุกแถวแล้ว'
      + (orphan.length ? '\n\n⚠️ แต่มีแถวที่หาบิลอ้างอิงไม่ได้: ' + orphan.join(', ') : ''));
    return;
  }

  var preview = plan.slice(0, 15).map(function(p) {
    return '  แถว ' + p.row + ' → ' + p.bill + '  (' + p.changes.length + ' ช่อง)';
  }).join('\n');

  var ans = ui.alert(
    'เติมเลขบิลที่เว้นว่าง',
    'จะเติมข้อมูลให้ ' + plan.length + ' แถว โดยดึงจากแถวที่มีเลขบิล "ด้านล่าง"\n\n'
    + preview + (plan.length > 15 ? '\n  … และอีก ' + (plan.length - 15) + ' แถว' : '')
    + (orphan.length ? '\n\n⚠️ แถวที่หาบิลอ้างอิงไม่ได้ (ไม่แก้): ' + orphan.join(', ') : '')
    + '\n\nดำเนินการต่อหรือไม่?',
    ui.ButtonSet.YES_NO);

  if (ans !== ui.Button.YES) { ui.alert('ยกเลิกแล้ว — ไม่มีการแก้ไข'); return; }

  plan.forEach(function(p) {
    p.changes.forEach(function(ch) {
      sh.getRange(p.row, ch.col + 1).setValue(ch.val);
    });
  });

  ui.alert('✅ เติมเรียบร้อย ' + plan.length + ' แถว\n\nอย่าลืมกด 🔄 Sync ทันที เพื่ออัปเดต Dashboard');
}

// ============================================================
// ตรวจสุขภาพชีท — หาแถวที่ระบบอาจอ่านผิด
// ============================================================
function checkDamageSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var out = [];

  [[REB_SHEET_NAME, 'เลขที่ใบรับคืน', 'ยอดเงินสุทธิ'],
   ['เสียหายในโรงงานบางเลน รหัสID', 'เลขที่บิล', 'ยอดเงินสุทธิ']].forEach(function(cfg) {
    var sh = ss.getSheetByName(cfg[0]);
    if (!sh) { out.push('⚠️ ไม่พบ Sheet ' + cfg[0]); return; }

    var values = readValuesExpandingMerges(sh, NO_MERGE_SPREAD);
    var headers = values[0].map(function(h) { return String(h).trim(); });
    var cBill = headers.indexOf(cfg[1]), cAmt = headers.indexOf(cfg[2]);
    if (cBill < 0 || cAmt < 0) { out.push('⚠️ ' + cfg[0] + ': ไม่พบคอลัมน์'); return; }

    var bad = [];
    for (var r = 1; r < values.length; r++) {
      var amt = toNum(values[r][cAmt]);
      if (amt !== 0 && String(values[r][cBill] || '').trim() === '') bad.push(r + 1);
    }
    out.push(bad.length
      ? '⚠️ ' + cfg[0].slice(0, 26) + '…\n   มียอดเงินแต่ไม่มีเลขบิล ' + bad.length + ' แถว: ' + bad.slice(0, 25).join(', ') + (bad.length > 25 ? ' …' : '')
      : '✅ ' + cfg[0].slice(0, 26) + '… เลขบิลครบทุกแถวที่มียอดเงิน');
  });

  SpreadsheetApp.getUi().alert(out.join('\n\n'));
}

// ============================================================
// Dropdown "ชื่อพนักงาน" ในชีท REB-ROB
// ใส่ให้เฉพาะแถวที่ ประเภท = เสาร้าวในกอง/จากขนส่ง/ปีกแตก
// ============================================================

var CRACK_WORKERS = ['จา', 'ตึ๋ง', 'ฐา', 'เภิก', 'ฉลอง', 'หนึ่ง', 'นึก', 'นุ'];

function setupCrackWorkerColumn(sheet) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return 'ไม่มีข้อมูล';

  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
                  .map(function(h) { return String(h).trim(); });
  var colType = headers.indexOf('ประเภท') + 1;
  var colEmp  = headers.indexOf('ชื่อพนักงาน') + 1;
  if (colType === 0) return '⚠️ ไม่พบคอลัมน์ "ประเภท"';
  if (colEmp === 0)  return '⚠️ ไม่พบคอลัมน์ "ชื่อพนักงาน"';

  var rule = SpreadsheetApp.newDataValidation()
    .requireValueInList(CRACK_WORKERS, true)
    .setAllowInvalid(false)
    .setHelpText('เลือกชื่อพนักงานจากรายการ — แก้รายชื่อได้ที่ตัวแปร CRACK_WORKERS ใน Apps Script')
    .build();

  var isCrack = function(v) { return /เสาร้าว/.test(String(v || '')); };

  // ล้าง merge + validation เดิมในคอลัมน์ชื่อพนักงานก่อน — ตลอดทั้งชีท ไม่ให้ของเก่าค้าง
  var maxRows = sheet.getMaxRows();
  sheet.getRange(2, colEmp, lastRow - 1, 1).breakApart();
  sheet.getRange(2, colEmp, maxRows - 1, 1).clearDataValidations();

  var typeVals = sheet.getRange(2, colType, lastRow - 1, 1).getValues();
  var merges   = sheet.getRange(2, colType, lastRow - 1, 1).getMergedRanges();
  var handled  = {};
  var count    = 0;

  // กลุ่มที่ merge คอลัมน์ประเภทไว้ → merge ช่องชื่อพนักงานตามให้ด้วย
  merges.forEach(function(mr) {
    var startRow = mr.getRow(), numRows = mr.getNumRows();
    var v = sheet.getRange(startRow, colType).getValue();
    if (isCrack(v)) {
      if (numRows > 1) sheet.getRange(startRow, colEmp, numRows, 1).merge();
      sheet.getRange(startRow, colEmp).setDataValidation(rule);
      count++;
    }
    for (var r = startRow; r < startRow + numRows; r++) handled[r] = true;
  });

  // แถวเดี่ยว
  for (var i = 0; i < typeVals.length; i++) {
    var row = i + 2;
    if (handled[row]) continue;
    if (isCrack(typeVals[i][0])) {
      sheet.getRange(row, colEmp).setDataValidation(rule);
      count++;
    }
  }

  return '✅ ใส่ dropdown ชื่อพนักงานให้ ' + count + ' แถว (ประเภท = เสาร้าวในกอง/จากขนส่ง/ปีกแตก)';
}

function setupCrackWorkerDropdown() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(REB_SHEET_NAME);
  if (!sh) { SpreadsheetApp.getUi().alert('⚠️ ไม่พบ Sheet ' + REB_SHEET_NAME); return; }
  var msg = '';
  withFilterSuspended(sh, function() { msg = setupCrackWorkerColumn(sh); });
  SpreadsheetApp.getUi().alert(msg);
}

// ============================================================
// ป้องกัน Sync ซ้อนกัน + ตรวจว่าลบข้อมูลเก่าหมดจริงก่อนใส่ใหม่
// (ต้นเหตุที่ข้อมูลเบิ้ลทุกรายการ: 2 รอบทำงานทับกัน ลบพร้อมกัน แล้วต่างคนต่างใส่)
// ============================================================

// ครอบงานที่ห้ามทำพร้อมกัน — ถ้ามีรอบอื่นทำอยู่จะข้าม ไม่ทำซ้ำ
function withScriptLock(fn, waitMs) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(waitMs || 1000)) {
    Logger.log('⏭️ ข้ามรอบนี้ — มีการ sync อื่นกำลังทำงานอยู่');
    return false;
  }
  try { fn(); } finally { lock.releaseLock(); }
  return true;
}

// นับจำนวนแถวในตาราง (ใช้ header Content-Range ของ PostgREST)
function countRows(table) {
  try {
    var res = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/' + table + '?select=id', {
      method: 'get',
      headers: {
        'apikey': SUPABASE_KEY,
        'Authorization': 'Bearer ' + SUPABASE_KEY,
        'Prefer': 'count=exact',
        'Range-Unit': 'items',
        'Range': '0-0'
      },
      muteHttpExceptions: true
    });
    var h = res.getAllHeaders();
    var cr = h['content-range'] || h['Content-Range'] || '';
    var m = String(cr).match(/\/(\d+)$/);
    return m ? Number(m[1]) : -1;
  } catch (err) {
    Logger.log('countRows error: ' + err.message);
    return -1;
  }
}

// ลบให้เกลี้ยงจริง — ลบแล้วนับซ้ำ ถ้ายังเหลือให้ลบใหม่ (สูงสุด 3 รอบ)
function truncateVerified(table) {
  for (var attempt = 1; attempt <= 3; attempt++) {
    UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/' + table + '?id=gt.0', {
      method: 'delete',
      headers: {
        'apikey': SUPABASE_KEY,
        'Authorization': 'Bearer ' + SUPABASE_KEY,
        'Prefer': 'return=minimal'
      },
      muteHttpExceptions: true
    });
    Utilities.sleep(400);

    var left = countRows(table);
    if (left === 0) { Logger.log('🧹 ' + table + ': ลบเกลี้ยงแล้ว (รอบ ' + attempt + ')'); return; }
    if (left < 0)   { Logger.log('⚠️ ' + table + ': นับจำนวนแถวไม่ได้ — ทำต่อ'); return; }
    Logger.log('⚠️ ' + table + ': ยังเหลือ ' + left + ' แถว — ลบใหม่');
  }
  throw new Error('ลบข้อมูลเก่าใน ' + table + ' ไม่หมด — หยุดไว้ก่อนเพื่อกันข้อมูลซ้ำ');
}

// ============================================================
// หน่วงการ sync อัตโนมัติ — แก้หลายเซลล์รวดเดียวจะ sync แค่ครั้งเดียว
// ============================================================
var PENDING_SYNC_FN = 'runPendingSync';
var PENDING_SYNC_DELAY_MS = 60 * 1000;   // sync หลังหยุดพิมพ์ 1 นาที

function clearPendingSyncTriggers() {
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === PENDING_SYNC_FN) ScriptApp.deleteTrigger(t);
  });
}

function scheduleSync() {
  try {
    clearPendingSyncTriggers();
    ScriptApp.newTrigger(PENDING_SYNC_FN).timeBased().after(PENDING_SYNC_DELAY_MS).create();
    Logger.log('⏳ ตั้งเวลา sync อีก ' + (PENDING_SYNC_DELAY_MS / 1000) + ' วินาที');
  } catch (err) {
    Logger.log('scheduleSync error: ' + err.message);
  }
}

function runPendingSync() {
  clearPendingSyncTriggers();
  withScriptLock(function() { syncAll_silent(); }, 100);
}

// ============================================================
// เลือกสาเหตุ "เสาเข็ม Fail" แถวเดียว → แถวอื่นของบิลเดียวกันเติมให้เอง
// (เติมเฉพาะแถวที่ยังว่าง หรือยังเป็น "เสาเข็ม Fail" เฉยๆ · แถวที่เลือกสาเหตุไว้แล้วไม่ถูกทับ)
// ============================================================
function autoFillBillFailCause_(e) {
  try {
    if (!e || !e.range) return;
    var sh = e.range.getSheet();
    if (sh.getName() !== 'รับคืนสินค้า-เสียหายหน้างาน บางเลน รหัสREB-ROB') return;
    mergeTypeByBill_(sh);                                  // รวมช่องประเภทตามบิลที่รวมเลขที่ไว้ (ถ้ามี)
    if (e.range.getNumRows() !== 1 || e.range.getNumColumns() !== 1) return;   // แก้ทีละเซลล์เท่านั้น
    var row = e.range.getRow();
    if (row < 2) return;

    var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
    var typeCol = headers.indexOf('ประเภท') + 1;
    var billCol = headers.indexOf('เลขที่ใบรับคืน') + 1;
    if (typeCol < 1 || billCol < 1 || e.range.getColumn() !== typeCol) return;

    var val = String(e.range.getValue() || '').trim();
    if (!/fail/i.test(val)) return;                       // ทำเฉพาะสาเหตุกลุ่ม Fail

    // หาช่วงแถวของบิลเดียวกัน (ช่องเลขที่บิลรวมเซลล์ไว้ หรือเว้นว่างต่อท้ายแถวแรกของบิล)
    var merged = sh.getRange(row, billCol).getMergedRanges();
    var start, end;
    if (merged.length) {
      start = merged[0].getRow();
      end = start + merged[0].getNumRows() - 1;
    } else {
      var last = sh.getLastRow();
      start = row;
      while (start > 2 && String(sh.getRange(start, billCol).getValue()).trim() === '') start--;
      end = row + 1;
      while (end <= last && String(sh.getRange(end, billCol).getValue()).trim() === '') end++;
      end = end - 1;
    }
    if (end <= start) return;                             // บิลมีแถวเดียว ไม่ต้องทำอะไร

    var cells = sh.getRange(start, typeCol, end - start + 1, 1);
    var vals = cells.getValues();
    var changed = false;
    for (var i = 0; i < vals.length; i++) {
      if (start + i === row) continue;
      var t = String(vals[i][0] || '').trim();
      if (t === '' || /^เสาเข็ม\s*fail\s*$/i.test(t)) { vals[i][0] = val; changed = true; }
    }
    if (changed) cells.setValues(vals);
  } catch (err) {
    Logger.log('autoFillBillFailCause_: ' + err.message);
  }
}

// ============================================================
// เลขที่บิลที่รวมเซลล์ไว้ (หลายแถว) → รวมช่อง "ประเภท" และ "เดือน/ปี" ให้เองให้ตรงกัน
// - ถ้าแถวในบิลมีสาเหตุเฉพาะต่างกัน (เช่น หน้างาน กับ กำลัง) ไม่รวมให้ เพื่อไม่ให้ค่าหาย
// - เรียกอัตโนมัติหลังแก้ไขชีทนี้ หรือสั่งเองได้ที่ mergeTypeByBill()
// ============================================================
function mergeTypeByBill() {
  var sh = SpreadsheetApp.getActive().getSheetByName('รับคืนสินค้า-เสียหายหน้างาน บางเลน รหัสREB-ROB');
  if (sh) mergeTypeByBill_(sh);
}

function mergeTypeByBill_(sh) {
  var ctx = { sh: sh, filter: null, saved: null };
  try {
    var last = sh.getLastRow();
    if (last < 3) return;
    var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
    var typeCol  = headers.indexOf('ประเภท') + 1;
    var billCol  = headers.indexOf('เลขที่ใบรับคืน') + 1;
    var monthCol = headers.indexOf('เดือน/ปี') + 1;
    if (billCol < 1) return;

    var bills = sh.getRange(2, billCol, last - 1, 1).getMergedRanges();
    for (var k = 0; k < bills.length; k++) {
      var b = bills[k], n = b.getNumRows();
      if (n < 2) continue;
      if (typeCol  > 0) mergeColumnLikeBill_(ctx, b.getRow(), n, typeCol, true);    // ประเภท: เลือกสาเหตุเฉพาะแทน "เสาเข็ม Fail" เฉยๆ
      if (monthCol > 0) mergeColumnLikeBill_(ctx, b.getRow(), n, monthCol, false);  // เดือน/ปี
    }
  } catch (err) {
    Logger.log('mergeTypeByBill_: ' + err.message);
  } finally {
    restoreFilter_(ctx);
  }
}

// Google Sheets รวมเซลล์ไม่ได้ตอนเปิดตัวกรองอยู่ → ปิดตัวกรองชั่วคราว (จำเงื่อนไขไว้) แล้วคืนให้หลังรวมเสร็จ · ทำเฉพาะเมื่อมีอะไรต้องรวมจริง
function suspendFilter_(ctx) {
  if (ctx.saved) return;
  var f = ctx.sh.getFilter();
  if (!f) return;
  var fr = f.getRange(), crit = {};
  for (var c = fr.getColumn(); c < fr.getColumn() + fr.getNumColumns(); c++) {
    var cr = f.getColumnFilterCriteria(c);
    if (cr) crit[c] = cr;
  }
  ctx.saved = { a1: fr.getA1Notation(), crit: crit };
  f.remove();
}

function restoreFilter_(ctx) {
  if (!ctx.saved) return;
  try {
    var nf = ctx.sh.getRange(ctx.saved.a1).createFilter();
    Object.keys(ctx.saved.crit).forEach(function (c) { nf.setColumnFilterCriteria(Number(c), ctx.saved.crit[c]); });
  } catch (err) {
    Logger.log('คืนตัวกรองไม่ได้ (ตั้งตัวกรองใหม่เองที่ ' + ctx.saved.a1 + '): ' + err.message);
  }
  ctx.saved = null;
}

// รวมเซลล์ในคอลัมน์ col ช่วงแถว row..row+n-1 ให้เป็นช่องเดียว (ถ้าค่าในช่วงขัดกัน ไม่รวม เพื่อไม่ให้ค่าหาย)
function mergeColumnLikeBill_(ctx, row, n, col, isType) {
  var sh = ctx.sh;
  var rng = sh.getRange(row, col, n, 1);
  var ex = rng.getMergedRanges();
  if (ex.length > 0) return;                                  // รวมไว้แล้ว (หรือรวมแบบอื่นอยู่) ไม่แตะ

  var vals = rng.getValues(), distinct = {}, nDist = 0, firstVal = '', firstTxt = '';
  for (var i = 0; i < n; i++) {
    var v = vals[i][0], t = String(v === null || v === undefined ? '' : v).trim();
    if (!t) continue;
    if (firstTxt === '') { firstTxt = t; firstVal = v; }
    if (isType && /^เสาเข็ม\s*fail\s*$/i.test(t)) continue;   // "เสาเข็ม Fail" เฉยๆ ไม่นับเป็นสาเหตุเฉพาะ
    if (!distinct[t]) { distinct[t] = v; nDist++; }
  }
  if (nDist > 1) { Logger.log('ข้ามรวมแถว ' + row + ' คอลัมน์ ' + col + ': ค่าในบิลต่างกัน'); return; }
  var pick = nDist === 1 ? distinct[Object.keys(distinct)[0]] : firstVal;

  suspendFilter_(ctx);
  var rules = isType ? rng.getDataValidations() : null;
  var top = sh.getRange(row, col);
  if (rules) {
    for (var j = 0; j < rules.length; j++) { if (rules[j][0]) { top.setDataValidation(rules[j][0]); break; } }
  }
  top.setValue(pick);
  rng.merge();
}
