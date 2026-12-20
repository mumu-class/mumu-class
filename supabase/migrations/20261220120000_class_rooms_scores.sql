-- 課堂工具箱（2026-12-20 老師需求）
-- 1) 課堂互動房間：搶答器「學生用自己的平板」與討論雲。學生掃 QR code 加入，不用登入。
--    這是全站唯一開放給未登入（anon）的入口，因此只開兩個 RPC，並且：
--    - 房間代碼隨機 6 碼；老師按「關閉」才結束（老師在用就一直延長，閒置 5 小時後自動失效）
--    - 學生只拿得到老師放進房間狀態的內容（座號、英文名、組別號碼、題目、選項），拿不到中文姓名或其他班級資料
--    - 學生只能新增事件（按鈕、投票、答案），不能讀別人的事件、不能修改或刪除；每台裝置限流、內容限長
--    - 事件時間用伺服器時間，搶答順序以伺服器收到的先後為準
-- 2) 課堂計分器：紀錄存在資料庫，換裝置也看得到；復原、重置都只是標記，不刪除紀錄。
-- 只新增資料表與 RPC，不修改既有資料表與資料。

create table public.class_rooms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  class_id uuid not null references public.classes on delete cascade,
  kind text not null check (kind in ('buzz','cloud')),
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  state jsonb not null default '{}'::jsonb check (pg_column_size(state) <= 16000),
  version int not null default 1,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '5 hours',
  closed_at timestamptz
);
create index class_rooms_class on public.class_rooms (class_id, kind, created_at desc);

create table public.room_events (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.class_rooms on delete cascade,
  owner_id uuid not null references auth.users on delete cascade,
  device text not null check (device ~ '^[A-Za-z0-9]{4,40}$'),
  seat int check (seat between 1 and 99),
  kind text not null check (kind in ('hello','press','vote','answer','idea')),
  round int not null default 0 check (round between 0 and 100000),
  body text not null default '' check (char_length(body) <= 200),
  created_at timestamptz not null default clock_timestamp()
);
create index room_events_room on public.room_events (room_id, id);
create index room_events_device on public.room_events (room_id, device, created_at);

create table public.score_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  class_id uuid not null references public.classes on delete cascade,
  student_id uuid not null references public.students,
  delta int not null check (delta in (1,5,10,50,100,-1,-5,-10,-50,-100)),
  created_at timestamptz not null default clock_timestamp(),
  undone_at timestamptz,
  cleared_at timestamptz
);
create index score_events_class on public.score_events (class_id, created_at);

alter table public.class_rooms enable row level security;
alter table public.room_events enable row level security;
alter table public.score_events enable row level security;
create policy owner_read on public.class_rooms for select to authenticated using (owner_id = auth.uid());
create policy owner_read on public.room_events for select to authenticated using (owner_id = auth.uid());
create policy owner_read on public.score_events for select to authenticated using (owner_id = auth.uid());
revoke all on public.class_rooms, public.room_events, public.score_events from anon, authenticated;
grant select on public.class_rooms, public.room_events, public.score_events to authenticated;

-- ───────────── 老師端（要登入、要是班級擁有者） ─────────────
create function public.room_open(p_class_id uuid, p_kind text, p_state jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_code text; v_id uuid; i int := 0;
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
begin
  perform _checkin_class_owner(p_class_id);
  if p_kind not in ('buzz','cloud') then raise exception 'room_bad_kind' using errcode = '22023'; end if;
  loop
    i := i + 1;
    v_code := (select string_agg(substr(alphabet, 1 + floor(random() * 31)::int, 1), '') from generate_series(1, 6));
    begin
      insert into class_rooms (owner_id, class_id, kind, code, state) values (auth.uid(), p_class_id, p_kind, v_code, coalesce(p_state, '{}'::jsonb))
      returning id into v_id;
      exit;
    exception when unique_violation then
      if i > 20 then raise; end if;
    end;
  end loop;
  return jsonb_build_object('id', v_id, 'code', v_code, 'server_now', floor(extract(epoch from clock_timestamp()) * 1000));
end $$;

-- 更新房間狀態。p_go_in_ms：搶答「開始」時，伺服器決定幾毫秒後開放按鈕（state.go_at，伺服器時間）
create function public.room_set_state(p_room_id uuid, p_state jsonb, p_go_in_ms int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r class_rooms; v_state jsonb := coalesce(p_state, '{}'::jsonb); v_now bigint := floor(extract(epoch from clock_timestamp()) * 1000);
begin
  select * into r from class_rooms where id = p_room_id for update;
  if not found or r.owner_id <> auth.uid() then raise exception 'room_forbidden' using errcode = '42501'; end if;
  if p_go_in_ms is not null then v_state := v_state || jsonb_build_object('go_at', v_now + greatest(0, least(p_go_in_ms, 10000))); end if;
  update class_rooms set state = v_state, version = version + 1,
    expires_at = greatest(expires_at, now() + interval '5 hours') -- 還在使用就延長
  where id = r.id;
  return jsonb_build_object('version', r.version + 1, 'go_at', v_state->'go_at', 'server_now', v_now);
end $$;

create function public.room_close(p_room_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update class_rooms set closed_at = coalesce(closed_at, now()) where id = p_room_id and owner_id = auth.uid();
  if not found then raise exception 'room_forbidden' using errcode = '42501'; end if;
end $$;

-- ───────────── 學生端（不用登入） ─────────────
-- 看房間狀態：代碼錯、已關閉或已過期回傳 null。只回傳老師放進 state 的內容
create function public.room_peek(p_code text, p_since int default 0) returns jsonb
language plpgsql security definer set search_path = public stable as $$
declare r class_rooms;
begin
  if p_code is null or p_code !~ '^[A-HJ-NP-Z2-9]{6}$' then return null; end if;
  select * into r from class_rooms where code = p_code and closed_at is null and expires_at > now();
  if not found then return null; end if;
  return jsonb_build_object('kind', r.kind, 'version', r.version, 'server_now', floor(extract(epoch from clock_timestamp()) * 1000),
    'state', case when r.version > coalesce(p_since, 0) then r.state else null end);
end $$;

-- 送出：報到、搶答、投票、答案、想法。每台裝置每 10 秒最多 20 次；每個房間最多 20000 筆
create function public.room_submit(p_code text, p_device text, p_seat int, p_kind text, p_round int, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r class_rooms; v_at timestamptz := clock_timestamp(); v_seats jsonb;
begin
  if p_code is null or p_code !~ '^[A-HJ-NP-Z2-9]{6}$' then return jsonb_build_object('ok', false, 'reason', 'closed'); end if;
  select * into r from class_rooms where code = p_code and closed_at is null and expires_at > now();
  if not found then return jsonb_build_object('ok', false, 'reason', 'closed'); end if;
  if p_kind not in ('hello','press','vote','answer','idea') then return jsonb_build_object('ok', false, 'reason', 'bad'); end if;
  v_seats := r.state->'seats';
  if p_seat is not null and jsonb_typeof(v_seats) = 'array' and not v_seats @> to_jsonb(p_seat) then
    return jsonb_build_object('ok', false, 'reason', 'seat');
  end if;
  if (select count(*) from room_events where room_id = r.id and device = p_device and created_at > v_at - interval '10 seconds') >= 20 then
    return jsonb_build_object('ok', false, 'reason', 'slow');
  end if;
  if p_kind = 'hello' and exists (select 1 from room_events where room_id = r.id and device = p_device and kind = 'hello'
      and seat is not distinct from p_seat and created_at > v_at - interval '15 seconds') then
    return jsonb_build_object('ok', true, 'at', floor(extract(epoch from v_at) * 1000));
  end if;
  if (select count(*) from room_events where room_id = r.id) >= 20000 then return jsonb_build_object('ok', false, 'reason', 'full'); end if;
  insert into room_events (room_id, owner_id, device, seat, kind, round, body, created_at)
  values (r.id, r.owner_id, p_device, p_seat, p_kind, coalesce(p_round, 0), left(coalesce(btrim(p_body), ''), 200), v_at);
  return jsonb_build_object('ok', true, 'at', floor(extract(epoch from v_at) * 1000));
end $$;

-- ───────────── 課堂計分器 ─────────────
create function public.score_add(p_class_id uuid, p_student_id uuid, p_delta int) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform _checkin_class_owner(p_class_id);
  if not exists (select 1 from students where id = p_student_id and class_id = p_class_id) then
    raise exception 'checkin_not_found' using errcode = 'P0002';
  end if;
  insert into score_events (owner_id, class_id, student_id, delta) values (auth.uid(), p_class_id, p_student_id, p_delta) returning id into v_id;
  return v_id;
end $$;

-- 復原上一步：把最後一筆有效紀錄標記為已復原
create function public.score_undo(p_class_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform _checkin_class_owner(p_class_id);
  select id into v_id from score_events where class_id = p_class_id and undone_at is null and cleared_at is null
    order by created_at desc, id desc limit 1 for update;
  if v_id is not null then update score_events set undone_at = now() where id = v_id; end if;
  return v_id;
end $$;

-- 重置（MUMU 幣發完之後）：把目前的紀錄標記為已重置，紀錄本身保留
create function public.score_reset(p_class_id uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform _checkin_class_owner(p_class_id);
  update score_events set cleared_at = now() where class_id = p_class_id and cleared_at is null;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.room_open(uuid, text, jsonb), public.room_set_state(uuid, jsonb, int), public.room_close(uuid),
  public.room_peek(text, int), public.room_submit(text, text, int, text, int, text),
  public.score_add(uuid, uuid, int), public.score_undo(uuid), public.score_reset(uuid) from public, anon, authenticated;
grant execute on function public.room_open(uuid, text, jsonb), public.room_set_state(uuid, jsonb, int), public.room_close(uuid),
  public.score_add(uuid, uuid, int), public.score_undo(uuid), public.score_reset(uuid) to authenticated;
-- 學生平板（未登入）只能呼叫這兩個
grant execute on function public.room_peek(text, int), public.room_submit(text, text, int, text, int, text) to anon, authenticated;
