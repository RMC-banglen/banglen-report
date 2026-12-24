-- ============================================================
-- Case Study งานตอกเสาเข็ม (แท็บ "Case Study" ในแดชบอร์ด)
-- รันใน Supabase -> SQL Editor · รันซ้ำได้ ไม่ซ้อน · ไม่แตะข้อมูลเดิม
-- รูปประกอบเก็บใน bucket 'quality-images' (ที่ใช้อยู่แล้ว) โฟลเดอร์ casestudy/
-- ============================================================
create table if not exists case_studies (
  id            uuid primary key default gen_random_uuid(),
  title         text not null,
  case_date     date,
  site          text,
  customer      text,
  category      text,
  damage_amount numeric,
  status        text default 'ปิดเคสแล้ว',
  summary       text,
  problem       text,
  cause         text,
  action        text,
  lesson        text,
  images        text[] default '{}',
  created_by    text,
  created_at    timestamptz default now(),
  updated_at    timestamptz default now()
);

alter table case_studies enable row level security;

drop policy if exists "case_studies_all" on case_studies;
create policy "case_studies_all" on case_studies for all using (true) with check (true);

-- ไทม์ไลน์เหตุการณ์ (รายการวันที่ + เหตุการณ์) — เพิ่มคอลัมน์ ถ้ายังไม่มี
alter table case_studies add column if not exists timeline jsonb default '[]'::jsonb;

-- คอลัมน์เพิ่มสำหรับโครงเรื่องแบบเต็ม (ถามทำไม · แผนป้องกัน · ค่าแก้ไข · เวลาที่เสียไป · คำบรรยายรูป)
alter table case_studies add column if not exists involved   text;
alter table case_studies add column if not exists fix_cost   numeric;
alter table case_studies add column if not exists lost_days  numeric;
alter table case_studies add column if not exists whys       jsonb default '[]'::jsonb;
alter table case_studies add column if not exists prevention jsonb default '[]'::jsonb;
alter table case_studies add column if not exists captions   jsonb default '{}'::jsonb;

-- คอลัมน์เพิ่มสำหรับชุด Case Study ปัญหาเสาเข็ม 10 เคส (เคสที่ · ช่วงเวลา · ข้อมูลเสา/งาน · ผลลัพธ์ · ที่มา)
alter table case_studies add column if not exists seq    integer;
alter table case_studies add column if not exists period text;
alter table case_studies add column if not exists spec   text;
alter table case_studies add column if not exists result text;
alter table case_studies add column if not exists source text;

-- บรรทัดสรุปปัญหาสั้นๆ ใช้ในตารางภาพรวม (แดชบอร์ด + PowerPoint)
alter table case_studies add column if not exists brief text;

-- หัวข้อ/ข้อความรายแถวตามไฟล์เจ้านาย (ปัญหา, วิเคราะห์, ลองแล้ว, หลุมแรก ...) และหน้าเพิ่ม (หัวเรื่อง + ภาพเต็มหน้า + แถบสรุป)
alter table case_studies add column if not exists rows  jsonb;
alter table case_studies add column if not exists pages jsonb;

-- แสดงเฉพาะภาพ (ซ่อนตารางข้อความ ภาพใหญ่เต็มหน้า)
alter table case_studies add column if not exists image_only boolean default false;
