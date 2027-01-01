-- 1/2 老師確認：三個打卡台合併成一個打卡台
-- 1. 早上的項目不再 09:55 搬到一般打卡台；一般打卡台、早上加做轉作業小管家的時間 17:05 → 17:10
-- 2. 中午 17:00 封存改成 13:35 結算封存；早修固定項目 17:10、中午固定項目 13:35 還沒完成，每項在撲滿扣 50（原因：早修打卡／中午打卡）
-- 3. 全班免：早上、中午、任務每一項都可以一鍵全班免
-- 4. 撲滿「復原上一步」只復原手動加扣分
-- 5. 早修固定項目改成老師可以設定（checkin_settings.morning_fixed）；一般打卡台一天最多 12 項
-- 只新增欄位、函式並更新判斷；已經有的紀錄、分數完全不動（扣分只算 2027-01-03 以後的日子）。

alter table public.checkin_settings add column morning_fixed jsonb not null
  default '[{"kind":"submit","name":"繳交聯絡簿＋作業"},{"kind":"bag","name":"整理今天書包"}]'::jsonb
  check (jsonb_typeof(morning_fixed) = 'array' and jsonb_array_length(morning_fixed) <= 8);
alter table public.noon_day_items add column class_exempt boolean not null default false;
-- 自動扣分記是哪一天（中午是 noon_days.id、早上是 morning_days.id），補標中午不在時可以準確取消
alter table public.score_events add column ref_id uuid;
create index score_events_ref on public.score_events (ref_id) where ref_id is not null;

alter table public.checkin_tasks drop constraint checkin_tasks_slot_check;
alter table public.checkin_tasks add constraint checkin_tasks_slot_check check (slot between 1 and 12);

-- 中午結算時間：2027-01-03 起 13:35（1/2 老師需求），之前的日子維持 17:00（舊紀錄照舊規則）
create function public._noon_cutoff(p_date date) returns time
language sql immutable set search_path = public as $$
  select case when p_date >= date '2027-01-03' then time '13:35' else time '17:00' end
$$;
revoke all on function public._noon_cutoff(date) from public, anon;
grant execute on function public._noon_cutoff(date) to authenticated;

-- 一般打卡台、早上打卡台的每日結算：2027-01-03 起 17:10，之前 17:05
create function public._checkin_close(p_date date) returns time
language sql immutable set search_path = public as $$
  select case when p_date >= date '2027-01-03' then time '17:10' else time '17:05' end
$$;
revoke all on function public._checkin_close(date) from public, anon;
grant execute on function public._checkin_close(date) to authenticated;

create or replace function public._checkin_flow(p_owner uuid, p_now timestamptz) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_local timestamp := p_now at time zone 'Asia/Taipei';
  v_today date := (p_now at time zone 'Asia/Taipei')::date;
  it morning_items; t checkin_tasks; d morning_days; c record;
  v_pending int; v_slot int; v_task uuid; v_batch uuid; n int := 0;
begin
  -- 1/2 起：早上的項目不再 09:55 搬到一般打卡台（合併成一個打卡台，項目整天留在原處）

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
        values (t.owner_id, t.class_id, 'round', to_char(v_today, 'YYYY-MM-DD') || ' 任務紀錄（17:10 自動）')
        returning id into v_batch;
      end if;
      perform _checkin_task_transfer(t, v_batch);
      n := n + 1;
    end loop;
  end loop;

  -- 3. 早上打卡台：日期早於今天，或今天 17:10 後封存
  for d in
    select * from morning_days where status = 'open' and (p_owner is null or owner_id = p_owner)
      and (date < v_today or (date = v_today and v_local::time >= _checkin_close(v_today)))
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

create or replace function public._checkin_task_is_due(x checkin_tasks, p_now timestamptz) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from (
      select md.date from morning_days md where md.class_id = x.class_id
      union
      select nd.date from noon_days nd where nd.class_id = x.class_id
    ) sd
    where sd.date >= coalesce(x.due_date, x.task_date)
      and not _checkin_is_off_day(x.class_id, sd.date)
      and ((sd.date + _checkin_close(sd.date)) at time zone 'Asia/Taipei') <= p_now
      and x.created_at < ((sd.date + _checkin_close(sd.date)) at time zone 'Asia/Taipei')
  )
$$;

create or replace function public._morning_transfer(p_day morning_days) returns jsonb
language plpgsql security definer set search_path = public as $$
declare it morning_items; v_item uuid; v_assign uuid; v_pending int; v_out jsonb := '[]'::jsonb; v_pen int;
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
  -- 1/2 老師需求：早修固定項目（書包、繳交）17:10 還沒完成，每項在撲滿扣 50（原因：早修打卡）。
  -- 請假、免打卡（含全班免）不扣；逾時完成不扣。整組都沒有人打過卡，當作那天沒有進行，不扣。
  if p_day.date >= date '2027-01-03' and exists (select 1 from morning_marks m join morning_items i on i.id = m.item_id where i.day_id = p_day.id and i.kind in ('bag','submit')) then
    insert into score_events (owner_id, class_id, student_id, delta, reason, ref_id)
    select p_day.owner_id, p_day.class_id, s.id, -50, '早修打卡', p_day.id
    from morning_items fi
    join students s on s.class_id = p_day.class_id and s.left_at is null
    where fi.day_id = p_day.id and fi.kind in ('bag','submit')
      and not exists (select 1 from morning_marks m where m.item_id = fi.id and m.student_id = s.id)
      and not exists (select 1 from morning_exempts e where e.item_id = fi.id and e.student_id = s.id)
      and not exists (select 1 from morning_leaves l where l.day_id = p_day.id and l.student_id = s.id);
    get diagnostics v_pen = row_count;
  end if;
  v_out := v_out || jsonb_build_object('penalty', coalesce(v_pen, 0));
  update morning_days set status = 'archived', archived_at = now(), transferred_at = now(), transfer_summary = v_out
  where id = p_day.id;
  return v_out;
end $$;

create or replace function public._noon_ensure_day(p_class_id uuid, p_at timestamptz) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_date date := (p_at at time zone 'Asia/Taipei')::date;
  v_id uuid;
begin
  select id into v_id from noon_days where class_id = p_class_id and date = v_date;
  if found then return v_id; end if;
  if (p_at at time zone 'Asia/Taipei')::time >= _noon_cutoff((p_at at time zone 'Asia/Taipei')::date) then raise exception 'noon_no_day'; end if;

  -- 兩台裝置同時第一次寫入時，後到的在 on conflict 等前一筆提交後改讀現有的那天
  insert into noon_days (owner_id, class_id, date, scheduled_archive_at)
  values (auth.uid(), p_class_id, v_date, (v_date + _noon_cutoff(v_date)) at time zone 'Asia/Taipei')
  on conflict (class_id, date) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from noon_days where class_id = p_class_id and date = v_date;
    return v_id;
  end if;

  insert into noon_day_items (owner_id, day_id, template_id, name, deadline, sort_order)
  select auth.uid(), v_id, n.id, n.name, n.deadline, n.sort_order
  from noon_items n where n.class_id = p_class_id and n.archived_at is null;
  insert into noon_day_students (owner_id, day_id, student_id, student_no, name_zh)
  select auth.uid(), v_id, s.id, s.student_no, s.name_zh
  from students s where s.class_id = p_class_id and s.left_at is null;
  insert into noon_marks (owner_id, day_item_id, student_id, day_id)
  select auth.uid(), di.id, ds.student_id, v_id
  from noon_day_items di
  join noon_day_students ds on ds.day_id = di.day_id
  where di.day_id = v_id;
  return v_id;
end $$;


create or replace function public.noon_compute_summary(p_day_id uuid) returns jsonb
language sql stable set search_path = public as $$
  with st as (
    select student_id, student_no, name_zh, on_leave
    from noon_day_students where day_id = p_day_id and removed_at is null
  ), it as (
    select id, template_id, name, deadline, sort_order from noon_day_items where day_id = p_day_id and not class_exempt
  ), mk as (
    select m.day_item_id, m.student_id, m.result
    from noon_marks m
    join st on st.student_id = m.student_id and not st.on_leave
    where m.day_id = p_day_id
  ), item_rows as (
    select it.*,
      (select count(*) from mk where mk.day_item_id = it.id and mk.result = 'ontime')::int as ontime,
      (select count(*) from mk where mk.day_item_id = it.id and mk.result = 'late')::int as late,
      (select count(*) from st where not st.on_leave)::int as total,
      (select count(*) from st where st.on_leave)::int as leave_n
    from it
  ), student_rows as (
    select st.*,
      case when st.on_leave then 0
           else (select count(*) from mk where mk.student_id = st.student_id and mk.result = 'ontime')::int end as ontime,
      case when st.on_leave then 0
           else (select count(*) from mk where mk.student_id = st.student_id and mk.result = 'late')::int end as late,
      case when st.on_leave then 0 else (select count(*) from it)::int end as total
    from st
  )
  select jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'day_item_id', id, 'template_id', template_id, 'name', name,
        'deadline', to_char(deadline, 'HH24:MI'), 'sort_order', sort_order,
        'ontime', ontime, 'late', late, 'pending', total - ontime - late, 'leave', leave_n, 'total', total
      ) order by sort_order, id) from item_rows), '[]'::jsonb),
    'students', coalesce((
      select jsonb_agg(jsonb_build_object(
        'student_id', student_id, 'student_no', student_no, 'name_zh', name_zh, 'on_leave', on_leave,
        'ontime', ontime, 'late', late, 'pending', total - ontime - late, 'total', total
      ) order by student_no, student_id) from student_rows), '[]'::jsonb),
    'overall', jsonb_build_object(
      'ontime', coalesce((select sum(ontime) from item_rows), 0)::int,
      'late', coalesce((select sum(late) from item_rows), 0)::int,
      'pending', coalesce((select sum(total - ontime - late) from item_rows), 0)::int,
      'total', coalesce((select sum(total) from item_rows), 0)::int,
      'students', (select count(*) from st)::int,
      'leave_students', (select count(*) from st where on_leave)::int,
      'items', (select count(*) from it)::int
    )
  )
$$;


create or replace function public._noon_archive_due(p_owner uuid, p_at timestamptz, p_min_delay interval, p_by text)
returns int language plpgsql security definer set search_path = public as $$
declare d record; v_n int := 0;
begin
  for d in
    select id, class_id, owner_id, date, scheduled_archive_at from noon_days
    where status = 'open' and p_at >= scheduled_archive_at + p_min_delay
      and (p_owner is null or owner_id = p_owner)
    order by scheduled_archive_at
    for update skip locked
  loop
    -- 1/2 老師需求：中午固定項目 13:35 還沒完成，每項在撲滿扣 50（原因：中午打卡）。
    -- 中午不在、全天請假、全班免的項目不扣；逾時完成不扣；放假日不扣；整天都沒有人打過卡也不扣（當作沒有進行）。
    if d.date >= date '2027-01-03' and not _checkin_is_off_day(d.class_id, d.date)
       and exists (select 1 from noon_marks m where m.day_id = d.id and m.result <> 'pending') then
      insert into score_events (owner_id, class_id, student_id, delta, reason, ref_id)
      select d.owner_id, d.class_id, m.student_id, -50, '中午打卡', d.id
      from noon_marks m
      join noon_day_items di on di.id = m.day_item_id and not di.class_exempt
      join noon_day_students ds on ds.day_id = m.day_id and ds.student_id = m.student_id and not ds.on_leave and ds.removed_at is null
      join students s on s.id = m.student_id and s.left_at is null
      where m.day_id = d.id and m.result = 'pending';
    end if;
    update noon_days set
      final_summary = noon_compute_summary(d.id),
      status = 'archived',
      archived_at = p_at,
      archived_by = coalesce(p_by, case when p_at - d.scheduled_archive_at <= interval '15 minutes' then 'schedule' else 'catchup' end)
    where id = d.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;


create or replace function public._noon_write_mark(p_class_id uuid, p_template_id uuid, p_student_id uuid, p_target text, p_at timestamptz)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  d noon_days; di noon_day_items; ds noon_day_students; m noon_marks;
  v_day_id uuid; v_result text; v_done_at timestamptz; v_source text; v_event bigint;
begin
  perform _checkin_class_owner(p_class_id);
  -- 13:35 之後一律拒絕（1/2 起中午 13:35 結算），就算排程還沒跑
  if (p_at at time zone 'Asia/Taipei')::time >= _noon_cutoff((p_at at time zone 'Asia/Taipei')::date) then raise exception 'noon_closed'; end if;
  v_day_id := _noon_ensure_day(p_class_id, p_at);  -- 先取 id 再讀，同一句 SQL 看不到函式剛建立的列
  select * into d from noon_days where id = v_day_id for share;
  if d.status <> 'open' then raise exception 'noon_closed'; end if;
  select * into di from noon_day_items where day_id = d.id and template_id = p_template_id;
  if not found then raise exception 'noon_no_item'; end if;
  select * into ds from noon_day_students where day_id = d.id and student_id = p_student_id;
  if not found or ds.removed_at is not null then raise exception 'checkin_no_student'; end if;
  if ds.on_leave then raise exception 'noon_on_leave'; end if;
  select * into m from noon_marks where day_item_id = di.id and student_id = p_student_id for update;
  if not found then raise exception 'checkin_no_student'; end if;

  if (p_target = 'cancel' and m.result = 'pending') or (p_target <> 'cancel' and m.result <> 'pending') then
    return jsonb_build_object('result', m.result, 'done_at', m.done_at, 'source', m.source,
                              'event_id', null, 'day_id', d.id);
  end if;

  if p_target = 'cancel' then
    v_result := 'pending'; v_done_at := null; v_source := null;
  else
    v_done_at := p_at;
    v_source := case when p_target = 'fill' then 'teacher' else 'student' end;
    v_result := case
      when p_target = 'fill' then 'late'
      when date_trunc('minute', p_at at time zone 'Asia/Taipei')::time <= di.deadline then 'ontime'
      else 'late' end;
  end if;

  update noon_marks set result = v_result, done_at = v_done_at, source = v_source
  where day_item_id = di.id and student_id = p_student_id;
  insert into checkin_events (owner_id, class_id, series, day_id, day_item_id, student_id, action, prev, next, actor, at)
  values (auth.uid(), p_class_id, 'noon', d.id, di.id, p_student_id,
          case p_target when 'done' then 'done' when 'cancel' then 'cancel' else 'teacher_fill' end,
          jsonb_build_object('result', m.result, 'done_at', m.done_at, 'source', m.source),
          jsonb_build_object('result', v_result, 'done_at', v_done_at, 'source', v_source),
          case when p_target = 'fill' then 'teacher' else 'student' end, p_at)
  returning id into v_event;
  return jsonb_build_object('result', v_result, 'done_at', v_done_at, 'source', v_source,
                            'event_id', v_event, 'day_id', d.id);
end $$;

create or replace function public._noon_set_leave(p_class_id uuid, p_date date, p_student_id uuid, p_on_leave boolean, p_at timestamptz)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d noon_days; ds noon_day_students; v_day_id uuid; v_event bigint;
begin
  perform _checkin_class_owner(p_class_id);
  select * into d from noon_days where class_id = p_class_id and date = p_date for update;
  if not found then
    if p_date <> (p_at at time zone 'Asia/Taipei')::date or (p_at at time zone 'Asia/Taipei')::time >= _noon_cutoff((p_at at time zone 'Asia/Taipei')::date) then
      raise exception 'noon_no_day';
    end if;
    v_day_id := _noon_ensure_day(p_class_id, p_at);
    select * into d from noon_days where id = v_day_id for update;
  end if;
  select * into ds from noon_day_students where day_id = d.id and student_id = p_student_id for update;
  if not found or ds.removed_at is not null then raise exception 'checkin_no_student'; end if;
  if ds.on_leave = p_on_leave then
    return jsonb_build_object('on_leave', ds.on_leave, 'event_id', null, 'day_id', d.id);
  end if;

  update noon_day_students set on_leave = p_on_leave where day_id = d.id and student_id = p_student_id;
  if d.status = 'archived' then
    update noon_days set final_summary = noon_compute_summary(d.id), revised_at = p_at where id = d.id;
  end if;
  insert into checkin_events (owner_id, class_id, series, day_id, student_id, action, prev, next, actor, at)
  values (auth.uid(), p_class_id, 'noon', d.id, p_student_id, case when p_on_leave then 'leave' else 'unleave' end,
          jsonb_build_object('on_leave', ds.on_leave), jsonb_build_object('on_leave', p_on_leave), 'teacher', p_at)
  returning id into v_event;
  return jsonb_build_object('on_leave', p_on_leave, 'event_id', v_event, 'day_id', d.id);
end $$;

create or replace function public.noon_today(p_class_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_at timestamptz := now();
  v_date date := (now() at time zone 'Asia/Taipei')::date;
  d noon_days;
begin
  perform _checkin_class_owner(p_class_id);
  select * into d from noon_days where class_id = p_class_id and date = v_date;
  return jsonb_build_object(
    'now', v_at, 'date', v_date,
    'after_cutoff', (v_at at time zone 'Asia/Taipei')::time >= _noon_cutoff(v_date),
    'day_id', d.id, 'status', d.status,
    'version', (select count(*) from checkin_events where day_id = d.id)::int
  );
end $$;

create or replace function public.noon_set_away(p_class_id uuid, p_date date, p_student_id uuid, p_on boolean, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; v_reason text := case when p_on then nullif(left(btrim(coalesce(p_reason, '')), 12), '') else null end;
begin
  r := public._noon_set_leave(p_class_id, p_date, p_student_id, p_on, now());
  update noon_day_students set leave_reason = v_reason
  where day_id = (r->>'day_id')::uuid and student_id = p_student_id and leave_reason is distinct from v_reason;
  -- 已結算的日子補標「中午不在」：那天這位學生的「中午打卡」扣分一起取消（撲滿看得到取消紀錄）
  if p_on then
    update score_events set undone_at = now()
    where ref_id = (r->>'day_id')::uuid and student_id = p_student_id and reason = '中午打卡' and undone_at is null and cleared_at is null;
  end if;
  return r || jsonb_build_object('leave_reason', v_reason);
end $$;

-- 一般打卡台最多 12 項（原本 6 格）
create or replace function public.morning_move_now(p_item_id uuid) returns jsonb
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
  select min(g) into v_slot from generate_series(1, 12) g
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

-- 撲滿「復原上一步」只復原手動加扣分；打卡自動扣分（ref_id 有值）不會被復原（1/2 老師確認：要沖銷就直接給分數）
create or replace function public.score_undo(p_class_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform _checkin_class_owner(p_class_id);
  select id into v_id from score_events where class_id = p_class_id and undone_at is null and cleared_at is null and ref_id is null
    order by created_at desc, id desc limit 1 for update;
  if v_id is not null then update score_events set undone_at = now() where id = v_id; end if;
  return v_id;
end $$;

-- 全班免（早上的一項）：所有在籍學生都免打卡；取消時整項的免打卡都拿掉
create function public.morning_set_exempt_all(p_item_id uuid, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare it morning_items; d morning_days; n int;
begin
  select * into it from morning_items where id = p_item_id;
  if not found then raise exception 'checkin_not_found' using errcode = 'P0002'; end if;
  d := _morning_open_day(it.day_id);
  if it.moved_at is not null then raise exception 'checkin_moved' using errcode = '22023'; end if;
  if p_on then
    insert into morning_exempts (item_id, student_id, owner_id, day_id)
    select it.id, s.id, d.owner_id, d.id from students s where s.class_id = d.class_id and s.left_at is null
    on conflict do nothing;
  else
    delete from morning_exempts where item_id = it.id;
  end if;
  get diagnostics n = row_count;
  return jsonb_build_object('on', p_on, 'changed', n);
end $$;

-- 全班免（任務打卡的一項）：還沒完成的都改成免交；取消時免交的改回未完成（已完成的不動）
create function public.task_set_exempt_all(p_task_id uuid, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t checkin_tasks; n int;
begin
  select * into t from checkin_tasks where id = p_task_id and owner_id = auth.uid() for update;
  if not found then raise exception 'checkin_forbidden' using errcode = '42501'; end if;
  if t.status <> 'open' then raise exception 'checkin_archived'; end if;
  with ch as (
    update checkin_task_marks set state = case when p_on then 'exempt' else 'pending' end, done_at = null
    where task_id = p_task_id and removed_at is null and state = case when p_on then 'pending' else 'exempt' end
    returning student_id, case when p_on then 'pending' else 'exempt' end as prev
  )
  insert into checkin_events (owner_id, class_id, series, task_id, student_id, action, prev, next, actor)
  select auth.uid(), t.class_id, 'task', p_task_id, ch.student_id, case when p_on then 'exempt' else 'unexempt' end,
         jsonb_build_object('state', ch.prev, 'done_at', null), jsonb_build_object('state', case when p_on then 'exempt' else 'pending' end, 'done_at', null), 'teacher'
  from ch;
  get diagnostics n = row_count;
  return jsonb_build_object('on', p_on, 'changed', n);
end $$;

-- 全班免（中午的一項，今天）：那天還沒建立就先建立；封存後不能改
create function public.noon_set_class_exempt(p_class_id uuid, p_template_id uuid, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_day uuid; d noon_days;
begin
  perform _checkin_class_owner(p_class_id);
  v_day := _noon_ensure_day(p_class_id, now());
  select * into d from noon_days where id = v_day;
  if d.status <> 'open' then raise exception 'noon_archived' using errcode = '22023'; end if;
  update noon_day_items set class_exempt = p_on where day_id = v_day and template_id = p_template_id;
  if not found then raise exception 'checkin_not_found' using errcode = 'P0002'; end if;
  return jsonb_build_object('on', p_on, 'day_id', v_day);
end $$;

revoke all on function public.morning_set_exempt_all(uuid, boolean), public.task_set_exempt_all(uuid, boolean),
  public.noon_set_class_exempt(uuid, uuid, boolean) from public, anon;
grant execute on function public.morning_set_exempt_all(uuid, boolean), public.task_set_exempt_all(uuid, boolean),
  public.noon_set_class_exempt(uuid, uuid, boolean) to authenticated;
revoke all on function public._morning_transfer(morning_days), public._checkin_flow(uuid, timestamptz),
  public._checkin_task_is_due(checkin_tasks, timestamptz), public._noon_ensure_day(uuid, timestamptz),
  public._noon_archive_due(uuid, timestamptz, interval, text) from public, anon, authenticated;
