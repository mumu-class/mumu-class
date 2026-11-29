-- 學生觀察紀錄 V1.0（老師 PRD 2026-11-25）
-- 設計：docs/superpowers/specs/2026-11-29-student-log-design.md
-- 紀錄與批次對登入者只開放讀取，寫入一律走 security definer 的 RPC，
-- 每個 RPC 先確認資料屬於 auth.uid()，並由 RPC 填 *_by、遞增 version（衝突判斷用）。
-- 快捷事件是老師自己的設定，直接讀寫（RLS 限定本人）。

-- ───────────────────────── 資料表 ─────────────────────────
-- 一次「儲存」是一個批次。id 由前端產生，同時是冪等的操作鍵：重送同一個 id 不會重複新增
create table public.student_log_batches (
  id uuid primary key,
  owner_id uuid not null references auth.users on delete cascade,
  class_id uuid not null references public.classes on delete cascade,
  semester_id uuid not null references public.semesters on delete cascade,
  -- 原輸入快照（日期、分類、內容、通知、學生），復原時帶回草稿
  input jsonb not null,
  undone_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index student_log_batches_scope on public.student_log_batches (class_id, semester_id, created_at desc);

create table public.student_logs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users on delete cascade,
  class_id uuid not null references public.classes on delete cascade,
  semester_id uuid not null references public.semesters on delete cascade,
  batch_id uuid not null references public.student_log_batches on delete cascade,
  student_id uuid not null references public.students,
  -- 建立（或改學生）當下的座號與姓名，學生改座號、轉出後仍可追溯
  seat_snapshot int not null,
  name_snapshot text not null,
  event_date date not null,
  category text not null check (category in ('study','life','peer','state','other')),
  content text not null check (btrim(content) <> '' and char_length(content) <= 2000),
  parent_notified boolean not null default false,
  notified_at timestamptz,
  notified_by uuid,
  version int not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid not null,
  updated_at timestamptz not null default now(),
  updated_by uuid not null,
  deleted_at timestamptz,
  deleted_by uuid,
  constraint notified_pair check (parent_notified = (notified_at is not null))
);
create index student_logs_scope_date on public.student_logs (class_id, semester_id, event_date);
create index student_logs_student_date on public.student_logs (student_id, semester_id, event_date);
create index student_logs_batch on public.student_logs (batch_id);
create index student_logs_deleted on public.student_logs (deleted_at) where deleted_at is not null;

create table public.student_log_shortcuts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  class_id uuid not null references public.classes on delete cascade,
  category text not null check (category in ('study','life','peer','state','other')),
  label text not null check (btrim(label) <> '' and char_length(label) <= 80 and label = btrim(label)),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index student_log_shortcuts_label on public.student_log_shortcuts (class_id, category, label);

-- ───────────────────────── triggers ─────────────────────────
do $$
declare t text;
begin
  foreach t in array array['student_log_batches','student_logs','student_log_shortcuts']
  loop
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
    execute format('create trigger audit after update or delete on public.%I for each row execute function public.write_audit()', t);
  end loop;
end $$;

-- 預設快捷事件（PRD 03 初始快捷事件；「其他」空白）。新班級建立時自動放入，之後老師可完全自訂
create function public.slog_seed_shortcuts(p_class_id uuid, p_owner_id uuid) returns void
language sql security definer set search_path = public as $$
  insert into student_log_shortcuts (owner_id, class_id, category, label, sort_order)
  select p_owner_id, p_class_id, d.category, d.label, d.ord
  from (values
    ('study','未交作業',1),('study','作業未完成',2),('study','未完成訂正',3),('study','學用品未帶',4),
    ('study','上課分心',5),('study','學習態度佳',6),('study','學習表現進步',7),
    ('life','未遵守常規',1),('life','物品未整理',2),('life','忘記攜帶物品',3),('life','秩序不佳',4),
    ('life','禮貌表現佳',5),('life','主動協助班務',6),
    ('peer','與同學爭執',1),('peer','不當言語',2),('peer','肢體衝突',3),('peer','合作表現良好',4),('peer','主動幫助同學',5),
    ('state','精神不佳',1),('state','情緒不穩',2),('state','身體不適',3),('state','專注力不佳',4),('state','狀態明顯進步',5)
  ) as d(category, label, ord)
  on conflict (class_id, category, label) do nothing
$$;

create function public.slog_seed_on_class() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform slog_seed_shortcuts(new.id, new.owner_id);
  return null;
end $$;
create trigger slog_seed_shortcuts after insert on public.classes
  for each row execute function public.slog_seed_on_class();

-- 既有班級補放預設快捷
select public.slog_seed_shortcuts(c.id, c.owner_id) from public.classes c;

-- ───────────────────────── RLS 與權限 ─────────────────────────
alter table public.student_log_batches enable row level security;
alter table public.student_logs enable row level security;
alter table public.student_log_shortcuts enable row level security;

create policy owner_read on public.student_log_batches for select to authenticated using (owner_id = auth.uid());
create policy owner_read on public.student_logs for select to authenticated using (owner_id = auth.uid());
create policy owner_all on public.student_log_shortcuts for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and exists (select 1 from public.classes c where c.id = class_id and c.owner_id = auth.uid()));

revoke all on public.student_log_batches, public.student_logs, public.student_log_shortcuts from anon, authenticated;
grant select on public.student_log_batches, public.student_logs to authenticated;
grant select, insert, update, delete on public.student_log_shortcuts to authenticated;

-- ───────────────────────── RPC ─────────────────────────
create function public._slog_today() returns date
language sql stable as $$ select (now() at time zone 'Asia/Taipei')::date $$;

-- 新增（F01-05）：一次一個分類、一項事件，每位學生各一筆，同一個 transaction。
-- p_batch_id 是操作鍵：已經存在就回傳原本的結果，不重複寫入（F01-06、U11）
create function public.slog_create(
  p_batch_id uuid, p_class_id uuid, p_semester_id uuid, p_date date, p_category text,
  p_content text, p_notified boolean, p_student_ids uuid[]
) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_content text := btrim(coalesce(p_content, '')); v_n int; v_ids uuid[]; b student_log_batches;
begin
  if not exists (select 1 from classes where id = p_class_id and owner_id = auth.uid()) then
    raise exception 'slog_forbidden' using errcode = '42501';
  end if;
  -- 同一個操作鍵併發重送時排隊，第二個會看到第一個的結果
  perform pg_advisory_xact_lock(hashtextextended(p_batch_id::text, 0));
  select * into b from student_log_batches where id = p_batch_id;
  if found then
    if b.owner_id <> auth.uid() then raise exception 'slog_forbidden' using errcode = '42501'; end if;
    return jsonb_build_object('batch_id', b.id, 'count', (select count(*) from student_logs where batch_id = b.id), 'replayed', true);
  end if;
  if not exists (select 1 from semesters where id = p_semester_id and class_id = p_class_id and owner_id = auth.uid()) then
    raise exception 'slog_forbidden' using errcode = '42501';
  end if;
  if p_date is null or p_date > _slog_today() then raise exception 'slog_bad_date'; end if;
  if p_category is null or p_category not in ('study','life','peer','state','other') then raise exception 'slog_bad_input'; end if;
  if v_content = '' or char_length(v_content) > 2000 then raise exception 'slog_bad_input'; end if;
  select array_agg(distinct x) into v_ids from unnest(p_student_ids) x;
  if v_ids is null then raise exception 'slog_no_student'; end if;
  select count(*) into v_n from students where id = any(v_ids) and class_id = p_class_id and left_at is null;
  if v_n <> cardinality(v_ids) then raise exception 'slog_no_student'; end if;

  insert into student_log_batches (id, owner_id, class_id, semester_id, input)
  values (p_batch_id, auth.uid(), p_class_id, p_semester_id, jsonb_build_object(
    'date', p_date, 'category', p_category, 'content', v_content, 'notified', coalesce(p_notified, false),
    'student_ids', to_jsonb(v_ids)));
  insert into student_logs (owner_id, class_id, semester_id, batch_id, student_id, seat_snapshot, name_snapshot,
    event_date, category, content, parent_notified, notified_at, notified_by, created_by, updated_by)
  select auth.uid(), p_class_id, p_semester_id, p_batch_id, s.id, s.student_no, s.name_zh,
    p_date, p_category, v_content, coalesce(p_notified, false),
    case when p_notified then now() end, case when p_notified then auth.uid() end, auth.uid(), auth.uid()
  from students s where s.id = any(v_ids);
  return jsonb_build_object('batch_id', p_batch_id, 'count', v_n, 'replayed', false);
end $$;

-- 編輯單筆（F02/F03-05）：只改這位學生的這一筆；p_version 不是目前版本就拒絕，不靜默覆蓋（F09-02）
create function public.slog_update(
  p_id uuid, p_version int, p_student_id uuid, p_date date, p_category text, p_content text, p_notified boolean
) returns jsonb language plpgsql security definer set search_path = public as $$
declare r student_logs; s students; v_content text := btrim(coalesce(p_content, '')); v_notified boolean := coalesce(p_notified, false);
begin
  select * into r from student_logs where id = p_id and owner_id = auth.uid() for update;
  if not found then raise exception 'slog_forbidden' using errcode = '42501'; end if;
  if r.deleted_at is not null then raise exception 'slog_deleted'; end if;
  if r.version <> p_version then raise exception 'slog_conflict'; end if;
  if p_date is null or p_date > _slog_today() then raise exception 'slog_bad_date'; end if;
  if p_category is null or p_category not in ('study','life','peer','state','other') then raise exception 'slog_bad_input'; end if;
  if v_content = '' or char_length(v_content) > 2000 then raise exception 'slog_bad_input'; end if;
  select * into s from students where id = p_student_id and class_id = r.class_id;
  -- 可以保留原本（可能已轉出）的學生；改成別人時只能選在籍學生
  if not found or (s.left_at is not null and s.id <> r.student_id) then raise exception 'slog_no_student'; end if;

  update student_logs set
    student_id = s.id,
    seat_snapshot = case when s.id <> r.student_id then s.student_no else seat_snapshot end,
    name_snapshot = case when s.id <> r.student_id then s.name_zh else name_snapshot end,
    event_date = p_date, category = p_category, content = v_content,
    parent_notified = v_notified,
    notified_at = case when not v_notified then null when r.parent_notified then r.notified_at else now() end,
    notified_by = case when not v_notified then null when r.parent_notified then r.notified_by else auth.uid() end,
    version = version + 1, updated_by = auth.uid()
  where id = p_id
  returning * into r;
  return jsonb_build_object('id', r.id, 'version', r.version);
end $$;

-- 快速勾選「已通知家長」（F02/F03-06）：送的是目標狀態，已經是目標狀態的不動（冪等）；可一次多筆（同批全部勾選）
create function public.slog_set_notified(p_ids uuid[], p_notified boolean)
returns int language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if p_notified is null then raise exception 'slog_bad_input'; end if;
  if exists (select 1 from unnest(p_ids) x where not exists (select 1 from student_logs where id = x and owner_id = auth.uid())) then
    raise exception 'slog_forbidden' using errcode = '42501';
  end if;
  update student_logs set
    parent_notified = p_notified,
    notified_at = case when p_notified then now() end,
    notified_by = case when p_notified then auth.uid() end,
    version = version + 1, updated_by = auth.uid()
  where id = any(p_ids) and deleted_at is null and parent_notified <> p_notified;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- 刪除（移到回收桶）與還原（F08-03、F08-04）
create function public.slog_delete(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update student_logs set deleted_at = now(), deleted_by = auth.uid(), version = version + 1, updated_by = auth.uid()
  where id = p_id and owner_id = auth.uid() and deleted_at is null;
  if not found and not exists (select 1 from student_logs where id = p_id and owner_id = auth.uid()) then
    raise exception 'slog_forbidden' using errcode = '42501';
  end if;
end $$;

create function public.slog_restore(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update student_logs set deleted_at = null, deleted_by = null, version = version + 1, updated_by = auth.uid()
  where id = p_id and owner_id = auth.uid() and deleted_at is not null;
  if not found and not exists (select 1 from student_logs where id = p_id and owner_id = auth.uid()) then
    raise exception 'slog_forbidden' using errcode = '42501';
  end if;
end $$;

-- 永久刪除：只能刪回收桶裡的（deleted_at 有值），不可逆；audit_log 留下刪除前的內容
create function public.slog_purge(p_ids uuid[])
returns int language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  delete from student_logs where id = any(p_ids) and owner_id = auth.uid() and deleted_at is not null;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- 復原上一筆新增（F08-01、F08-02）：只能復原這個班級、學期最後一個批次。
-- p_versions 是畫面確認時看到的 { record_id: version }；任何一筆版本不同（另一台裝置改過）就拒絕，請畫面重新確認
create function public.slog_undo_batch(p_batch_id uuid, p_versions jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare b student_log_batches; v_n int;
begin
  select * into b from student_log_batches where id = p_batch_id and owner_id = auth.uid() for update;
  if not found then raise exception 'slog_forbidden' using errcode = '42501'; end if;
  if b.undone_at is not null then raise exception 'slog_not_undoable'; end if;
  if exists (select 1 from student_log_batches x
             where x.class_id = b.class_id and x.semester_id = b.semester_id and x.owner_id = b.owner_id
               and (x.created_at, x.id) > (b.created_at, b.id)) then
    raise exception 'slog_not_undoable';
  end if;
  perform 1 from student_logs where batch_id = p_batch_id for update;
  if exists (select 1 from student_logs l
             where l.batch_id = p_batch_id
               and (p_versions->>l.id::text) is distinct from l.version::text) then
    raise exception 'slog_stale';
  end if;
  update student_logs set deleted_at = now(), deleted_by = auth.uid(), version = version + 1, updated_by = auth.uid()
  where batch_id = p_batch_id and deleted_at is null;
  get diagnostics v_n = row_count;
  update student_log_batches set undone_at = now() where id = p_batch_id;
  return v_n;
end $$;

-- 匯出稽核（PRD 06 AuditLog：記錄匯出）。只記條件與筆數，不記事件內容
create function public.slog_log_export(p_class_id uuid, p_scope jsonb, p_count int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from classes where id = p_class_id and owner_id = auth.uid()) then
    raise exception 'slog_forbidden' using errcode = '42501';
  end if;
  insert into audit_log (owner_id, table_name, row_id, op, new_row)
  values (auth.uid(), 'student_logs', p_class_id, 'EXPORT', jsonb_build_object('scope', p_scope, 'count', p_count));
end $$;

revoke execute on function public.slog_seed_shortcuts(uuid, uuid), public.slog_seed_on_class(), public._slog_today()
  from public, anon, authenticated;
revoke execute on function
  public.slog_create(uuid, uuid, uuid, date, text, text, boolean, uuid[]),
  public.slog_update(uuid, int, uuid, date, text, text, boolean),
  public.slog_set_notified(uuid[], boolean), public.slog_delete(uuid), public.slog_restore(uuid),
  public.slog_purge(uuid[]), public.slog_undo_batch(uuid, jsonb), public.slog_log_export(uuid, jsonb, int)
  from public, anon;
grant execute on function
  public.slog_create(uuid, uuid, uuid, date, text, text, boolean, uuid[]),
  public.slog_update(uuid, int, uuid, date, text, text, boolean),
  public.slog_set_notified(uuid[], boolean), public.slog_delete(uuid), public.slog_restore(uuid),
  public.slog_purge(uuid[]), public.slog_undo_batch(uuid, jsonb), public.slog_log_export(uuid, jsonb, int)
  to authenticated;
