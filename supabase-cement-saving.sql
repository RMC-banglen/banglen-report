-- ============================================================
-- ปูนที่ใช้จริงต่อคิว + ส่วนต่างที่ลดได้เทียบเกณฑ์ปีก่อน
-- กรอกข้อมูลจากหน้าเว็บโดยตรง (ไม่ผ่าน Google Sheet)
-- ============================================================

-- บันทึกรายเดือน
create table if not exists cement_usage (
  id          bigserial primary key,
  year        int not null,          -- ปี พ.ศ. เช่น 2569
  month       int not null,          -- 1-12
  cement_kg   numeric not null,      -- ยอดซื้อปูน (กิโลกรัม)
  volume_m3   numeric not null,      -- ยอดคิวคำนวณ (m³)
  note        text default '',
  created_at  timestamptz default now(),
  unique (year, month)
);

create index if not exists cement_usage_ym_idx on cement_usage (year desc, month desc);

-- ค่าตั้งต้น: เกณฑ์ปีก่อน + ราคาปูนล่าสุด (มีแถวเดียว id=1)
create table if not exists cement_config (
  id              int primary key default 1,
  baseline_kg_m3  numeric not null default 380,   -- เฉลี่ยที่ใช้ปีก่อน
  price_per_kg    numeric not null default 0,     -- ราคาปูนล่าสุด บาท/กก.
  updated_at      timestamptz default now(),
  constraint cement_config_single_row check (id = 1)
);

insert into cement_config (id) values (1) on conflict (id) do nothing;

alter table cement_usage  enable row level security;
alter table cement_config enable row level security;

drop policy if exists "cement_usage_all" on cement_usage;
create policy "cement_usage_all" on cement_usage for all using (true) with check (true);

drop policy if exists "cement_config_all" on cement_config;
create policy "cement_config_all" on cement_config for all using (true) with check (true);

-- ============================================================
-- ยอดซื้อปูนรวมทั้งปี + เกณฑ์ที่ตั้งเองรายปี
--   เกณฑ์ของปี Y = ค่าเฉลี่ยจริงของปี Y-1 (ยอดปูนรวมทั้งปี ÷ คิวผลิตทั้งปีจากระบบ) — แอปคำนวณให้อัตโนมัติ
--   baseline_override = ตั้งเกณฑ์ของปีนั้นเอง (เว้นว่าง = ใช้ค่าอัตโนมัติ)
-- รันซ้ำได้ ไม่ซ้อน
-- ============================================================
create table if not exists cement_year_total (
  year               int primary key,      -- ปี พ.ศ.
  cement_kg          numeric,              -- ยอดซื้อปูนรวมทั้งปี (กก.)
  baseline_override  numeric,              -- เกณฑ์ที่ตั้งเองของปีนี้ (กก./m³)
  updated_at         timestamptz default now()
);

alter table cement_year_total enable row level security;
drop policy if exists "cement_year_total_all" on cement_year_total;
create policy "cement_year_total_all" on cement_year_total for all using (true) with check (true);

-- ยอดนน.ปูน ม.ค.–ธ.ค. ปี 2568 = 16,460,790 กก. (ตามที่แจ้ง)
insert into cement_year_total (year, cement_kg) values (2568, 16460790)
on conflict (year) do update set cement_kg = excluded.cement_kg, updated_at = now();

-- ============================================================
-- ยอดปูนรวมที่ไม่ครบปี: ระบุว่าครอบคลุมเดือนไหนถึงเดือนไหน → แอปหารด้วยคิวผลิตเฉพาะเดือนเหล่านั้น
-- ปี 2568: ยอดปูน 12,645,700 กก. เป็นของ ม.ค.–ก.ย. (9 เดือน) → เฉลี่ย ≈ 374.5 กก./m³
-- รันซ้ำได้ ไม่ซ้อน
-- ============================================================
alter table cement_year_total add column if not exists month_from int;
alter table cement_year_total add column if not exists month_to   int;
insert into cement_year_total (year, cement_kg, month_from, month_to) values (2568, 12645700, 1, 9)
on conflict (year) do update set cement_kg = excluded.cement_kg, month_from = excluded.month_from, month_to = excluded.month_to, updated_at = now();
