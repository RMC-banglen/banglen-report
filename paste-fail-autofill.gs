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
