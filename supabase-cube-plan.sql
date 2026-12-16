-- ============================================================
-- แผนเก็บลูกปูน (QC) — วันไหนจะเก็บลูกปูนสูตรอะไร
-- ใช้ในแอป QC (qc.html → "แผนเก็บลูกปูน") ให้ QC ทุกคนเห็นตรงกัน
-- จับคู่กับผลทดสอบใน concrete_results ด้วย "วันที่เก็บ + ชื่อสูตรตัวหน้า"
--   (NP325 กับ NP325 4000 นับเป็นสูตรเดียวกัน)
-- รันซ้ำได้ ไม่พัง
-- ============================================================

create table if not exists cube_plan (
  id           bigserial primary key,
  plan_date    date not null,            -- วันที่เก็บลูกปูน
  formula      text not null,            -- ชื่อสูตร เช่น NP325
  note         text default '',          -- หมายเหตุ
  collected    boolean not null default false,   -- QC ติ๊กว่าเก็บแล้ว
  collected_by text default '',          -- code ของ QC ที่ติ๊ก
  collected_at timestamptz,
  created_by   text default '',          -- code ของ QC ที่ลงแผน
  created_at   timestamptz default now(),
  unique (plan_date, formula)
);

create index if not exists cube_plan_date_idx on cube_plan (plan_date desc);

alter table cube_plan enable row level security;
drop policy if exists "cube_plan_all" on cube_plan;
create policy "cube_plan_all" on cube_plan for all using (true) with check (true);
