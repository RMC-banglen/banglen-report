-- ============================================================
-- สาเหตุของ "เสาเข็ม Fail" ในตารางสรุปความเสียหาย (3 แบบ)
--   strength     = กำลังไม่ถึงเกณฑ์ (Strength Failure) → ส่วนฝ่ายโรงงาน
--   site         = สภาพหน้างาน/ขั้นตอนการตอก (Site Condition) → ส่วนฝ่ายสนาม
--   undetermined = ยังระบุสาเหตุไม่ได้ (Undetermined Cause) → รอสรุป ไม่นับฝ่ายใด
-- เก็บแยกตาราง ผูกกับเลขที่บิล (damage_items ถูกลบ-ใส่ใหม่ทุกครั้งที่ซิงก์ชีท จึงเก็บในนั้นไม่ได้)
-- รันครั้งเดียวใน Supabase > SQL Editor รันซ้ำได้ไม่พัง
-- ============================================================
create table if not exists damage_fail_cause (
  key         text primary key,      -- เลขที่บิล (ถ้าไม่มี = ปี|เดือน|ลูกค้า|ยอด)
  cause       text not null check (cause in ('strength','site','undetermined')),
  note        text,
  updated_by  text,
  updated_at  timestamptz default now()
);
alter table damage_fail_cause enable row level security;
drop policy if exists "damage_fail_cause_all" on damage_fail_cause;
create policy "damage_fail_cause_all" on damage_fail_cause for all using (true) with check (true);
grant all on damage_fail_cause to anon, authenticated, service_role;
