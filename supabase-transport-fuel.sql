-- ============================================================
-- น้ำมันรถขนส่งรายเดือน (หน้าขนส่ง → แท็บ ⛽ น้ำมัน)
-- นำเข้าจากไฟล์ Excel "สรุปยอดใช้น้ำมันรถขนส่ง" (ชีทรายเดือน) ด้วยปุ่ม "นำเข้าไฟล์น้ำมัน"
-- ปี เก็บเป็น พ.ศ. · 1 แถว = 1 คัน (ทะเบียน) ต่อ 1 เดือน · นำเข้าซ้ำเดือนเดิมจะเขียนทับ
-- ไม่แตะข้อมูลเดิม · รันซ้ำได้ ไม่ซ้อน
-- รันใน Supabase -> SQL Editor
-- ============================================================
create table if not exists transport_fuel_monthly (
  year          int  not null,          -- พ.ศ. เช่น 2569
  month         int  not null,          -- 1-12
  plate         text not null,          -- ทะเบียน เช่น 90-8428
  driver_name   text,                   -- ชื่อคนขับในเดือนนั้น
  vehicle_type  text,                   -- เทรลเลอร์ / 10ล้อ-12ล้อ
  odo_start     numeric,                -- เลขไมล์ต้นเดือน
  odo_end       numeric,                -- เลขไมล์สิ้นเดือน
  km            numeric,                -- ระยะทางที่ใช้จริง (กม.)
  liters        numeric,                -- น้ำมันที่เติม (ลิตร)
  sort_order    int,                    -- ลำดับแถวในชีท
  updated_at    timestamptz default now(),
  primary key (year, month, plate)
);

alter table transport_fuel_monthly enable row level security;

drop policy if exists "transport_fuel_monthly_all" on transport_fuel_monthly;
create policy "transport_fuel_monthly_all" on transport_fuel_monthly for all using (true) with check (true);
