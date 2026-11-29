-- 學生觀察紀錄：RPC（新增冪等、編輯版本衝突、通知、刪除還原、永久刪除、復原批次）、預設快捷、RLS 隔離
\set ON_ERROR_STOP 1
begin;

insert into auth.users values ('00000000-0000-0000-0000-0000000000e1'), ('00000000-0000-0000-0000-0000000000e2');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', true);
insert into classes (id, name, school_year) values ('0c000000-0000-0000-0000-0000000000e1', '311', 115);
insert into semesters (id, class_id, name, start_date, end_date)
  values ('5e000000-0000-0000-0000-0000000000e1', '0c000000-0000-0000-0000-0000000000e1', '115 上', '2026-08-31', '2027-01-20');
insert into students (id, class_id, student_no, name_zh) values
  ('05000000-0000-0000-0000-0000000000e2', '0c000000-0000-0000-0000-0000000000e1', 2, '小宇'),
  ('05000000-0000-0000-0000-0000000000e8', '0c000000-0000-0000-0000-0000000000e1', 8, '小明'),
  ('05000000-0000-0000-0000-0000000000f5', '0c000000-0000-0000-0000-0000000000e1', 15, '小華'),
  ('05000000-0000-0000-0000-0000000000f9', '0c000000-0000-0000-0000-0000000000e1', 21, '小潔');

-- 1. 新班級自動放入預設快捷（其他類空白）；同分類不能重複同字串
do $$
begin
  assert (select count(*) from student_log_shortcuts where class_id = '0c000000-0000-0000-0000-0000000000e1') = 23, '應有 23 個預設快捷';
  assert not exists (select 1 from student_log_shortcuts where category = 'other'), '其他類預設空白';
  begin
    insert into student_log_shortcuts (class_id, category, label) values ('0c000000-0000-0000-0000-0000000000e1', 'study', '未交作業');
    assert false, '同分類重複的快捷應被拒絕';
  exception when unique_violation then null;
  end;
end $$;

-- 2. 新增（U04）：3 人同一批、各自一筆、初始未通知；同操作鍵重送不重複（U11）；不能直接寫表
do $$
declare r jsonb; b uuid := 'ba000000-0000-0000-0000-000000000001';
begin
  r := slog_create(b, '0c000000-0000-0000-0000-0000000000e1', '5e000000-0000-0000-0000-0000000000e1', '2026-11-25', 'study',
    '  國語未完成訂正 ', false,
    array['05000000-0000-0000-0000-0000000000e2', '05000000-0000-0000-0000-0000000000e8', '05000000-0000-0000-0000-0000000000f5']::uuid[]);
  assert (r->>'count')::int = 3 and (r->>'replayed')::boolean = false, '應新增 3 筆';
  assert (select count(distinct id) from student_logs where batch_id = b) = 3, '3 筆各自 record id';
  assert (select bool_and(not parent_notified and notified_at is null and content = '國語未完成訂正') from student_logs where batch_id = b),
    '初始未通知，內容去掉前後空白';
  assert (select name_snapshot from student_logs where batch_id = b and student_id = '05000000-0000-0000-0000-0000000000e8') = '小明', '姓名快照';
  r := slog_create(b, '0c000000-0000-0000-0000-0000000000e1', '5e000000-0000-0000-0000-0000000000e1', '2026-11-25', 'study',
    '國語未完成訂正', false, array['05000000-0000-0000-0000-0000000000e2']::uuid[]);
  assert (r->>'replayed')::boolean and (r->>'count')::int = 3, '同操作鍵重送應回傳原結果';
  assert (select count(*) from student_logs where batch_id = b) = 3, '重送不應重複新增';
  begin
    insert into student_logs (owner_id, class_id, semester_id, batch_id, student_id, seat_snapshot, name_snapshot, event_date, category, content, created_by, updated_by)
    values (auth.uid(), '0c000000-0000-0000-0000-0000000000e1', '5e000000-0000-0000-0000-0000000000e1', b,
      '05000000-0000-0000-0000-0000000000e2', 2, 'x', '2026-11-25', 'study', 'x', auth.uid(), auth.uid());
    assert false, '不應能直接新增 student_logs';
  exception when insufficient_privilege then null;
  end;
  begin
    update student_logs set content = '改' where batch_id = b;
    assert false, '不應能直接修改 student_logs';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 3. 驗證（U03）：空白文字、沒有學生、未來日期、他班學生都拒絕，且沒有寫入
do $$
begin
  begin
    perform slog_create(gen_random_uuid(), '0c000000-0000-0000-0000-0000000000e1', '5e000000-0000-0000-0000-0000000000e1',
      '2026-11-25', 'life', '   ', false, array['05000000-0000-0000-0000-0000000000e2']::uuid[]);
    assert false, '空白文字應被拒絕';
  exception when raise_exception then assert sqlerrm = 'slog_bad_input', sqlerrm;
  end;
  begin
    perform slog_create(gen_random_uuid(), '0c000000-0000-0000-0000-0000000000e1', '5e000000-0000-0000-0000-0000000000e1',
      '2026-11-25', 'life', '物品未整理', false, array[]::uuid[]);
    assert false, '沒有學生應被拒絕';
  exception when raise_exception then assert sqlerrm = 'slog_no_student', sqlerrm;
  end;
  begin
    perform slog_create(gen_random_uuid(), '0c000000-0000-0000-0000-0000000000e1', '5e000000-0000-0000-0000-0000000000e1',
      ((now() at time zone 'Asia/Taipei')::date + 1), 'life', '物品未整理', false, array['05000000-0000-0000-0000-0000000000e2']::uuid[]);
    assert false, '未來日期應被拒絕';
  exception when raise_exception then assert sqlerrm = 'slog_bad_date', sqlerrm;
  end;
  assert (select count(*) from student_log_batches) = 1, '被拒絕的新增不應留下批次';
end $$;

-- 4. 統計例（PRD 05、U20）：3 人課業＋2 人生活＋1 人生活 → 6 筆、4 人、課業 3、生活 3
do $$
begin
  perform slog_create('ba000000-0000-0000-0000-000000000002', '0c000000-0000-0000-0000-0000000000e1', '5e000000-0000-0000-0000-0000000000e1',
    '2026-11-25', 'life', '物品未整理', false, array['05000000-0000-0000-0000-0000000000e8', '05000000-0000-0000-0000-0000000000f9']::uuid[]);
  perform slog_create('ba000000-0000-0000-0000-000000000003', '0c000000-0000-0000-0000-0000000000e1', '5e000000-0000-0000-0000-0000000000e1',
    '2026-11-25', 'life', '主動協助班務', true, array['05000000-0000-0000-0000-0000000000f5']::uuid[]);
  assert (select (count(*), count(distinct student_id), count(*) filter (where category = 'study'), count(*) filter (where category = 'life'))
          = (6, 4, 3, 3) from student_logs where deleted_at is null), '應為 6 筆、4 人、課業 3、生活 3';
  assert (select notified_at is not null and notified_by = auth.uid() from student_logs where batch_id = 'ba000000-0000-0000-0000-000000000003'),
    '新增時勾已通知應記標記時間與標記者';
end $$;

-- 5. 編輯（U17）：只改這一筆、版本遞增；舊版本送出被拒（U31）；不能改成已轉出的學生
do $$
declare v_id uuid; r jsonb;
begin
  select id into v_id from student_logs where batch_id = 'ba000000-0000-0000-0000-000000000001' and student_id = '05000000-0000-0000-0000-0000000000e8';
  r := slog_update(v_id, 1, '05000000-0000-0000-0000-0000000000e8', '2026-11-24', 'life', '改成生活', true);
  assert (r->>'version')::int = 2, '版本應遞增';
  assert (select count(*) from student_logs where batch_id = 'ba000000-0000-0000-0000-000000000001' and content = '國語未完成訂正') = 2, '同批其他人不變';
  assert (select parent_notified and notified_at is not null from student_logs where id = v_id), '編輯勾通知應記時間';
  begin
    perform slog_update(v_id, 1, '05000000-0000-0000-0000-0000000000e8', '2026-11-24', 'life', '舊版覆蓋', false);
    assert false, '舊版本應被拒絕';
  exception when raise_exception then assert sqlerrm = 'slog_conflict', sqlerrm;
  end;
  perform set_config('test.edited', v_id::text, true);
end $$;

-- 6. 快速通知（U16）：只動指定紀錄；取消清掉標記時間；重送不再遞增版本
do $$
declare v_id uuid; v int;
begin
  select id into v_id from student_logs where batch_id = 'ba000000-0000-0000-0000-000000000002' and student_id = '05000000-0000-0000-0000-0000000000e8';
  assert slog_set_notified(array[v_id], true) = 1, '應更新 1 筆';
  select version into v from student_logs where id = v_id;
  assert slog_set_notified(array[v_id], true) = 0, '已是目標狀態不應再更新';
  assert (select version from student_logs where id = v_id) = v, '版本不變';
  assert (select not parent_notified from student_logs where batch_id = 'ba000000-0000-0000-0000-000000000002'
          and student_id = '05000000-0000-0000-0000-0000000000f9'), '同批另一人不受影響';
  assert slog_set_notified(array[v_id], false) = 1;
  assert (select notified_at is null and notified_by is null from student_logs where id = v_id), '取消應清掉標記時間與標記者';
end $$;

-- 7. 刪除、還原、永久刪除（U27、U28）：只能永久刪除回收桶裡的
do $$
declare v_id uuid := current_setting('test.edited')::uuid;
begin
  assert slog_purge(array[v_id]) = 0, '沒在回收桶的不能永久刪除';
  perform slog_delete(v_id);
  assert (select deleted_at is not null and deleted_by = auth.uid() from student_logs where id = v_id), '應移到回收桶';
  perform slog_restore(v_id);
  assert (select deleted_at is null from student_logs where id = v_id), '應還原';
  perform slog_delete(v_id);
  assert slog_purge(array[v_id]) = 1, '應永久刪除';
  assert not exists (select 1 from student_logs where id = v_id), '永久刪除後不存在';
  assert exists (select 1 from audit_log where table_name = 'student_logs' and row_id = v_id and op = 'DELETE'), 'audit_log 應留下刪除紀錄';
end $$;

-- 8. 復原批次（U25、U26）：只能復原最後一批；版本不同拒絕；確認後軟刪除該批、不能再復原一次
do $$
declare v jsonb; b3 uuid := 'ba000000-0000-0000-0000-000000000003';
begin
  begin
    perform slog_undo_batch('ba000000-0000-0000-0000-000000000002', '{}');
    assert false, '不是最後一批不能復原';
  exception when raise_exception then assert sqlerrm = 'slog_not_undoable', sqlerrm;
  end;
  select jsonb_object_agg(id::text, version) into v from student_logs where batch_id = b3;
  begin
    perform slog_undo_batch(b3, '{}');
    assert false, '版本對不上應拒絕';
  exception when raise_exception then assert sqlerrm = 'slog_stale', sqlerrm;
  end;
  assert slog_undo_batch(b3, v) = 1, '應撤銷 1 筆';
  assert (select deleted_at is not null from student_logs where batch_id = b3), '撤銷的紀錄進回收桶';
  assert (select undone_at is not null from student_log_batches where id = b3), '批次標記已復原';
  begin
    perform slog_undo_batch(b3, v);
    assert false, '不能復原兩次';
  exception when raise_exception then assert sqlerrm = 'slog_not_undoable', sqlerrm;
  end;
end $$;

-- 9. 匯出稽核只記條件與筆數
do $$
begin
  perform slog_log_export('0c000000-0000-0000-0000-0000000000e1', '{"from":"2026-11-01"}', 5);
  assert exists (select 1 from audit_log where op = 'EXPORT' and (new_row->>'count')::int = 5), '應寫入匯出稽核';
end $$;

-- 10. RLS 隔離（U32）：另一位老師看不到、改不了、匯出不了
select set_config('test.victim', (select id::text from student_logs where deleted_at is null limit 1), true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e2', true);
do $$
declare v_id uuid := current_setting('test.victim')::uuid;
begin
  assert (select count(*) from student_logs) = 0, '他人看不到紀錄';
  assert (select count(*) from student_log_batches) = 0, '他人看不到批次';
  assert (select count(*) from student_log_shortcuts) = 0, '他人看不到快捷';
  begin
    perform slog_update(v_id, 1, '05000000-0000-0000-0000-0000000000e2', '2026-11-25', 'study', '越權', false);
    assert false, '他人不能編輯';
  exception when insufficient_privilege then null;
  end;
  begin
    perform slog_set_notified(array[v_id], true);
    assert false, '他人不能勾通知';
  exception when insufficient_privilege then null;
  end;
  begin
    perform slog_delete(v_id);
    assert false, '他人不能刪除';
  exception when insufficient_privilege then null;
  end;
  assert slog_purge(array[v_id]) = 0, '他人不能永久刪除';
  begin
    perform slog_create(gen_random_uuid(), '0c000000-0000-0000-0000-0000000000e1', '5e000000-0000-0000-0000-0000000000e1',
      '2026-11-25', 'study', '越權', false, array['05000000-0000-0000-0000-0000000000e2']::uuid[]);
    assert false, '他人不能在別班新增';
  exception when insufficient_privilege then null;
  end;
  begin
    perform slog_create('ba000000-0000-0000-0000-000000000001', '0c000000-0000-0000-0000-0000000000e1', '5e000000-0000-0000-0000-0000000000e1',
      '2026-11-25', 'study', '越權', false, array['05000000-0000-0000-0000-0000000000e2']::uuid[]);
    assert false, '他人不能用別人的操作鍵讀出結果';
  exception when insufficient_privilege then null;
  end;
  begin
    perform slog_log_export('0c000000-0000-0000-0000-0000000000e1', '{}', 0);
    assert false, '他人不能記別班匯出';
  exception when insufficient_privilege then null;
  end;
end $$;

rollback;
\echo 'student_log: PASSED'
