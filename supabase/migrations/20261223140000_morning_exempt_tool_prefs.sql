-- 12/23 老師回饋：
-- 1. 早上打卡台：每一項、每位學生可以分開設定「免打卡」（例如只有某一項提早完成），和一般打卡台的免交一樣
--    - 免打卡的人不算沒完成：09:55 搬到任務打卡時是「免交」，17:05 轉作業小管家時記成已完成（不算缺交）
-- 2. 工具箱的排列順序存在雲端，所有裝置同步
-- 只新增表、函式，並更新兩個搬移函式的判斷；不改既有資料。

create table public.morning_exempts (
  item_id uuid not null references public.morning_items on delete cascade,
  student_id uuid not null references public.students,
  owner_id uuid not null references auth.users on delete cascade,
  day_id uuid not null references public.morning_days on delete cascade,
  created_at timestamptz not null default now(),
  primary key (item_id, student_id)
);
create index morning_exempts_day on public.morning_exempts (day_id);
alter table public.morning_exempts enable row level security;
create policy owner_read on public.morning_exempts for select to authenticated using (owner_id = auth.uid());
revoke all on public.morning_exempts from anon, authenticated;
grant select on public.morning_exempts to authenticated;

create function public.morning_set_exempt(p_item_id uuid, p_student_id uuid, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare it morning_items; d morning_days;
begin
  select * into it from morning_items where id = p_item_id;
  if not found then raise exception 'checkin_not_found' using errcode = 'P0002'; end if;
  d := _morning_open_day(it.day_id);
  if it.moved_at is not null then raise exception 'checkin_moved' using errcode = '22023'; end if;
  if not exists (select 1 from students s where s.id = p_student_id and s.class_id = d.class_id) then
    raise exception 'checkin_not_found' using errcode = 'P0002';
  end if;
  if p_on then
    insert into morning_exempts (item_id, student_id, owner_id, day_id) values (it.id, p_student_id, d.owner_id, d.id)
    on conflict do nothing;
  else
    delete from morning_exempts where item_id = it.id and student_id = p_student_id;
  end if;
  return jsonb_build_object('exempt', p_on);
end $$;

create or replace function public._morning_transfer(p_day morning_days) returns jsonb
language plpgsql security definer set search_path = public as $$
declare it morning_items; v_item uuid; v_assign uuid; v_pending int; v_out jsonb := '[]'::jsonb;
begin
  for it in select * from morning_items where day_id = p_day.id and kind = 'extra' and moved_at is null order by sort_order loop
    select count(*) into v_pending from students s
      where s.class_id = p_day.class_id and s.left_at is null
        and not exists (select 1 from morning_marks m where m.item_id = it.id and m.student_id = s.id)
        and not exists (select 1 from morning_exempts e where e.item_id = it.id and e.student_id = s.id);
    if v_pending = 0 then continue; end if;
    v_item := _checkin_homework_item(p_day.owner_id, it.name, it.homework_item_id, true);
    insert into homework_assignments (owner_id, class_id, item_id, note, assigned_date)
    values (p_day.owner_id, p_day.class_id, v_item, _checkin_note(it.name, p_day.date, true), p_day.date)
    returning id into v_assign;
    insert into homework_checks (owner_id, assignment_id, student_id, status)
    select p_day.owner_id, v_assign, s.id,
           case when exists (select 1 from morning_marks m where m.item_id = it.id and m.student_id = s.id)
                  or exists (select 1 from morning_exempts e where e.item_id = it.id and e.student_id = s.id) then 'done' else 'missing' end
    from students s where s.class_id = p_day.class_id and s.left_at is null;
    v_out := v_out || jsonb_build_object('item', it.name, 'assignment_id', v_assign, 'missing', v_pending);
  end loop;
  update morning_days set status = 'archived', archived_at = now(), transferred_at = now(), transfer_summary = v_out
  where id = p_day.id;
  return v_out;
end $$;

create or replace function public._checkin_flow(p_owner uuid, p_now timestamptz) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_local timestamp := p_now at time zone 'Asia/Taipei';
  v_today date := (p_now at time zone 'Asia/Taipei')::date;
  it morning_items; t checkin_tasks; d morning_days; c record;
  v_pending int; v_slot int; v_task uuid; v_batch uuid; n int := 0;
begin
  -- 1. 期限到、17:05 前：今天還有人沒完成的加項搬到一般打卡台
  if v_local::time < time '17:05' then
    for it in
      select i.* from morning_items i join morning_days md on md.id = i.day_id
      where md.status = 'open' and md.date = v_today and i.kind = 'extra' and i.moved_at is null
        and v_local::time >= i.deadline and (p_owner is null or md.owner_id = p_owner)
        and not _checkin_is_off_day(md.class_id, md.date)
      order by i.class_id, i.sort_order, i.id
      for update of i skip locked
    loop
      select count(*) into v_pending from students s
        where s.class_id = it.class_id and s.left_at is null
          and not exists (select 1 from morning_marks m where m.item_id = it.id and m.student_id = s.id)
          and not exists (select 1 from morning_exempts e where e.item_id = it.id and e.student_id = s.id);
      if v_pending = 0 then continue; end if;   -- 全班完成：留在早上打卡台
      select min(g) into v_slot from generate_series(1, 6) g
        where not exists (select 1 from checkin_tasks x where x.class_id = it.class_id and x.status = 'open' and x.slot = g);
      if v_slot is null then continue; end if;  -- 6 格都滿：留在早上打卡台，17:05 照舊轉作業小管家
      begin
        insert into checkin_tasks (owner_id, class_id, slot, name, task_date, note, auto_transfer, morning_item_id, homework_item_id)
        values (it.owner_id, it.class_id, v_slot, it.name, v_today, it.detail, true, it.id, it.homework_item_id)
        returning id into v_task;
      exception when unique_violation then
        continue;  -- 同一時間老師剛好在那格新增任務：下一輪再搬
      end;
      insert into checkin_task_marks (owner_id, task_id, student_id, student_no, name_zh, state, done_at)
      select it.owner_id, v_task, s.id, s.student_no, s.name_zh,
             case when m.student_id is not null then 'done' when e.student_id is not null then 'exempt' else 'pending' end, m.done_at
      from students s left join morning_marks m on m.item_id = it.id and m.student_id = s.id
        left join morning_exempts e on e.item_id = it.id and e.student_id = s.id
      where s.class_id = it.class_id and s.left_at is null;
      update morning_items set moved_at = p_now, moved_task_id = v_task where id = it.id;
      n := n + 1;
    end loop;
  end if;

  -- 2. 17:05：一般打卡台（上線後建立的）轉作業小管家並封存，每班一個批次
  for c in
    select distinct x.class_id from checkin_tasks x
    where x.status = 'open' and x.auto_transfer and (p_owner is null or x.owner_id = p_owner)
      and _checkin_task_is_due(x, p_now)
  loop
    v_batch := null;
    for t in
      select x.* from checkin_tasks x
      where x.class_id = c.class_id and x.status = 'open' and x.auto_transfer and _checkin_task_is_due(x, p_now)
      order by x.slot
      for update skip locked
    loop
      if v_batch is null then
        insert into checkin_batches (owner_id, class_id, kind, title)
        values (t.owner_id, t.class_id, 'round', to_char(v_today, 'YYYY-MM-DD') || ' 任務紀錄（17:05 自動）')
        returning id into v_batch;
      end if;
      perform _checkin_task_transfer(t, v_batch);
      n := n + 1;
    end loop;
  end loop;

  -- 3. 早上打卡台：日期早於今天，或今天 17:05 後封存
  for d in
    select * from morning_days where status = 'open' and (p_owner is null or owner_id = p_owner)
      and (date < v_today or (date = v_today and v_local::time >= time '17:05'))
    for update skip locked
  loop
    if _checkin_is_off_day(d.class_id, d.date) then
      -- 臨時停課的那天：只封存，不轉作業小管家
      update morning_days set status = 'archived', archived_at = now(), transferred_at = now(), transfer_summary = '[]'::jsonb
      where id = d.id;
    else
      perform _morning_transfer(d);
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- 工具箱排列（每班一份，所有裝置同步）
create table public.tool_prefs (
  class_id uuid primary key references public.classes on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  tool_order text[] not null default '{}' check (cardinality(tool_order) <= 60),
  updated_at timestamptz not null default now()
);
create trigger set_updated_at before update on public.tool_prefs for each row execute function public.set_updated_at();
alter table public.tool_prefs enable row level security;
create policy owner_all on public.tool_prefs for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and exists (select 1 from public.classes c where c.id = class_id and c.owner_id = auth.uid()));
revoke all on public.tool_prefs from anon, authenticated;
grant select, insert, update on public.tool_prefs to authenticated;

revoke all on function public.morning_set_exempt(uuid, uuid, boolean) from public, anon;
grant execute on function public.morning_set_exempt(uuid, uuid, boolean) to authenticated;
revoke all on function public._morning_transfer(morning_days), public._checkin_flow(uuid, timestamptz) from public, anon, authenticated;
