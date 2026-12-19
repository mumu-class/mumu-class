-- 直接清除進行中的任務：刪掉任務、打卡與操作歷程，留下 audit；已封存不能刪；別人的不能刪
\set ON_ERROR_STOP 1
begin;
insert into auth.users values ('00000000-0000-0000-0000-0000000000d1'), ('00000000-0000-0000-0000-0000000000d2');
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
insert into classes (id, name, school_year) values ('0c000000-0000-0000-0000-0000000000d1', '311', 115);
insert into students (id, class_id, student_no, name_zh) values
  ('5d000000-0000-0000-0000-000000000001', '0c000000-0000-0000-0000-0000000000d1', 1, '甲'),
  ('5d000000-0000-0000-0000-000000000002', '0c000000-0000-0000-0000-0000000000d1', 2, '乙');

do $$
declare t1 uuid; t2 uuid;
begin
  t1 := task_create('0c000000-0000-0000-0000-0000000000d1', 1, '打錯的任務', null, null, '');
  t2 := task_create('0c000000-0000-0000-0000-0000000000d1', 2, '要封存的任務', null, null, '');
  perform task_set_done(t1, '5d000000-0000-0000-0000-000000000001', true);
  perform task_discard(t1);
  assert not exists (select 1 from checkin_tasks where id = t1), '任務應刪除';
  assert not exists (select 1 from checkin_task_marks where task_id = t1), '打卡應一起刪除';
  assert not exists (select 1 from checkin_events where task_id = t1), '操作歷程應一起刪除';
  assert exists (select 1 from audit_log where table_name = 'checkin_tasks' and op = 'DISCARD' and row_id = t1
                 and jsonb_array_length(old_row->'marks') = 2), '刪除前內容應留在 audit_log';
  assert (select count(*) from checkin_tasks where id = t2) = 1, '其他任務不受影響';
  perform task_archive(array[t2], 'single');
  begin
    perform task_discard(t2);
    assert false, '已封存的任務不能清除';
  exception when invalid_parameter_value then null;
  end;
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
do $$
declare t uuid;
begin
  select id into t from checkin_tasks limit 1;
  assert t is null, '其他老師看不到任務';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
do $$
declare t uuid;
begin
  t := task_create('0c000000-0000-0000-0000-0000000000d1', 3, '別人不能刪', null, null, '');
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
  begin
    perform task_discard(t);
    assert false, '別人的任務不能清除';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
\echo 'task_discard: PASSED'
