-- 早上打卡台（2026-12-19 老師需求）
-- 每天固定：「整理今天書包」（內容帶入規劃表當天的作業總覽與訂簽）、「繳交聯絡簿」、「繳交作業」（每一項分開打勾，
-- 預設帶入前一個上學日的作業總覽，老師可增刪）；另外可加當天的項目（訂正、寫東西…，優先從作業清單選）。
-- 09:55 前完成算準時，之後算逾時。17:00 時把「當天加項」還沒完成的學生轉成作業小管家的作業（缺交），再封存當天。
-- 只新增資料表與 RPC，不修改既有資料表與資料。

create table public.morning_days (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  class_id uuid not null references public.classes on delete cascade,
  date date not null,
  status text not null default 'open' check (status in ('open','archived')),
  transferred_at timestamptz,
  transfer_summary jsonb,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (class_id, date)
);

create table public.morning_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users on delete cascade,
  class_id uuid not null references public.classes on delete cascade,
  day_id uuid not null references public.morning_days on delete cascade,
  kind text not null check (kind in ('bag','submit','extra')),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  detail text not null default '' check (char_length(detail) <= 600),
  homework_item_id uuid references public.homework_items,
  deadline time not null default '09:55',
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index morning_items_day on public.morning_items (day_id, sort_order);

create table public.morning_marks (
  item_id uuid not null references public.morning_items on delete cascade,
  student_id uuid not null references public.students,
  owner_id uuid not null references auth.users on delete cascade,
  day_id uuid not null references public.morning_days on delete cascade,
  result text not null check (result in ('ontime','late')),
  done_at timestamptz not null default now(),
  primary key (item_id, student_id)
);
create index morning_marks_day on public.morning_marks (day_id);

create table public.morning_leaves (
  day_id uuid not null references public.morning_days on delete cascade,
  student_id uuid not null references public.students,
  owner_id uuid not null references auth.users on delete cascade,
  primary key (day_id, student_id)
);

alter table public.morning_days enable row level security;
alter table public.morning_items enable row level security;
alter table public.morning_marks enable row level security;
alter table public.morning_leaves enable row level security;
create policy owner_read on public.morning_days for select to authenticated using (owner_id = auth.uid());
create policy owner_read on public.morning_items for select to authenticated using (owner_id = auth.uid());
create policy owner_read on public.morning_marks for select to authenticated using (owner_id = auth.uid());
create policy owner_read on public.morning_leaves for select to authenticated using (owner_id = auth.uid());
revoke all on public.morning_days, public.morning_items, public.morning_marks, public.morning_leaves from anon, authenticated;
grant select on public.morning_days, public.morning_items, public.morning_marks, public.morning_leaves to authenticated;

-- ───────────── 內部檢查 ─────────────
create function public._morning_open_day(p_day_id uuid) returns morning_days
language plpgsql security definer set search_path = public as $$
declare d morning_days;
begin
  select * into d from morning_days where id = p_day_id;
  if not found then raise exception 'checkin_not_found' using errcode = 'P0002'; end if;
  perform _checkin_class_owner(d.class_id);
  if d.status <> 'open' then raise exception 'checkin_archived' using errcode = '22023'; end if;
  return d;
end $$;

-- ───────────── 建立當天（已存在就直接回傳，不覆蓋） ─────────────
-- p_items：[{kind, name, detail, homework_item_id}]，由前端依規劃表算好的預設項目
create function public.morning_day_create(p_class_id uuid, p_date date, p_items jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; it jsonb; i int := 0;
begin
  perform _checkin_class_owner(p_class_id);
  select id into v_id from morning_days where class_id = p_class_id and date = p_date;
  if found then return v_id; end if;
  insert into morning_days (owner_id, class_id, date) values (auth.uid(), p_class_id, p_date)
  on conflict (class_id, date) do nothing returning id into v_id;
  if v_id is null then
    select id into v_id from morning_days where class_id = p_class_id and date = p_date;
    return v_id;
  end if;
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    i := i + 1;
    insert into morning_items (owner_id, class_id, day_id, kind, name, detail, homework_item_id, sort_order)
    values (auth.uid(), p_class_id, v_id, it->>'kind', btrim(it->>'name'), coalesce(it->>'detail', ''),
            nullif(it->>'homework_item_id', '')::uuid, i * 10);
  end loop;
  return v_id;
end $$;

create function public.morning_item_add(p_day_id uuid, p_kind text, p_name text, p_detail text, p_homework_item_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare d morning_days; v_id uuid; v_sort int; v_deadline time;
begin
  d := _morning_open_day(p_day_id);
  if p_kind not in ('submit','extra') then raise exception 'checkin_bad_kind' using errcode = '22023'; end if;
  select coalesce(max(sort_order), 0) + 10, coalesce(min(deadline), '09:55') into v_sort, v_deadline from morning_items where day_id = d.id;
  insert into morning_items (owner_id, class_id, day_id, kind, name, detail, homework_item_id, deadline, sort_order)
  values (d.owner_id, d.class_id, d.id, p_kind, btrim(p_name), coalesce(p_detail, ''), p_homework_item_id, v_deadline, v_sort)
  returning id into v_id;
  return v_id;
end $$;

create function public.morning_item_update(p_item_id uuid, p_name text, p_detail text) returns void
language plpgsql security definer set search_path = public as $$
declare it morning_items;
begin
  select * into it from morning_items where id = p_item_id;
  if not found then raise exception 'checkin_not_found' using errcode = 'P0002'; end if;
  perform _morning_open_day(it.day_id);
  update morning_items set name = btrim(p_name), detail = coalesce(p_detail, '') where id = it.id;
end $$;

-- 直接清除一項（不封存）：打卡一起刪除，刪除前的內容留在 audit_log
create function public.morning_item_discard(p_item_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare it morning_items;
begin
  select * into it from morning_items where id = p_item_id for update;
  if not found then raise exception 'checkin_not_found' using errcode = 'P0002'; end if;
  perform _morning_open_day(it.day_id);
  insert into audit_log (owner_id, table_name, row_id, op, old_row, new_row)
  values (it.owner_id, 'morning_items', it.id, 'DISCARD',
          to_jsonb(it) || jsonb_build_object('marks', coalesce((select jsonb_agg(to_jsonb(m)) from morning_marks m where m.item_id = it.id), '[]'::jsonb)), null);
  delete from morning_items where id = it.id;
end $$;

create function public.morning_set_deadline(p_day_id uuid, p_deadline time) returns void
language plpgsql security definer set search_path = public as $$
declare d morning_days;
begin
  d := _morning_open_day(p_day_id);
  update morning_items set deadline = p_deadline where day_id = d.id;
end $$;

-- 打卡／取消：準時與否用伺服器時間（臺灣時間）判定；回傳 {result, done_at}，取消時 result = 'pending'
create function public.morning_set_done(p_item_id uuid, p_student_id uuid, p_done boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare it morning_items; d morning_days; v_result text; v_at timestamptz := now();
begin
  select * into it from morning_items where id = p_item_id;
  if not found then raise exception 'checkin_not_found' using errcode = 'P0002'; end if;
  d := _morning_open_day(it.day_id);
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

create function public.morning_set_leave(p_day_id uuid, p_student_id uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare d morning_days;
begin
  d := _morning_open_day(p_day_id);
  if p_on then
    insert into morning_leaves (day_id, student_id, owner_id) values (d.id, p_student_id, d.owner_id) on conflict do nothing;
  else
    delete from morning_leaves where day_id = d.id and student_id = p_student_id;
  end if;
end $$;

-- ───────────── 17:00 轉作業小管家＋封存 ─────────────
-- 每個「當天加項」：只要有在籍學生沒完成，就在作業小管家新增一份作業（日期＝當天），
-- 完成的學生記「已交」、沒完成（含請假）的記「缺交」。已在作業清單裡的項目沿用；直接打字的項目
-- 歸到「其他／早上加項」，名稱放在作業備註。固定項目（書包、繳交）不轉。做過一次就不會再做。
create function public._morning_transfer(p_day morning_days) returns jsonb
language plpgsql security definer set search_path = public as $$
declare it morning_items; v_item uuid; v_assign uuid; v_pending int; v_out jsonb := '[]'::jsonb;
begin
  for it in select * from morning_items where day_id = p_day.id and kind = 'extra' order by sort_order loop
    select count(*) into v_pending from students s
      where s.class_id = p_day.class_id and s.left_at is null
        and not exists (select 1 from morning_marks m where m.item_id = it.id and m.student_id = s.id);
    if v_pending = 0 then continue; end if;
    v_item := it.homework_item_id;
    if v_item is null then
      select id into v_item from homework_items
        where owner_id = p_day.owner_id and subject = '其他' and name = '早上加項' and archived_at is null;
      if v_item is null then
        insert into homework_items (owner_id, subject, name, sort_order) values (p_day.owner_id, '其他', '早上加項', 9999)
        returning id into v_item;
      end if;
    end if;
    insert into homework_assignments (owner_id, class_id, item_id, note, assigned_date)
    values (p_day.owner_id, p_day.class_id, v_item,
            case when it.homework_item_id is null then it.name else it.detail end, p_day.date)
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

-- 排程（每 5 分鐘）：日期早於今天，或今天已過 17:00 的 open 天
create function public.morning_transfer_due() returns int
language plpgsql security definer set search_path = public as $$
declare d morning_days; n int := 0; v_now timestamp := now() at time zone 'Asia/Taipei';
begin
  for d in select * from morning_days where status = 'open'
    and (date < v_now::date or (date = v_now::date and v_now::time >= '17:00')) for update skip locked loop
    perform _morning_transfer(d); n := n + 1;
  end loop;
  return n;
end $$;

-- 前端打開早上打卡台時補做（排程沒跑時）：只處理自己的班級
create function public.morning_transfer_mine() returns int
language plpgsql security definer set search_path = public as $$
declare d morning_days; n int := 0; v_now timestamp := now() at time zone 'Asia/Taipei';
begin
  for d in select * from morning_days where status = 'open' and owner_id = auth.uid()
    and (date < v_now::date or (date = v_now::date and v_now::time >= '17:00')) for update skip locked loop
    perform _morning_transfer(d); n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function public._morning_open_day(uuid), public._morning_transfer(morning_days), public.morning_transfer_due() from public, anon, authenticated;
revoke all on function public.morning_day_create(uuid, date, jsonb), public.morning_item_add(uuid, text, text, text, uuid),
  public.morning_item_update(uuid, text, text), public.morning_item_discard(uuid), public.morning_set_deadline(uuid, time),
  public.morning_set_done(uuid, uuid, boolean), public.morning_set_leave(uuid, uuid, boolean), public.morning_transfer_mine() from public, anon;
grant execute on function public.morning_day_create(uuid, date, jsonb), public.morning_item_add(uuid, text, text, text, uuid),
  public.morning_item_update(uuid, text, text), public.morning_item_discard(uuid), public.morning_set_deadline(uuid, time),
  public.morning_set_done(uuid, uuid, boolean), public.morning_set_leave(uuid, uuid, boolean), public.morning_transfer_mine() to authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('morning-transfer-due', '*/5 * * * *', 'select public.morning_transfer_due()');
  end if;
end $$;
