-- 早上打卡台：老師手動「現在移到一般打卡台」；大風吹抽籤範圍
\set ON_ERROR_STOP 1
begin;
insert into auth.users values ('00000000-0000-0000-0000-0000000000f1'), ('00000000-0000-0000-0000-0000000000f2');
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', true);
insert into classes (id, name, school_year) values ('0c000000-0000-0000-0000-0000000000f1', '311', 115);
insert into students (id, class_id, student_no, name_zh) values
  ('5f000000-0000-0000-0000-000000000001', '0c000000-0000-0000-0000-0000000000f1', 1, '甲'),
  ('5f000000-0000-0000-0000-000000000002', '0c000000-0000-0000-0000-0000000000f1', 2, '乙'),
  ('5f000000-0000-0000-0000-000000000003', '0c000000-0000-0000-0000-0000000000f1', 3, '丙');
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;

do $$
declare c uuid := '0c000000-0000-0000-0000-0000000000f1'; d uuid; ex uuid; done_all uuid; bag uuid; r jsonb; t uuid;
  s1 uuid := '5f000000-0000-0000-0000-000000000001'; s2 uuid := '5f000000-0000-0000-0000-000000000002';
  s3 uuid := '5f000000-0000-0000-0000-000000000003'; today date := (now() at time zone 'Asia/Taipei')::date;
begin
  d := morning_day_create(c, today, '[{"kind":"bag","name":"整理今天書包"}]');
  select id into bag from morning_items where day_id = d and kind = 'bag';
  ex := morning_item_add(d, 'extra', '國習訂正', '第三課', null);
  done_all := morning_item_add(d, 'extra', '寫心得', '', null);
  perform morning_set_done(ex, s1, true);
  perform morning_set_exempt(ex, s2, true);
  r := morning_move_now(ex);
  assert (r->>'slot')::int = 1 and (r->>'pending')::int = 1, format('移到第 1 格、還有 1 人：%s', r);
  t := (r->>'task_id')::uuid;
  assert (select moved_task_id = t and moved_at is not null from morning_items where id = ex), '早上那一項標成已移走';
  assert (select name = '國習訂正' and note = '第三課' and auto_transfer and morning_item_id = ex from checkin_tasks where id = t), '任務內容一樣、17:10 照樣轉作業小管家';
  assert (select state from checkin_task_marks where task_id = t and student_id = s1) = 'done', '完成的帶過去';
  assert (select state from checkin_task_marks where task_id = t and student_id = s2) = 'exempt', '免打卡帶過去是免交';
  assert (select state from checkin_task_marks where task_id = t and student_id = s3) = 'pending', '沒交的要到打卡牆交';
  begin perform morning_move_now(ex); assert false, '不能移兩次'; exception when invalid_parameter_value then null; end;
  begin perform morning_move_now(bag); assert false, '固定項目不移'; exception when invalid_parameter_value then
    assert sqlerrm = 'morning_fixed_item'; end;
  perform morning_set_done(done_all, s1, true); perform morning_set_done(done_all, s2, true); perform morning_set_done(done_all, s3, true);
  begin perform morning_move_now(done_all); assert false, '全員完成不用移'; exception when invalid_parameter_value then
    assert sqlerrm = 'morning_all_done'; end;
  -- 抽籤範圍
  insert into tool_prefs (class_id, cards_exclude) values (c, '{boy,girl}');
  assert (select tool_order = '{}' and cards_exclude = '{boy,girl}' from tool_prefs where class_id = c), '只存抽籤範圍，排列維持空的';
  update tool_prefs set tool_order = '{score,lottery}' where class_id = c;
  assert (select cards_exclude = '{boy,girl}' from tool_prefs where class_id = c), '改排列不會動到抽籤範圍';
  insert into ids values ('day', d);
end $$;

-- 12 格都滿了（直接放 11 個佔位任務）
reset role;
insert into checkin_tasks (owner_id, class_id, slot, name, task_date)
select '00000000-0000-0000-0000-0000000000f1', '0c000000-0000-0000-0000-0000000000f1', g, '佔位' || g, (now() at time zone 'Asia/Taipei')::date from generate_series(2, 12) g;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', true);
do $$ declare ex uuid; begin
  ex := morning_item_add((select v from ids where k = 'day'), 'extra', '數習', '', null);
  begin perform morning_move_now(ex); assert false, '格子滿了'; exception when invalid_parameter_value then
    assert sqlerrm = 'checkin_slots_full'; end;
  assert (select moved_at is null from morning_items where id = ex), '沒移成就不動';
  insert into ids values ('ex', ex);
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f2', true);
do $$ begin
  begin perform morning_move_now((select v from ids where k = 'ex')); assert false, '別人的班級不能移';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform morning_move_now((select v from ids where k = 'ex')); assert false;
  exception when insufficient_privilege then null; end;
end $$;
rollback;
\echo morning_move_now PASSED
