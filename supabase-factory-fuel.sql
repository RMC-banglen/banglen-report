-- ============================================================
-- น้ำมันในโรงงาน (ถัง 400 ลิตร) — หน้าขนส่ง → แท็บ ⛽ น้ำมัน → 🏭 น้ำมันในโรงงาน
-- นำเข้าจากไฟล์ Excel "บันทึกเบิก-จ่ายน้ำมันในโรงงาน" (ชีท "400ลิตร <เดือน> 69") ด้วยปุ่ม "นำเข้าไฟล์เบิก-จ่ายน้ำมัน"
-- ปี เก็บเป็น พ.ศ. · 1 แถว = 1 รายการ (รับเข้า / เบิกออก / ปรับยอด) · นำเข้าซ้ำเดือนเดิมจะเขียนทับ
-- ไม่แตะข้อมูลเดิม · รันซ้ำได้ ไม่ซ้อน
-- รันใน Supabase -> SQL Editor
-- ============================================================
create table if not exists factory_fuel_log (
  year        int  not null,          -- พ.ศ. เช่น 2569
  month       int  not null,          -- 1-12
  row_no      int  not null,          -- ลำดับรายการในเดือน (0 = ยอดยกมา)
  log_date    date,                   -- วันที่ (ค.ศ.)
  received    numeric default 0,      -- ยอดรับเข้า (ลิตร)
  issued      numeric default 0,      -- ยอดเบิกออก (ลิตร)
  adjust      numeric default 0,      -- ยอดปรับปรุง (+ = เพิ่มเข้าระบบ)
  balance     numeric,                -- คงเหลือหลังรายการ (ลิตร)
  use_for     text,                   -- ใช้ในงาน
  category    text,                   -- ยกมา / รับเข้า / ปรับปรุง / รถตักคันใหม่ / โฟคลิฟต์ / แมคโค/แบคโฮ / รถตักคันเก่า / อื่นๆ
  requester   text,                   -- ชื่อผู้ขอเบิก
  giver       text,                   -- ชื่อผู้ให้เบิก
  updated_at  timestamptz default now(),
  primary key (year, month, row_no)
);

alter table factory_fuel_log enable row level security;

drop policy if exists "factory_fuel_log_all" on factory_fuel_log;
create policy "factory_fuel_log_all" on factory_fuel_log for all using (true) with check (true);
