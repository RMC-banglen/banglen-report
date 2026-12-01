-- ============================================================
-- คิวผลิต–ขนส่ง "แผ่นกันดิน" รายเดือน (กรอกจากแดชบอร์ด แท็บ ภาพรวมการผลิต → แผ่นกันดิน)
-- แยกจากตัวเลขเสาเข็ม (monthly_input) ไม่ปะปน ไม่รวมในยอดเสาเข็ม
-- ปี เก็บเป็น พ.ศ. ให้ตรงกับหน้าจอ · รันซ้ำได้ ไม่ซ้อน
-- รันใน Supabase -> SQL Editor
-- ============================================================
create table if not exists panel_monthly (
  year        int not null,            -- พ.ศ. เช่น 2569
  month       int not null,            -- 1-12
  produced    numeric,                 -- คิวผลิตจริง (m³)
  transport   numeric,                 -- คิวขนส่ง (m³)
  updated_at  timestamptz default now(),
  primary key (year, month)
);

alter table panel_monthly enable row level security;

drop policy if exists "panel_monthly_all" on panel_monthly;
create policy "panel_monthly_all" on panel_monthly for all using (true) with check (true);
