-- MUMU 撲滿：設定同步（只能讀寫自己的班級）、加碼後的分數可以存
\set ON_ERROR_STOP 1
begin;
insert into auth.users values ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000a2');
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
insert into classes (id, name, school_year) values ('0c000000-0000-0000-0000-0000000000a1', '311', 115);
insert into students (id, class_id, student_no, name_zh) values ('5a000000-0000-0000-0000-000000000001', '0c000000-0000-0000-0000-0000000000a1', 1, '甲');
insert into score_settings (class_id, smiles, step, sign) values ('0c000000-0000-0000-0000-0000000000a1', 2, 5, 'plus')
  on conflict (class_id) do update set smiles = excluded.smiles;
update score_settings set smiles = 3 where class_id = '0c000000-0000-0000-0000-0000000000a1';
do $$ begin
  assert (select smiles from score_settings) = 3, '可以更新笑臉';
  perform score_add('0c000000-0000-0000-0000-0000000000a1', '5a000000-0000-0000-0000-000000000001', 20);
  assert (select delta from score_events) = 20, '加碼後的分數可以存';
  begin
    update score_settings set smiles = 6;
    assert false, '笑臉最多 5 個';
  exception when check_violation then null;
  end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
do $$ begin
  assert not exists (select 1 from score_settings), '別的老師看不到';
  begin
    insert into score_settings (class_id, smiles) values ('0c000000-0000-0000-0000-0000000000a1', 1);
    assert false, '別人的班級不能寫';
  exception when insufficient_privilege or unique_violation then null;
  end;
end $$;
rollback;
\echo 'score_settings: PASSED'
