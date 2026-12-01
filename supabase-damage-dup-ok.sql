-- ============================================================
-- จำรายการ "ตรวจแล้ว ไม่ซ้ำ" ของแถบเตือนรายการเสียหายซ้ำ (แดชบอร์ด หน้าเสียหาย)
-- กดปุ่ม "ตรวจแล้ว ไม่ซ้ำ" แล้วรายการนั้นจะไม่ถูกเตือนอีก — ใช้ร่วมกันทุกเครื่อง
-- ไม่แตะข้อมูลเสียหายเดิม · รันซ้ำได้ ไม่ซ้อน
-- รันใน Supabase -> SQL Editor
-- ============================================================
create table if not exists damage_dup_ok (
  key        text primary key,
  created_at timestamptz default now()
);

alter table damage_dup_ok enable row level security;

drop policy if exists "damage_dup_ok_all" on damage_dup_ok;
create policy "damage_dup_ok_all" on damage_dup_ok for all using (true) with check (true);
