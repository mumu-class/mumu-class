-- 課堂互動房間（學生平板不登入）與課堂計分器
\set ON_ERROR_STOP 1
begin;
insert into auth.users values ('00000000-0000-0000-0000-0000000000f1'), ('00000000-0000-0000-0000-0000000000f2');
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', true);
insert into classes (id, name, school_year) values ('0c000000-0000-0000-0000-0000000000f1', '311', 115);
insert into students (id, class_id, student_no, name_zh) values
  ('5f000000-0000-0000-0000-000000000001', '0c000000-0000-0000-0000-0000000000f1', 1, '甲'),
  ('5f000000-0000-0000-0000-000000000002', '0c000000-0000-0000-0000-0000000000f1', 2, '乙');

create temp table t (k text primary key, v text);
grant all on t to anon, authenticated;
do $$
declare r jsonb; s jsonb;
begin
  r := room_open('0c000000-0000-0000-0000-0000000000f1', 'buzz', '{"seats":[1,2],"phase":"idle"}');
  assert (r->>'code') ~ '^[A-HJ-NP-Z2-9]{6}$', '代碼格式';
  insert into t values ('code', r->>'code'), ('id', r->>'id');
  s := room_set_state((r->>'id')::uuid, '{"seats":[1,2],"phase":"ready","round":1}', 2000);
  assert (room_open('0c000000-0000-0000-0000-0000000000f1', 'cards', '{"picked":[]}'))->>'code' is not null, '朗讀卡遙控房間';
  begin perform room_open('0c000000-0000-0000-0000-0000000000f1', 'xxx', '{}'); assert false; exception when invalid_parameter_value then null; end;
  assert (s->>'version')::int = 2 and (s->>'go_at') is not null, '設定狀態並由伺服器決定開始時間';
end $$;

-- 學生（未登入）
reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$
declare c text := (select v from t where k = 'code'); r jsonb; i int; denied boolean := false;
begin
  r := room_peek(c, 0);
  assert r->>'kind' = 'buzz' and (r->'state'->>'round')::int = 1 and r->'state'->'go_at' is not null, '學生看得到房間狀態';
  assert room_peek(c, 2)->'state' = 'null'::jsonb or room_peek(c, 2)->'state' is null, '版本沒變不重傳狀態';
  assert room_peek('AAAAAA', 0) is null, '錯的代碼回傳 null';
  assert room_peek('bad code', 0) is null;
  assert (room_submit(c, 'devA1234', 1, 'press', 1, ''))->>'ok' = 'true', '可以按';
  assert (room_submit(c, 'devB1234', 9, 'press', 1, ''))->>'reason' = 'seat', '不在名單的座號不收';
  assert (room_submit(c, 'devA1234', 1, 'answer', 1, repeat('長', 500)))->>'ok' = 'true', '太長的內容截斷';
  for i in 1..25 loop r := room_submit(c, 'devC1234', 2, 'press', 1, ''); end loop;
  assert r->>'reason' = 'slow', '同一台裝置太頻繁會被擋';
  -- 未登入不能直接讀寫資料表、不能用老師的 RPC
  begin perform 1 from room_events limit 1; exception when insufficient_privilege then denied := true; end;
  assert denied, '未登入不能讀事件'; denied := false;
  begin perform 1 from class_rooms limit 1; exception when insufficient_privilege then denied := true; end;
  assert denied, '未登入不能讀房間'; denied := false;
  begin perform 1 from students limit 1; exception when insufficient_privilege then denied := true; end;
  assert denied, '未登入不能讀學生'; denied := false;
  begin insert into room_events (room_id, owner_id, device, kind) values ((select v from t where k='id')::uuid, '00000000-0000-0000-0000-0000000000f1', 'xxxx', 'press');
  exception when insufficient_privilege then denied := true; end;
  assert denied, '未登入不能直接寫入'; denied := false;
  begin perform room_close((select v from t where k='id')::uuid); exception when insufficient_privilege then denied := true; end;
  assert denied, '未登入不能關房間'; denied := false;
  begin perform score_add('0c000000-0000-0000-0000-0000000000f1', '5f000000-0000-0000-0000-000000000001', 5); exception when insufficient_privilege then denied := true; end;
  assert denied, '未登入不能加分';
end $$;

-- 老師讀事件、關房間
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', true);
do $$
declare rid uuid := (select v from t where k = 'id')::uuid; c text := (select v from t where k = 'code');
begin
  assert (select count(*) from room_events where room_id = rid and seat = 1) = 2, '老師讀得到事件';
  assert (select char_length(body) from room_events where room_id = rid and kind = 'answer') = 200, '內容最多 200 字';
  perform room_close(rid);
  assert room_peek(c, 0) is null, '關閉後學生看不到';
  assert (room_submit(c, 'devA1234', 1, 'press', 1, ''))->>'reason' = 'closed', '關閉後不能送';
end $$;

-- 計分器
do $$
declare cls uuid := '0c000000-0000-0000-0000-0000000000f1'; s1 uuid := '5f000000-0000-0000-0000-000000000001'; s2 uuid := '5f000000-0000-0000-0000-000000000002';
begin
  perform score_add(cls, s1, 10); perform score_add(cls, s1, 5); perform score_add(cls, s2, -1);
  -- 笑臉加碼後可以是其他數字（2026-12-20 起），但不能是 0 或超過 1000
  begin perform score_add(cls, s1, 0); assert false, '不能是 0'; exception when check_violation then null; end;
  begin perform score_add(cls, s1, 1001); assert false, '不能超過 1000'; exception when check_violation then null; end;
  perform score_undo(cls);
  assert (select sum(delta) from score_events where class_id = cls and undone_at is null and cleared_at is null) = 15, '復原最後一筆';
  assert score_reset(cls) = 3, '重置標記全部';
  assert (select count(*) from score_events where class_id = cls) = 3, '紀錄保留不刪除';
  assert not exists (select 1 from score_events where class_id = cls and cleared_at is null), '重置後沒有有效紀錄';
end $$;

-- 其他老師
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f2', true);
do $$
begin
  assert not exists (select 1 from room_events) and not exists (select 1 from class_rooms) and not exists (select 1 from score_events), '其他老師看不到';
  begin perform room_open('0c000000-0000-0000-0000-0000000000f1', 'cloud', '{}'); assert false; exception when insufficient_privilege then null; end;
  begin perform room_set_state((select v from t where k='id')::uuid, '{}', null); assert false; exception when insufficient_privilege then null; end;
  begin perform score_add('0c000000-0000-0000-0000-0000000000f1', '5f000000-0000-0000-0000-000000000001', 5); assert false; exception when insufficient_privilege then null; end;
end $$;
rollback;
\echo 'class_rooms_scores: PASSED'
