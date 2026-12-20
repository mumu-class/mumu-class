-- 打卡流程串接（老師需求 2026-12-20）：
--  1. 早上打卡台的「今天加做」到期限（預設 09:55）還有人沒完成 → 搬到一般打卡台（已完成的帶著打勾）
--  2. 一般打卡台改成 6 格
--  3. 每個上課日 17:05：一般打卡台的任務，還有人沒完成的在作業小管家新增一項（完成、免交＝已交；
--     沒完成、請假＝缺交），然後自動封存、清出格子；全班完成的直接封存
--     放到哪個作業項目：比對名稱（例如「訂正國習」→ 國語的「國習」），找不到才放「其他／早修任務」或「其他／打卡任務」；
--     每次都是一份新的作業，說明照抄打卡台上的完整名稱並註記日期，例如「訂正國習（12/21 早修）」「數習 p.30（12/21 任務）」
--  5. 臨時停課（災防假，記在課程規劃的「自訂不上課日」）：不搬、不轉
--  4. 早上打卡台改在 17:05 封存（書包、聯絡簿不轉；沒搬走的加項照舊轉作業小管家）
-- 只新增欄位與函式，不改既有資料：上線前已經在一般打卡台上的任務 auto_transfer = false，維持手動封存。

-- ───────────── 一般打卡台：6 格 ─────────────
alter table public.checkin_tasks drop constraint checkin_tasks_slot_check;
alter table public.checkin_tasks add constraint checkin_tasks_slot_check check (slot between 1 and 6);

-- 既有列補 false（手動封存），之後新建的預設 true（17:05 自動轉）
alter table public.checkin_tasks add column auto_transfer boolean not null default false;
alter table public.checkin_tasks alter column auto_transfer set default true;
-- 從早上打卡台搬來的：記住來源與作業清單項目（不設外鍵，避免刪除早上項目時去動已封存的任務）
alter table public.checkin_tasks add column morning_item_id uuid;
alter table public.checkin_tasks add column homework_item_id uuid;
alter table public.checkin_tasks add column transfer_summary jsonb;

alter table public.morning_items add column moved_at timestamptz;
alter table public.morning_items add column moved_task_id uuid;

-- 這班這天是不是「自訂不上課日」（例如臨時的災防假）
create function public._checkin_is_off_day(p_class_id uuid, p_date date) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from semester_off_days o join semesters se on se.id = o.semester_id
                 where se.class_id = p_class_id and o.date = p_date)
$$;

-- ───────────── 任務是否到了 17:05 ─────────────
-- 「上課日」＝那天早上或中午打卡台有開（有 morning_days 或 noon_days）；假日不會轉。
-- 必須是建立之後的第一個上課日 17:05 起，且不早於截止日（沒有截止日就看任務日期）。
create function public._checkin_task_is_due(x checkin_tasks, p_now timestamptz) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from (
      select md.date from morning_days md where md.class_id = x.class_id
      union
      select nd.date from noon_days nd where nd.class_id = x.class_id
    ) sd
    where sd.date >= coalesce(x.due_date, x.task_date)
      and not _checkin_is_off_day(x.class_id, sd.date)
      and ((sd.date + time '17:05') at time zone 'Asia/Taipei') <= p_now
      and x.created_at < ((sd.date + time '17:05') at time zone 'Asia/Taipei')
  )
$$;

-- 轉到哪個作業項目：早上從作業清單選的就用那一項；否則比對名稱（打卡台名稱裡含有的最長項目名稱，例如
-- 「訂正國習」→「國習」，同樣長度依 國語、數學、自然、社會、其他 的順序）；都找不到才放「其他／早修任務｜打卡任務」
create function public._checkin_homework_item(p_owner uuid, p_name text, p_hint uuid, p_morning boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_item uuid; v_fallback text := case when p_morning then '早修任務' else '打卡任務' end;
begin
  select id into v_item from homework_items where id = p_hint and owner_id = p_owner and archived_at is null;
  if v_item is not null then return v_item; end if;
  select id into v_item from homework_items
    where owner_id = p_owner and archived_at is null and char_length(btrim(name)) >= 2
      and position(btrim(name) in p_name) > 0
    order by char_length(btrim(name)) desc,
             array_position(array['國語','數學','自然','社會','其他'], subject) nulls last, sort_order, created_at
    limit 1;
  if v_item is not null then return v_item; end if;
  select id into v_item from homework_items
    where owner_id = p_owner and subject = '其他' and name = v_fallback and archived_at is null;
  if v_item is null then
    insert into homework_items (owner_id, subject, name, sort_order) values (p_owner, '其他', v_fallback, 9999)
    on conflict do nothing returning id into v_item;
    if v_item is null then
      select id into v_item from homework_items
        where owner_id = p_owner and subject = '其他' and name = v_fallback and archived_at is null;
    end if;
  end if;
  return v_item;
end $$;

-- 作業說明：完整名稱＋（月/日 早修｜任務）
create function public._checkin_note(p_name text, p_date date, p_morning boolean) returns text
language sql immutable as $$
  select btrim(p_name) || '（' || extract(month from p_date)::int || '/' || extract(day from p_date)::int
         || case when p_morning then ' 早修' else ' 任務' end || '）'
$$;

-- ───────────── 一項任務：轉作業小管家＋封存 ─────────────
create function public._checkin_task_transfer(t checkin_tasks, p_batch uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_item uuid; v_assign uuid; v_pending int; v_summary jsonb;
begin
  select count(*) into v_pending from checkin_task_marks m join students s on s.id = m.student_id
  where m.task_id = t.id and m.removed_at is null and s.left_at is null and m.state = 'pending';
  if v_pending > 0 then
    v_item := _checkin_homework_item(t.owner_id, t.name, t.homework_item_id, t.morning_item_id is not null);
    insert into homework_assignments (owner_id, class_id, item_id, note, assigned_date)
    values (t.owner_id, t.class_id, v_item,
            _checkin_note(case when t.morning_item_id is null and btrim(t.note) <> '' then t.name || ' ' || btrim(t.note) else t.name end,
                          t.task_date, t.morning_item_id is not null),
            t.task_date)
    returning id into v_assign;
    insert into homework_checks (owner_id, assignment_id, student_id, status)
    select t.owner_id, v_assign, m.student_id, case when m.state = 'pending' then 'missing' else 'done' end
    from checkin_task_marks m join students s on s.id = m.student_id
    where m.task_id = t.id and m.removed_at is null and s.left_at is null;
    v_summary := jsonb_build_object('assignment_id', v_assign, 'missing', v_pending);
  end if;
  -- 和手動封存一樣：用當下名單更新姓名快照
  update checkin_task_marks m set student_no = s.student_no, name_zh = s.name_zh
  from students s
  where s.id = m.student_id and m.task_id = t.id and (m.student_no, m.name_zh) is distinct from (s.student_no, s.name_zh);
  update checkin_tasks set status = 'archived', batch_id = p_batch, archived_at = now(), transfer_summary = v_summary
  where id = t.id;
  return v_summary;
end $$;

-- 早上加項轉作業小管家：已經搬到一般打卡台的不轉（由一般打卡台 17:05 處理）；項目比對名稱，說明照抄並註記日期
create or replace function public._morning_transfer(p_day morning_days) returns jsonb
language plpgsql security definer set search_path = public as $$
declare it morning_items; v_item uuid; v_assign uuid; v_pending int; v_out jsonb := '[]'::jsonb;
begin
  for it in select * from morning_items where day_id = p_day.id and kind = 'extra' and moved_at is null order by sort_order loop
    select count(*) into v_pending from students s
      where s.class_id = p_day.class_id and s.left_at is null
        and not exists (select 1 from morning_marks m where m.item_id = it.id and m.student_id = s.id);
    if v_pending = 0 then continue; end if;
    v_item := _checkin_homework_item(p_day.owner_id, it.name, it.homework_item_id, true);
    insert into homework_assignments (owner_id, class_id, item_id, note, assigned_date)
    values (p_day.owner_id, p_day.class_id, v_item, _checkin_note(it.name, p_day.date, true), p_day.date)
    returning id into v_assign;
    insert into homework_checks (owner_id, assignment_id, student_id, status)
    select p_day.owner_id, v_assign, s.id,
           case when exists (select 1 from morning_marks m where m.item_id = it.id and m.student_id = s.id) then 'done' else 'missing' end
    from students s where s.class_id = p_day.class_id and s.left_at is null;
    v_out := v_out || jsonb_build_object('item', it.name, 'assignment_id', v_assign, 'missing', v_pending);
  end loop;
  update morning_days set status = 'archived', archived_at = now(), transferred_at = now(), transfer_summary = v_out
  where id = p_day.id;
  return v_out;
end $$;

-- ───────────── 整個流程（排程每 5 分鐘；畫面打開時也補做自己的） ─────────────
create function public._checkin_flow(p_owner uuid, p_now timestamptz) returns int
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
          and not exists (select 1 from morning_marks m where m.item_id = it.id and m.student_id = s.id);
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
             case when m.student_id is null then 'pending' else 'done' end, m.done_at
      from students s left join morning_marks m on m.item_id = it.id and m.student_id = s.id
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

-- 排程沿用原本的 morning-transfer-due（每 5 分鐘）
create or replace function public.morning_transfer_due() returns int
language sql security definer set search_path = public as $$
  select public._checkin_flow(null, now())
$$;

-- 畫面補做：只處理自己的班級（沒有登入就什麼都不做）
create or replace function public.morning_transfer_mine() returns int
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return 0; end if;
  return public._checkin_flow(auth.uid(), now());
end $$;

-- 已搬到一般打卡台的加項：早上打卡台不能再打卡（請到一般打卡台）
create or replace function public.morning_set_done(p_item_id uuid, p_student_id uuid, p_done boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare it morning_items; d morning_days; v_result text; v_at timestamptz := now();
begin
  select * into it from morning_items where id = p_item_id;
  if not found then raise exception 'checkin_not_found' using errcode = 'P0002'; end if;
  d := _morning_open_day(it.day_id);
  if it.moved_at is not null then raise exception 'checkin_moved' using errcode = '22023'; end if;
  if not exists (select 1 from students s where s.id = p_student_id and s.class_id = d.class_id) then
    raise exception 'checkin_not_found' using errcode = 'P0002';
  end if;
  if not p_done then
    delete from morning_marks where item_id = it.id and student_id = p_student_id;
    return jsonb_build_object('result', 'pending', 'done_at', null);
  end if;
  v_result := case when (v_at at time zone 'Asia/Taipei')::date > d.date
                     or ((v_at at time zone 'Asia/Taipei')::date = d.date and (v_at at time zone 'Asia/Taipei')::time >= it.deadline)
                   then 'late' else 'ontime' end;
  insert into morning_marks (item_id, student_id, owner_id, day_id, result, done_at)
  values (it.id, p_student_id, d.owner_id, d.id, v_result, v_at)
  on conflict (item_id, student_id) do nothing;
  select result, done_at into v_result, v_at from morning_marks where item_id = it.id and student_id = p_student_id;
  return jsonb_build_object('result', v_result, 'done_at', v_at);
end $$;

revoke all on function public._checkin_homework_item(uuid, text, uuid, boolean), public._checkin_note(text, date, boolean),
  public._checkin_is_off_day(uuid, date), public._checkin_task_is_due(checkin_tasks, timestamptz), public._checkin_task_transfer(checkin_tasks, uuid),
  public._checkin_flow(uuid, timestamptz), public._morning_transfer(morning_days), public.morning_transfer_due()
  from public, anon, authenticated;
revoke all on function public.morning_transfer_mine(), public.morning_set_done(uuid, uuid, boolean) from public, anon;
grant execute on function public.morning_transfer_mine(), public.morning_set_done(uuid, uuid, boolean) to authenticated;
