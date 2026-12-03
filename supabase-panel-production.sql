-- ============================================================
-- คิวแผ่นกันดินรายเดือน — คอลัมน์ใหม่ในตาราง production_monthly
-- ดึงจากชีท "รายเดือน" คอลัมน์ "คิวแผ่นกันดิน" / "คิวขนส่งแผ่นกันดิน" (ซิงก์ด้วย Apps Script)
-- ใช้กับสวิตช์ "รวมแผ่นกันดิน" ที่มุมขวาบนของแดชบอร์ด
-- ไม่แตะข้อมูลเดิม · รันซ้ำได้ ไม่ซ้อน
-- รันใน Supabase -> SQL Editor
-- ============================================================
alter table production_monthly add column if not exists panel_produced numeric;
alter table production_monthly add column if not exists panel_transport numeric;
