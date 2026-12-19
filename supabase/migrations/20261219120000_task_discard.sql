-- 直接清除進行中的任務（不封存）：老師輸入錯的任務可以整筆刪掉，不會留在封存紀錄裡。
-- 只能清除「進行中」的任務；已封存的任務不能刪。
-- 刪除前把任務與每位學生的打卡狀態寫進 audit_log（table_name = 'checkin_tasks'，op = 'DISCARD'），需要時可以找回。
-- 只新增一個 RPC，不修改既有資料表。

create function public.task_discard(p_task_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t checkin_tasks;
begin
  select * into t from checkin_tasks where id = p_task_id for update;
  if not found then raise exception 'checkin_not_found' using errcode = 'P0002'; end if;
  perform _checkin_class_owner(t.class_id);
  if t.status <> 'open' then raise exception 'checkin_archived' using errcode = '22023'; end if;
  insert into audit_log (owner_id, table_name, row_id, op, old_row, new_row)
  values (t.owner_id, 'checkin_tasks', t.id, 'DISCARD',
          to_jsonb(t) || jsonb_build_object('marks',
            coalesce((select jsonb_agg(to_jsonb(m) order by m.student_no) from checkin_task_marks m where m.task_id = t.id), '[]'::jsonb)),
          null);
  -- 打卡狀態與操作歷程隨任務一起刪除（外鍵 on delete cascade）
  delete from checkin_tasks where id = t.id;
end $$;

revoke all on function public.task_discard(uuid) from public, anon;
grant execute on function public.task_discard(uuid) to authenticated;
