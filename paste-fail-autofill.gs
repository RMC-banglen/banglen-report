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
// เลขที่บิลที่รวมเซลล์ไว้ (หลายแถว) → รวมช่อง "ประเภท" ให้เองให้ตรงกัน
// - ถ้าแถวในบิลมีสาเหตุเฉพาะต่างกัน (เช่น หน้างาน กับ กำลัง) ไม่รวมให้ เพื่อไม่ให้ค่าหาย
// - เรียกอัตโนมัติหลังแก้ไขชีทนี้ หรือสั่งเองได้ที่ mergeTypeByBill()
// ============================================================
function mergeTypeByBill() {
  var sh = SpreadsheetApp.getActive().getSheetByName('รับคืนสินค้า-เสียหายหน้างาน บางเลน รหัสREB-ROB');
  if (sh) mergeTypeByBill_(sh);
}

function mergeTypeByBill_(sh) {
  try {
    var last = sh.getLastRow();
    if (last < 3) return;
    var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
    var typeCol = headers.indexOf('ประเภท') + 1;
    var billCol = headers.indexOf('เลขที่ใบรับคืน') + 1;
    if (typeCol < 1 || billCol < 1) return;

    var bills = sh.getRange(2, billCol, last - 1, 1).getMergedRanges();
    for (var k = 0; k < bills.length; k++) {
      var b = bills[k], n = b.getNumRows();
      if (n < 2) continue;
      var rng = sh.getRange(b.getRow(), typeCol, n, 1);
      var ex = rng.getMergedRanges();
      if (ex.length === 1 && ex[0].getNumRows() === n) continue;      // รวมไว้แล้ว
      if (ex.length > 0) continue;                                     // มีการรวมแบบอื่นอยู่ ไม่แตะ

      var vals = rng.getValues(), specific = {}, nSpec = 0, any = '';
      for (var i = 0; i < n; i++) {
        var t = String(vals[i][0] || '').trim();
        if (!t) continue;
        if (!any) any = t;
        if (!/^เสาเข็ม\s*fail\s*$/i.test(t) && !specific[t]) { specific[t] = true; nSpec++; }
      }
      if (nSpec > 1) { Logger.log('ข้ามรวมบิลแถว ' + b.getRow() + ': สาเหตุในบิลต่างกัน'); continue; }
      var pick = nSpec === 1 ? Object.keys(specific)[0] : any;

      var rules = rng.getDataValidations(), rule = null;
      for (var j = 0; j < rules.length; j++) { if (rules[j][0]) { rule = rules[j][0]; break; } }
      var top = sh.getRange(b.getRow(), typeCol);
      if (rule) top.setDataValidation(rule);
      top.setValue(pick);
      rng.merge();
    }
  } catch (err) {
    Logger.log('mergeTypeByBill_: ' + err.message);
  }
}
