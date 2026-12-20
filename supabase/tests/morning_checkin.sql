-- 早上打卡台：建立當天、打卡準時／逾時、取消、直接清除、權限、17:00 轉作業小管家（只轉當天加項）
\set ON_ERROR_STOP 1
begin;
insert into auth.users values ('00000000-0000-0000-0000-0000000000e1'), ('00000000-0000-0000-0000-0000000000e2');
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', true);
insert into classes (id, name, school_year) values ('0c000000-0000-0000-0000-0000000000e1', '311', 115);
insert into students (id, class_id, student_no, name_zh) values
  ('5e000000-0000-0000-0000-000000000001', '0c000000-0000-0000-0000-0000000000e1', 1, '甲'),
  ('5e000000-0000-0000-0000-000000000002', '0c000000-0000-0000-0000-0000000000e1', 2, '乙'),
  ('5e000000-0000-0000-0000-000000000003', '0c000000-0000-0000-0000-0000000000e1', 3, '丙');
insert into homework_items (id, subject, name) values ('1e000000-0000-0000-0000-000000000001', '國語', '國習');
-- 既有的作業與打卡（不能被動到）
insert into homework_assignments (id, class_id, item_id, note, assigned_date)
  values ('2e000000-0000-0000-0000-000000000001', '0c000000-0000-0000-0000-0000000000e1', '1e000000-0000-0000-0000-000000000001', 'L3', '2026-12-18');
insert into homework_checks (assignment_id, student_id, status)
  values ('2e000000-0000-0000-0000-000000000001', '5e000000-0000-0000-0000-000000000001', 'done');

do $$
declare d uuid; d2 uuid; bag uuid; sub uuid; ex1 uuid; ex2 uuid; ex3 uuid; r jsonb;
  s1 uuid := '5e000000-0000-0000-0000-000000000001'; s2 uuid := '5e000000-0000-0000-0000-000000000002';
  s3 uuid := '5e000000-0000-0000-0000-000000000003';
begin
  -- 今天：準時
  d := morning_day_create('0c000000-0000-0000-0000-0000000000e1', (now() at time zone 'Asia/Taipei')::date,
        '[{"kind":"bag","name":"整理今天書包","detail":"國習 L3"},{"kind":"submit","name":"聯絡簿"}]');
  d2 := morning_day_create('0c000000-0000-0000-0000-0000000000e1', (now() at time zone 'Asia/Taipei')::date, '[{"kind":"submit","name":"重複"}]');
  assert d = d2, '同一天再建立應回傳同一天';
  assert (select count(*) from morning_items where day_id = d) = 2, '再建立不能加項目';
  select id into bag from morning_items where day_id = d and kind = 'bag';
  perform morning_set_deadline(d, '23:59:59');
  r := morning_set_done(bag, s1, true);
  if (now() at time zone 'Asia/Taipei')::time < '23:59:59' then assert r->>'result' = 'ontime', '期限前應算準時'; end if;
  perform morning_set_deadline(d, '00:00');
  select id into sub from morning_items where day_id = d and kind = 'submit';
  r := morning_set_done(sub, s1, true);
  assert r->>'result' = 'late', '期限後應算逾時';
  r := morning_set_done(sub, s1, false);
  assert r->>'result' = 'pending' and not exists (select 1 from morning_marks where item_id = sub), '取消應刪除打卡';
  ex1 := morning_item_add(d, 'extra', '打錯', '', null);
  perform morning_set_done(ex1, s2, true);
  perform morning_item_discard(ex1);
  assert not exists (select 1 from morning_items where id = ex1), '直接清除應刪除';
  assert exists (select 1 from audit_log where table_name = 'morning_items' and op = 'DISCARD' and row_id = ex1
                 and jsonb_array_length(old_row->'marks') = 1), '清除前內容應留在 audit_log';
  perform morning_item_update(sub, '聯絡簿（簽名）', '');
  assert (select name from morning_items where id = sub) = '聯絡簿（簽名）', '可修改名稱';

  -- 前一天（還沒轉）：加項轉作業小管家
  d := morning_day_create('0c000000-0000-0000-0000-0000000000e1', '2026-12-17',
        '[{"kind":"bag","name":"整理今天書包"},{"kind":"submit","name":"國習"}]');
  ex1 := morning_item_add(d, 'extra', '國習訂正', 'L2', '1e000000-0000-0000-0000-000000000001');
  ex2 := morning_item_add(d, 'extra', '寫心得', '', null);
  ex3 := morning_item_add(d, 'extra', '全員完成', '', null);
  perform morning_set_done(ex1, s1, true);
  perform morning_set_done(ex2, s1, true);
  perform morning_set_done(ex2, s2, true);
  perform morning_set_done(ex3, s1, true); perform morning_set_done(ex3, s2, true); perform morning_set_done(ex3, s3, true);
  perform morning_set_leave(d, s3, true);
  assert morning_transfer_mine() >= 1, '應轉過去的天';
  assert (select status from morning_days where id = d) = 'archived', '轉完應封存';
  assert (select count(*) from homework_assignments where class_id = '0c000000-0000-0000-0000-0000000000e1' and assigned_date = '2026-12-17') = 2,
    '只有有人沒完成的加項轉成作業（固定項目、全員完成的不轉）';
  -- 名稱照抄、放在「其他」，不和老師自己的作業項目（國語／國習）合併
  assert not exists (select 1 from homework_assignments where item_id = '1e000000-0000-0000-0000-000000000001' and assigned_date = '2026-12-17'),
    '不能併到老師自己的作業項目';
  assert (select count(*) from homework_checks c join homework_assignments a on a.id = c.assignment_id join homework_items i on i.id = a.item_id
          where i.subject = '其他' and i.name = '國習訂正' and a.assigned_date = '2026-12-17' and c.status = 'missing') = 2, '國習訂正 2 人缺交';
  assert exists (select 1 from homework_assignments a join homework_items i on i.id = a.item_id
                 where i.subject = '其他' and i.name = '寫心得'), '打字項目照抄名稱';
  assert (select c.status from homework_checks c join homework_assignments a on a.id = c.assignment_id join homework_items i on i.id = a.item_id
          where i.name = '寫心得' and c.student_id = s3) = 'missing', '請假也記缺交';
  assert morning_transfer_mine() = 0, '轉過不會再轉';
  -- 既有資料不變
  assert (select count(*) from homework_checks where assignment_id = '2e000000-0000-0000-0000-000000000001') = 1, '既有作業紀錄不變';
  assert (select status from homework_checks where assignment_id = '2e000000-0000-0000-0000-000000000001') = 'done', '既有作業紀錄不變';
  begin
    perform morning_set_done(ex1, s2, true);
    assert false, '封存後不能打卡';
  exception when invalid_parameter_value then null;
  end;
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e2', true);
do $$
declare d uuid; i uuid;
begin
  assert not exists (select 1 from morning_days), '其他老師看不到';
  begin
    perform morning_day_create('0c000000-0000-0000-0000-0000000000e1', '2026-12-20', '[]');
    assert false, '別人的班級不能建立';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
\echo 'morning_checkin: PASSED'
