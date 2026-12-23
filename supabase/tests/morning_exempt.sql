-- 早上打卡台：每一項、每位學生分開免打卡；工具箱排列同步
\set ON_ERROR_STOP 1
begin;
insert into auth.users values ('00000000-0000-0000-0000-0000000000d1'), ('00000000-0000-0000-0000-0000000000d2');
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
insert into classes (id, name, school_year) values ('0c000000-0000-0000-0000-0000000000d1', '311', 115);
insert into students (id, class_id, student_no, name_zh) values
  ('5d000000-0000-0000-0000-000000000001', '0c000000-0000-0000-0000-0000000000d1', 1, '甲'),
  ('5d000000-0000-0000-0000-000000000002', '0c000000-0000-0000-0000-0000000000d1', 2, '乙'),
  ('5d000000-0000-0000-0000-000000000003', '0c000000-0000-0000-0000-0000000000d1', 3, '丙');
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;

do $$
declare d uuid; d2 uuid; ex1 uuid; ex2 uuid; ex4 uuid; bag uuid;
  c uuid := '0c000000-0000-0000-0000-0000000000d1';
  s1 uuid := '5d000000-0000-0000-0000-000000000001'; s2 uuid := '5d000000-0000-0000-0000-000000000002';
  s3 uuid := '5d000000-0000-0000-0000-000000000003';
begin
  d := morning_day_create(c, '2030-01-07', '[{"kind":"bag","name":"整理今天書包"}]');
  select id into bag from morning_items where day_id = d and kind = 'bag';
  ex1 := morning_item_add(d, 'extra', '國習訂正', '', null);
  ex2 := morning_item_add(d, 'extra', '寫心得', '', null);
  perform morning_set_done(ex1, s1, true);
  perform morning_set_exempt(ex1, s2, true);                 -- 只有這一項免
  perform morning_set_done(ex2, s1, true);
  perform morning_set_exempt(ex2, s2, true); perform morning_set_exempt(ex2, s3, true);
  -- 每一項獨立：乙其他項目沒有被免
  assert (select count(*) from morning_exempts where student_id = s2) = 2, '乙兩項各自免';
  assert not exists (select 1 from morning_exempts where item_id = bag), '固定項目沒有連動';
  perform morning_set_exempt(bag, s3, true);
  perform morning_set_exempt(bag, s3, false);
  assert not exists (select 1 from morning_exempts where item_id = bag), '可以取消';
  perform morning_set_exempt(ex1, s2, true);                 -- 重複設定不會錯
  -- 另一天：17:05 直接轉作業小管家
  d2 := morning_day_create(c, '2030-01-08', '[]');
  ex4 := morning_item_add(d2, 'extra', '數習', '', null);
  perform morning_set_done(ex4, s1, true);
  perform morning_set_exempt(ex4, s2, true);
  insert into ids values ('day', d), ('ex1', ex1), ('ex2', ex2), ('day2', d2), ('ex4', ex4);
end $$;

reset role;
do $$
declare owner uuid := '00000000-0000-0000-0000-0000000000d1'; t uuid; n int; r jsonb; a uuid;
  ex1 uuid := (select v from ids where k = 'ex1'); ex2 uuid := (select v from ids where k = 'ex2');
  s2 uuid := '5d000000-0000-0000-0000-000000000002'; s3 uuid := '5d000000-0000-0000-0000-000000000003';
begin
  n := _checkin_flow(owner, (date '2030-01-07' + time '10:00') at time zone 'Asia/Taipei');
  assert n = 1, format('只搬還有人沒交的那一項，實際 %s', n);
  assert (select moved_at is null from morning_items where id = ex2), '其他人都免打卡＝全員完成，留在早上';
  select moved_task_id into t from morning_items where id = ex1;
  assert (select state from checkin_task_marks where task_id = t and student_id = s2) = 'exempt', '免打卡帶過去是免交';
  assert (select state from checkin_task_marks where task_id = t and student_id = s3) = 'pending', '沒交的照樣要交';
  -- 17:05 轉作業小管家：免打卡記成已完成（不算缺交）
  r := _morning_transfer((select md from morning_days md where id = (select v from ids where k = 'day2')));
  assert (r->0->>'missing')::int = 1, format('只缺丙一人：%s', r);
  a := (r->0->>'assignment_id')::uuid;
  assert (select status from homework_checks where assignment_id = a and student_id = s2) = 'done', '免打卡＝不缺交';
  assert (select status from homework_checks where assignment_id = a and student_id = s3) = 'missing', '沒交的記缺交';
end $$;

set local role authenticated;
do $$
declare ex1 uuid := (select v from ids where k = 'ex1'); ex2 uuid := (select v from ids where k = 'ex2');
  s3 uuid := '5d000000-0000-0000-0000-000000000003';
begin
  begin
    perform morning_set_exempt(ex1, s3, true);
    assert false, '搬走的項目要到任務打卡設定';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform morning_set_exempt(ex2, '5d000000-0000-0000-0000-0000000000ff', true);
    assert false, '不是這班的學生';
  exception when no_data_found then null;
  end;
  begin
    insert into morning_exempts (item_id, student_id, owner_id, day_id) values (ex2, s3, auth.uid(), (select v from ids where k = 'day'));
    assert false, '不能直接寫表';
  exception when insufficient_privilege then null;
  end;
  -- 工具箱排列
  insert into tool_prefs (class_id, tool_order) values ('0c000000-0000-0000-0000-0000000000d1', '{lottery,score}');
  update tool_prefs set tool_order = '{score,lottery}' where class_id = '0c000000-0000-0000-0000-0000000000d1';
  assert (select tool_order[1] from tool_prefs) = 'score', '排列可以更新';
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
do $$ begin
  assert not exists (select 1 from morning_exempts), '別人看不到';
  assert not exists (select 1 from tool_prefs), '別人看不到排列';
  begin
    perform morning_set_exempt((select v from ids where k = 'ex2'), '5d000000-0000-0000-0000-000000000003', true);
    assert false, '別人的班級不能設';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into tool_prefs (class_id, tool_order) values ('0c000000-0000-0000-0000-0000000000d1', '{}');
    assert false, '別人的班級不能寫';
  exception when insufficient_privilege or unique_violation then null;
  end;
end $$;

reset role;
set local role anon;
do $$ begin
  begin perform morning_set_exempt((select v from ids where k = 'ex2'), '5d000000-0000-0000-0000-000000000003', true); assert false;
  exception when insufficient_privilege then null; end;
  begin perform 1 from tool_prefs; assert false; exception when insufficient_privilege then null; end;
end $$;
rollback;
\echo morning_exempt PASSED
