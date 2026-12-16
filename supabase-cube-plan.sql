-- ============================================================
-- แผนเก็บลูกปูน (QC) — วันไหนจะเก็บลูกปูนสูตรอะไร กี่ชุด อายุเท่าไร
-- ใช้ในแอป QC (qc.html → "แผนเก็บลูกปูน") ให้ QC ทุกคนเห็นตรงกัน
-- 1 ชุด = 3 ก้อน = 1 แถวผลใน concrete_results · ชุดมาตรฐาน: NP325 1/3/5/7 วัน · PCE325, NP345 1/7 วัน · รวมไม่เกิน 8 ชุด/วัน
-- จับคู่กับผลทดสอบด้วย "วันที่เก็บ + ชื่อสูตรตัวหน้า" (NP325 4000 นับเป็น NP325)
-- รันซ้ำได้ ไม่พัง
-- ============================================================

create table if not exists cube_plan (
  id           bigserial primary key,
  plan_date    date not null,            -- วันที่เก็บลูกปูน
  formula      text not null,            -- ชื่อสูตร เช่น NP325
  ages         integer[],                -- อายุที่จะทดสอบ เช่น {1,3,5,7} = 4 ชุด (ว่าง/null = ใช้ชุดตั้งต้นของสูตร)
  note         text default '',          -- หมายเหตุ
  collected    boolean not null default false,   -- (เลิกใช้ — เก็บไว้เฉยๆ)
  collected_by text default '',
  collected_at timestamptz,
  created_by   text default '',          -- code ของ QC ที่ลงแผน
  created_at   timestamptz default now(),
  unique (plan_date, formula)
);

-- ถ้าเคยสร้างตารางไปแล้ว (รุ่นก่อนยังไม่มีคอลัมน์ ages) เพิ่มให้
alter table cube_plan add column if not exists ages integer[];

create index if not exists cube_plan_date_idx on cube_plan (plan_date desc);

alter table cube_plan enable row level security;
drop policy if exists "cube_plan_all" on cube_plan;
create policy "cube_plan_all" on cube_plan for all using (true) with check (true);

-- ============================================================
-- สูตรที่ซ่อนจากปุ่มลัด "เพิ่มสูตร" (ทีม QC เห็นตรงกัน) — รันซ้ำได้
-- ============================================================
create table if not exists cube_formula_hidden (
  formula    text primary key,           -- ชื่อสูตรตัวหน้า เช่น NP315
  created_at timestamptz default now()
);
alter table cube_formula_hidden enable row level security;
drop policy if exists "cube_formula_hidden_all" on cube_formula_hidden;
create policy "cube_formula_hidden_all" on cube_formula_hidden for all using (true) with check (true);
