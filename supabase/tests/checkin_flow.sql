-- 打卡流程串接：09:55 早上加項搬到一般打卡台、6 格、17:05 一般打卡台轉作業小管家並封存、早上 17:05 封存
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
insert into homework_items (id, subject, name) values ('1f000000-0000-0000-0000-000000000001', '國語', '國習'),
  ('1f000000-0000-0000-0000-000000000002', '數學', '數習'), ('1f000000-0000-0000-0000-000000000003', '國語', '國');

-- 上線前就在一般打卡台的任務：維持手動封存
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', true);
insert into checkin_tasks (id, owner_id, class_id, slot, name, task_date, auto_transfer)
  values ('7f000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000f1', '0c000000-0000-0000-0000-0000000000f1', 1, '舊任務', '2030-01-07', false);
insert into checkin_task_marks (owner_id, task_id, student_id, student_no, name_zh)
  select '00000000-0000-0000-0000-0000000000f1', '7f000000-0000-0000-0000-000000000001', id, student_no, name_zh from students
  where class_id = '0c000000-0000-0000-0000-0000000000f1';
set local role authenticated;

create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;

do $$
declare d uuid; ex1 uuid; ex2 uuid; ex3 uuid; t uuid;
  c uuid := '0c000000-0000-0000-0000-0000000000f1';
  s1 uuid := '5f000000-0000-0000-0000-000000000001'; s2 uuid := '5f000000-0000-0000-0000-000000000002';
  s3 uuid := '5f000000-0000-0000-0000-000000000003';
begin
  d := morning_day_create(c, '2030-01-07', '[{"kind":"bag","name":"整理今天書包"},{"kind":"submit","name":"繳交聯絡簿＋作業"}]');
  ex1 := morning_item_add(d, 'extra', '國習訂正', 'L2', '1f000000-0000-0000-0000-000000000001');
  ex2 := morning_item_add(d, 'extra', '寫心得', '', null);
  ex3 := morning_item_add(d, 'extra', '全員完成', '', null);
  -- 打卡（測試日在未來，算準時）
  perform morning_set_done(ex1, s1, true);
  perform morning_set_done(ex2, s1, true);
  perform morning_set_done(ex3, s1, true); perform morning_set_done(ex3, s2, true); perform morning_set_done(ex3, s3, true);
  perform morning_set_leave(d, s3, true);
  insert into ids values ('day', d), ('ex1', ex1), ('ex2', ex2), ('ex3', ex3);
  -- 老師自己開的任務：格 4 全班完成／免交、格 5 有人沒交、格 6 是明天的
  t := task_create(c, 4, '剪貼', '2030-01-07', null, '');
  perform task_set_done(t, s1, true); perform task_set_done(t, s2, true); perform task_set_exempt(t, s3, true);
  insert into ids values ('t4', t);
  t := task_create(c, 5, '數習', '2030-01-07', null, 'p.30');
  perform task_set_done(t, s1, true); perform task_set_exempt(t, s2, true);
  insert into ids values ('t5', t);
  t := task_create(c, 6, '明天的', '2030-01-08', null, '');
  insert into ids values ('t6', t);
end $$;

reset role;
do $$
declare n int; ex1 uuid := (select v from ids where k = 'ex1'); ex2 uuid := (select v from ids where k = 'ex2');
  ex3 uuid := (select v from ids where k = 'ex3'); t1 uuid; t2 uuid;
  owner uuid := '00000000-0000-0000-0000-0000000000f1'; c uuid := '0c000000-0000-0000-0000-0000000000f1';
  s1 uuid := '5f000000-0000-0000-0000-000000000001'; s3 uuid := '5f000000-0000-0000-0000-000000000003';
  at0950 timestamptz := (date '2030-01-07' + time '09:50') at time zone 'Asia/Taipei';
  at1000 timestamptz := (date '2030-01-07' + time '10:00') at time zone 'Asia/Taipei';
begin
  assert _checkin_flow(owner, at0950) = 0, '09:55 前不搬';
  assert _checkin_flow('00000000-0000-0000-0000-0000000000f2', at1000) = 0, '別的老師不會動到這班';
  n := _checkin_flow(owner, at1000);
  assert n = 2, format('應搬 2 項（全員完成的不搬），實際 %s', n);
  select moved_task_id into t1 from morning_items where id = ex1;
  select moved_task_id into t2 from morning_items where id = ex2;
  assert (select slot from checkin_tasks where id = t1) = 2 and (select slot from checkin_tasks where id = t2) = 3, '搬到空的格子（2、3）';
  assert (select name || '|' || note from checkin_tasks where id = t1) = '國習訂正|L2', '名稱與內容帶過去';
  assert (select auto_transfer and morning_item_id = ex1 from checkin_tasks where id = t1), '記住來源';
  assert (select state from checkin_task_marks where task_id = t1 and student_id = s1) = 'done', '已完成的帶著打勾';
  assert (select done_at is not null from checkin_task_marks where task_id = t1 and student_id = s1), '完成時間帶過去';
  assert (select state from checkin_task_marks where task_id = t1 and student_id = s3) = 'pending', '請假的照樣要交';
  assert (select moved_at is null from morning_items where id = ex3), '全員完成的留在早上';
  assert _checkin_flow(owner, at1000) = 0, '搬過不會再搬';
  insert into ids values ('t1', t1), ('t2', t2);
end $$;

-- 搬走的項目：早上打卡台不能再打卡；6 格都滿時新加的留在早上
set local role authenticated;
do $$
declare ex1 uuid := (select v from ids where k = 'ex1'); ex4 uuid; t1 uuid := (select v from ids where k = 't1');
  s2 uuid := '5f000000-0000-0000-0000-000000000002';
begin
  begin
    perform morning_set_done(ex1, s2, true);
    assert false, '搬走的項目不能在早上打卡';
  exception when invalid_parameter_value then null;
  end;
  perform task_set_done(t1, s2, true);  -- 白天在一般打卡台補交
  ex4 := morning_item_add((select v from ids where k = 'day'), 'extra', '格子滿了', '', null);
  insert into ids values ('ex4', ex4);
end $$;
reset role;
do $$
declare owner uuid := '00000000-0000-0000-0000-0000000000f1';
begin
  assert _checkin_flow(owner, (date '2030-01-07' + time '10:30') at time zone 'Asia/Taipei') = 0, '6 格都滿：不搬';
  assert (select moved_at is null from morning_items where id = (select v from ids where k = 'ex4')), '留在早上打卡台';
end $$;

-- 17:05
do $$
declare n int; owner uuid := '00000000-0000-0000-0000-0000000000f1'; c uuid := '0c000000-0000-0000-0000-0000000000f1';
  s1 uuid := '5f000000-0000-0000-0000-000000000001'; s2 uuid := '5f000000-0000-0000-0000-000000000002';
  s3 uuid := '5f000000-0000-0000-0000-000000000003';
  at1700 timestamptz := (date '2030-01-07' + time '17:00') at time zone 'Asia/Taipei';
  at1706 timestamptz := (date '2030-01-07' + time '17:06') at time zone 'Asia/Taipei';
  a uuid;
begin
  assert _checkin_flow(owner, at1700) = 0, '17:05 前不轉';
  n := _checkin_flow(owner, at1706);
  assert n = 5, format('應處理 4 項任務＋早上那天，實際 %s', n);
  assert (select array_agg(slot order by slot) from checkin_tasks where class_id = c and status = 'open') = '{1,6}',
    '舊任務（手動）與明天的任務留著，其他清出格子';
  assert (select count(distinct batch_id) from checkin_tasks where class_id = c and status = 'archived') = 1, '同一班一個批次';
  -- 早上從清單選的：放在那一項（國習），說明照抄名稱＋日期
  select id into a from homework_assignments where class_id = c and item_id = '1f000000-0000-0000-0000-000000000001';
  assert (select note from homework_assignments where id = a) = '國習訂正（1/7 早修）', format('說明照抄並註記日期，實際 %s', (select note from homework_assignments where id = a));
  assert (select string_agg(status, ',' order by student_id) from homework_checks where assignment_id = a) = 'done,done,missing',
    '早上完成、白天補交都算已交；請假缺交';
  assert exists (select 1 from homework_assignments x join homework_items i on i.id = x.item_id
                 where x.class_id = c and i.subject = '其他' and i.name = '早修任務' and x.note = '寫心得（1/7 早修）'), '比對不到的放其他／早修任務';
  -- 老師開的：全班完成或免交的不轉；有人沒交的比對名稱（數習 → 數學／數習），備註也照抄
  assert not exists (select 1 from homework_assignments where note like '剪貼%'), '全班完成的不轉';
  select x.id into a from homework_assignments x where x.class_id = c and x.item_id = '1f000000-0000-0000-0000-000000000002' and x.note = '數習 p.30（1/7 任務）';
  assert a is not null, '老師開的任務比對到數習';
  assert (select string_agg(status, ',' order by student_id) from homework_checks where assignment_id = a) = 'done,done,missing', '免交算已交';
  assert (select transfer_summary->>'missing' from checkin_tasks where id = (select v from ids where k = 't5')) = '1', '記下轉了幾人';
  -- 早上打卡台：封存；沒搬走的「格子滿了」照舊轉；搬走的不重複轉
  assert (select status from morning_days where id = (select v from ids where k = 'day')) = 'archived', '早上 17:05 封存';
  assert (select count(*) from homework_assignments where class_id = c and note = '格子滿了（1/7 早修）') = 1, '沒搬走的照舊轉';
  assert (select count(*) from homework_assignments where class_id = c and (note like '國習訂正%' or note like '寫心得%')) = 2, '搬走的不重複轉';
  assert (select count(*) from homework_assignments where class_id = c) = 4, '共 4 份作業';
  assert _checkin_flow(owner, at1706) = 0, '轉過不會再轉';
  -- 「其他／早修任務」只建一次
  assert (select count(*) from homework_items where owner_id = owner and subject = '其他' and name = '早修任務') = 1, '項目只有一個';
  -- 明天（2030-01-08）沒有開打卡台＝假日：不轉
  assert _checkin_flow(owner, (date '2030-01-08' + time '17:06') at time zone 'Asia/Taipei') = 0, '沒有上課的日子不轉';
end $$;

-- 臨時停課（災防假）：不搬、不轉，早上打卡台只封存
set local role authenticated;
do $$
declare d uuid; ex uuid; t uuid; sem uuid; c uuid := '0c000000-0000-0000-0000-0000000000f1';
begin
  insert into semesters (class_id, name, start_date, end_date) values (c, '測試', '2030-01-01', '2030-01-31') returning id into sem;
  insert into semester_off_days (semester_id, date, reason) values (sem, '2030-01-09', '災防假');
  d := morning_day_create(c, '2030-01-09', '[{"kind":"bag","name":"整理今天書包"}]');
  ex := morning_item_add(d, 'extra', '訂正國習', '', null);
  insert into ids values ('offday', d), ('offex', ex);
  -- 格子：清出一格給停課日的任務
  perform task_archive(array[(select v from ids where k = 't6')], 'single');
  t := task_create(c, 6, '停課日的任務', '2030-01-09', null, '');
  insert into ids values ('offtask', t);
end $$;
reset role;
do $$
declare owner uuid := '00000000-0000-0000-0000-0000000000f1'; c uuid := '0c000000-0000-0000-0000-0000000000f1'; n int;
begin
  assert _checkin_flow(owner, (date '2030-01-09' + time '10:00') at time zone 'Asia/Taipei') = 0, '停課日不搬';
  n := _checkin_flow(owner, (date '2030-01-09' + time '17:06') at time zone 'Asia/Taipei');
  assert n = 1, format('停課日只封存早上那天，實際 %s', n);
  assert (select status from checkin_tasks where id = (select v from ids where k = 'offtask')) = 'open', '停課日的任務不轉';
  assert (select status from morning_days where id = (select v from ids where k = 'offday')) = 'archived', '早上打卡台封存';
  assert not exists (select 1 from homework_assignments where note like '訂正國習（1/9%'), '停課日不轉作業小管家';
end $$;

-- 比對：打字的「訂正國習」→ 國語／國習（最長的名稱優先，不會配到「國」）
do $$
declare owner uuid := '00000000-0000-0000-0000-0000000000f1'; i uuid;
begin
  assert _checkin_homework_item(owner, '訂正國習', null, false) = '1f000000-0000-0000-0000-000000000001', '訂正國習 → 國習';
  i := _checkin_homework_item(owner, '寫週記', null, false);
  assert (select subject || '/' || name from homework_items where id = i) = '其他/打卡任務', '比對不到 → 其他／打卡任務';
  assert _checkin_note('訂正國習', '2030-12-01', false) = '訂正國習（12/1 任務）', '說明格式';
end $$;

-- 沒登入的畫面補做什麼都不做；登入者只處理自己的
select set_config('request.jwt.claim.sub', '', true);
set local role authenticated;
do $$ begin assert morning_transfer_mine() = 0, '沒登入不做'; end $$;
do $$ begin
  begin
    perform _checkin_flow(null, now());
    assert false, '登入者不能直接呼叫流程';
  exception when insufficient_privilege then null;
  end;
end $$;
-- 格子上限 6
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', true);
do $$ begin
  begin
    perform task_create('0c000000-0000-0000-0000-0000000000f1', 7, '第七格', null, null, '');
    assert false, '不能超過 6 格';
  exception when check_violation then null;
  end;
end $$;
rollback;
\echo 'checkin_flow: PASSED'
