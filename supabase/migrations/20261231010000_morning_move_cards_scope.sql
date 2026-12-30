-- 12/30 老師回饋：
-- 1. 早上打卡台：老師可以手動把某一項「現在移到一般打卡台」，不用等到 09:55（搬法和 09:55 自動搬一樣）
-- 2. 大風吹朗讀卡：抽籤範圍（不抽的卡）存在 tool_prefs，所有裝置同步
-- 只新增欄位與函式，不改既有資料。

alter table public.tool_prefs add column cards_exclude text[] not null default '{}' check (cardinality(cards_exclude) <= 100);

create function public.morning_move_now(p_item_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare it morning_items; d morning_days; v_pending int; v_slot int; v_task uuid;
  v_today date := (now() at time zone 'Asia/Taipei')::date;
begin
  select * into it from morning_items where id = p_item_id for update;
  if not found then raise exception 'checkin_not_found' using errcode = 'P0002'; end if;
  d := _morning_open_day(it.day_id);
  if it.moved_at is not null then raise exception 'checkin_moved' using errcode = '22023'; end if;
  if it.kind <> 'extra' then raise exception 'morning_fixed_item' using errcode = '22023'; end if;
  if d.date <> v_today then raise exception 'morning_not_today' using errcode = '22023'; end if;
  select count(*) into v_pending from students s
    where s.class_id = d.class_id and s.left_at is null
      and not exists (select 1 from morning_marks m where m.item_id = it.id and m.student_id = s.id)
      and not exists (select 1 from morning_exempts e where e.item_id = it.id and e.student_id = s.id);
  if v_pending = 0 then raise exception 'morning_all_done' using errcode = '22023'; end if;
  select min(g) into v_slot from generate_series(1, 6) g
    where not exists (select 1 from checkin_tasks x where x.class_id = d.class_id and x.status = 'open' and x.slot = g);
  if v_slot is null then raise exception 'checkin_slots_full' using errcode = '22023'; end if;
  insert into checkin_tasks (owner_id, class_id, slot, name, task_date, note, auto_transfer, morning_item_id, homework_item_id)
  values (d.owner_id, d.class_id, v_slot, it.name, v_today, it.detail, true, it.id, it.homework_item_id)
  returning id into v_task;
  insert into checkin_task_marks (owner_id, task_id, student_id, student_no, name_zh, state, done_at)
  select d.owner_id, v_task, s.id, s.student_no, s.name_zh,
         case when m.student_id is not null then 'done' when e.student_id is not null then 'exempt' else 'pending' end, m.done_at
  from students s left join morning_marks m on m.item_id = it.id and m.student_id = s.id
    left join morning_exempts e on e.item_id = it.id and e.student_id = s.id
  where s.class_id = d.class_id and s.left_at is null;
  update morning_items set moved_at = now(), moved_task_id = v_task where id = it.id;
  return jsonb_build_object('task_id', v_task, 'slot', v_slot, 'pending', v_pending);
end $$;

revoke all on function public.morning_move_now(uuid) from public, anon;
grant execute on function public.morning_move_now(uuid) to authenticated;
