-- 班級看板：第一次儲存、版本衝突、不能直接寫表、不能存別人的班級、RLS 隔離、修改留下 audit
\set ON_ERROR_STOP 1
begin;

insert into auth.users values ('00000000-0000-0000-0000-0000000000b1'), ('00000000-0000-0000-0000-0000000000b2');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
insert into classes (id, name, school_year) values ('0c000000-0000-0000-0000-0000000000b1', '311', 115);

-- 1. 第一次儲存（version 0）建立一列並回傳 1；同時另一台也用 version 0 存，回傳 -1
do $$
begin
  assert board_save('0c000000-0000-0000-0000-0000000000b1', '{"schemaVersion":2,"title":"A"}', 0) = 1, '第一次儲存應回傳 1';
  assert board_save('0c000000-0000-0000-0000-0000000000b1', '{"schemaVersion":2,"title":"B"}', 0) = -1, '已有資料時以 0 儲存應衝突';
  assert (select state->>'title' from board_states where class_id = '0c000000-0000-0000-0000-0000000000b1') = 'A', '衝突不應覆蓋';
end $$;

-- 2. 依版本更新；用舊版本儲存會衝突且不覆蓋；更新前的內容留在 audit_log
do $$
begin
  assert board_save('0c000000-0000-0000-0000-0000000000b1', '{"schemaVersion":2,"title":"C"}', 1) = 2, '依版本更新應回傳 2';
  assert board_save('0c000000-0000-0000-0000-0000000000b1', '{"schemaVersion":2,"title":"D"}', 1) = -1, '舊版本應衝突';
  assert (select state->>'title' from board_states where class_id = '0c000000-0000-0000-0000-0000000000b1') = 'C', '衝突不應覆蓋';
  assert exists (select 1 from audit_log where table_name = 'board_states' and old_row->'state'->>'title' = 'A'), '舊內容應留在 audit_log';
end $$;

-- 3. 登入者不能直接寫表（只能走 RPC）
do $$
begin
  begin
    update board_states set state = '{"x":1}' where class_id = '0c000000-0000-0000-0000-0000000000b1';
    assert false, '不應能直接修改 board_states';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 4. 另一位老師看不到、也存不了別人的班級
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', true);
do $$
begin
  assert not exists (select 1 from board_states), '其他老師不應讀到看板';
  begin
    perform board_save('0c000000-0000-0000-0000-0000000000b1', '{"schemaVersion":2}', 2);
    assert false, '不應能存別人的班級';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 5. 只能存物件
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
do $$
begin
  begin
    perform board_save('0c000000-0000-0000-0000-0000000000b1', '[1,2]', 2);
    assert false, '陣列不應能儲存';
  exception when check_violation then null;
  end;
end $$;

rollback;
\echo 'class_board: PASSED'
