-- ============================================================
-- ข้อมูลรถ: เดือน/ปีที่ซื้อ (แยกจากชื่อรถในตารางค่าซ่อม)
--
-- เดิมเขียนต่อท้ายชื่อรถ เช่น "90-8428 จา (ซื้อ 11/68)"
-- ทำให้จับคู่ หัว+หาง ในตารางค่าซ่อมไม่เจอ (ชื่อหางมีวันที่ติดท้าย)
-- ตอนนี้แอปแยกหน้า "ข้อมูลรถ (วันที่ซื้อ)" ให้ และตัดวงเล็บซื้อออกตอนแสดงชื่อ
--
-- ตารางนี้เก็บเฉพาะ ชื่อรถ -> เดือน/ปีที่ซื้อ (ปี พ.ศ. 2 หลัก เช่น 11/68)
-- ไม่แตะข้อมูลค่าซ่อมเดิมเลย
--
-- รันใน Supabase -> SQL Editor (รันซ้ำได้ ไม่ทำให้ข้อมูลซ้อน)
-- ============================================================

create table if not exists vehicle_purchase (
  name        text primary key,        -- ชื่อรถ ไม่มีวงเล็บ (ซื้อ ..) เช่น "90-8428 จา"
  buy_ym      text,                    -- เดือน/ปีที่ซื้อ เช่น 11/68
  updated_at  timestamptz default now()
);

alter table vehicle_purchase enable row level security;
drop policy if exists "vehicle_purchase_all" on vehicle_purchase;
create policy "vehicle_purchase_all" on vehicle_purchase for all using (true) with check (true);

-- ดึงวันที่ซื้อที่เคยเขียนต่อท้ายชื่อรถ เข้ามาเก็บในตารางนี้ให้เลย
-- (มีคันไหนอยู่ในตารางแล้ว ไม่ไปทับ)
insert into vehicle_purchase (name, buy_ym)
select distinct
       btrim(regexp_replace(line_item, '\s*\(ซื้อ\s*\d{1,2}/\d{2,4}\)\s*$', '')),
       (regexp_match(line_item, '\(ซื้อ\s*(\d{1,2}/\d{2,4})\)\s*$'))[1]
from repair_line_items
where section like 'ซ่อมรถ%'
  and line_item ~ '\(ซื้อ\s*\d{1,2}/\d{2,4}\)\s*$'
on conflict (name) do nothing;

-- ตรวจผล
select name as รถ, buy_ym as ซื้อ from vehicle_purchase order by name;
