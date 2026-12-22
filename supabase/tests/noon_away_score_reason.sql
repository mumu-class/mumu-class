-- 中午不在（原因）與全天請假分開、早上全天請假帶到中午、撲滿加分原因、抽籤狀態同步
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

do $$
declare c uuid := '0c000000-0000-0000-0000-0000000000e1'; md uuid; nd uuid; r jsonb;
  s1 uuid := '5e000000-0000-0000-0000-000000000001'; s2 uuid := '5e000000-0000-0000-0000-000000000002';
  s3 uuid := '5e000000-0000-0000-0000-000000000003';
begin
  -- 早上先登記丙全天請假（中午那天還沒開）：不會提早建立中午那天
  md := morning_day_create(c, '2030-01-07', '[{"kind":"bag","name":"整理今天書包"}]');
  perform morning_set_leave(md, s3, true);
  assert not exists (select 1 from noon_days where class_id = c), '早上請假不提早建立中午那天';
end $$;

-- 中午那天建立（平常是學生第一次打卡時由伺服器內部建立）
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', true);
select _noon_ensure_day('0c000000-0000-0000-0000-0000000000e1', (date '2030-01-07' + time '08:30') at time zone 'Asia/Taipei');
set local role authenticated;

do $$
declare c uuid := '0c000000-0000-0000-0000-0000000000e1'; md uuid; nd uuid; r jsonb;
  s1 uuid := '5e000000-0000-0000-0000-000000000001'; s2 uuid := '5e000000-0000-0000-0000-000000000002';
  s3 uuid := '5e000000-0000-0000-0000-000000000003';
begin
  select id into md from morning_days where class_id = c and date = '2030-01-07';
  select id into nd from noon_days where class_id = c and date = '2030-01-07';
  -- 中午那天建立時，丙自動是全天請假
  assert (select on_leave and leave_reason = '全天請假' from noon_day_students where day_id = nd and student_id = s3), '建立時帶入全天請假';
  assert (select not on_leave and leave_reason is null from noon_day_students where day_id = nd and student_id = s1), '其他人不受影響';
  -- 中午不在＋原因
  r := noon_set_away(c, '2030-01-07', s1, true, '社團');
  assert (r->>'leave_reason') = '社團' and (r->>'on_leave')::boolean, '回傳原因';
  assert (select on_leave and leave_reason = '社團' from noon_day_students where day_id = nd and student_id = s1), '記下社團';
  r := noon_set_away(c, '2030-01-07', s1, true, '外務');
  assert (select leave_reason from noon_day_students where day_id = nd and student_id = s1) = '外務', '可以改原因';
  r := noon_set_away(c, '2030-01-07', s1, false, '外務');
  assert (select not on_leave and leave_reason is null from noon_day_students where day_id = nd and student_id = s1), '取消後清掉原因';
  -- 中午不在不會變成早上的全天請假
  perform noon_set_away(c, '2030-01-07', s2, true, '社團');
  assert not exists (select 1 from morning_leaves where day_id = md and student_id = s2), '中午不在不影響早上';
  -- 中午那天已開：早上登記乙全天請假→中午改成全天請假；取消→中午也取消
  perform morning_set_leave(md, s1, true);
  assert (select on_leave and leave_reason = '全天請假' from noon_day_students where day_id = nd and student_id = s1), '已開的中午也標上';
  perform morning_set_leave(md, s1, false);
  assert (select not on_leave from noon_day_students where day_id = nd and student_id = s1), '取消全天請假，中午也取消';
  -- 中午是因為社團不在的，取消早上請假不會動到它
  perform morning_set_leave(md, s2, true);
  perform morning_set_leave(md, s2, false);
  assert (select not on_leave from noon_day_students where day_id = nd and student_id = s2), '全天請假蓋過社團後，取消就是取消';
  perform noon_set_away(c, '2030-01-07', s2, true, '社團');
  perform morning_set_leave(md, s1, false);  -- 甲本來就沒請假
  assert (select on_leave and leave_reason = '社團' from noon_day_students where day_id = nd and student_id = s2), '社團的不在保留';
  -- 舊版 noon_set_leave 照樣可用（原因留空）
  perform noon_set_leave(c, '2030-01-07', s1, true);
  assert (select on_leave and leave_reason is null from noon_day_students where day_id = nd and student_id = s1), '舊函式可用';
  -- 原因太長會截到 12 字
  perform noon_set_away(c, '2030-01-07', s1, true, repeat('長', 20));
  assert (select char_length(leave_reason) from noon_day_students where day_id = nd and student_id = s1) = 12, '原因最多 12 字';
  -- 撲滿：舊的三參數呼叫照樣可以、新的可以帶原因
  perform score_add(c, s1, 5);
  perform score_add(c, s1, 10, '午睡');
  perform score_add(c, s2, 3, '  ');
  assert (select reason from score_events where delta = 5) is null, '沒原因就空著';
  assert (select reason from score_events where delta = 10) = '午睡', '記下原因';
  assert (select reason from score_events where delta = 3) is null, '空白原因當作沒有';
  insert into score_settings (class_id, reason) values (c, '打工') on conflict (class_id) do update set reason = excluded.reason;
  assert (select reason from score_settings where class_id = c) = '打工', '設定同步原因';

  -- 抽籤狀態：同班共用
  insert into lottery_states (class_id, state) values (c, '{"leave":null,"views":{"wheel":{"drawn":["a"]}}}');
  update lottery_states set state = '{"leave":null,"views":{}}' where class_id = c;
  assert (select state->'views' = '{}'::jsonb from lottery_states where class_id = c), '可以更新';
  begin
    insert into lottery_states (class_id, state) values ('0c000000-0000-0000-0000-0000000000e1', '[]');
    assert false, '要是物件';
  exception when check_violation or unique_violation then null;
  end;
end $$;

-- 別的老師看不到也改不到
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e2', true);
do $$ begin
  assert not exists (select 1 from lottery_states), '別人看不到抽籤狀態';
  begin
    insert into lottery_states (class_id, state) values ('0c000000-0000-0000-0000-0000000000e1', '{}');
    assert false, '別人的班級不能寫';
  exception when insufficient_privilege or unique_violation then null;
  end;
  begin
    perform noon_set_away('0c000000-0000-0000-0000-0000000000e1', '2030-01-07', '5e000000-0000-0000-0000-000000000001', true, '社團');
    assert false, '別人的班級不能標';
  exception when insufficient_privilege then null;
  end;
  begin
    perform score_add('0c000000-0000-0000-0000-0000000000e1', '5e000000-0000-0000-0000-000000000001', 5, '上課');
    assert false, '別人的班級不能加分';
  exception when insufficient_privilege then null;
  end;
end $$;

-- anon 不能呼叫
reset role;
set local role anon;
do $$ begin
  begin perform noon_set_away('0c000000-0000-0000-0000-0000000000e1', '2030-01-07', '5e000000-0000-0000-0000-000000000001', true, null); assert false;
  exception when insufficient_privilege then null; end;
  begin perform 1 from lottery_states; assert false; exception when insufficient_privilege then null; end;
end $$;
rollback;
\echo noon_away_score_reason PASSED
