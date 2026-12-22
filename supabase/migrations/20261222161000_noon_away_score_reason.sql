-- 1. 中午不在 ≠ 全天請假（老師回饋 2026-12-22：中午有人去社團、外務，不代表全天請假）
--    - 中午打卡台的「請假」改叫「中午不在」，可以記原因（社團、外務、請假…），只影響中午
--    - 早上打卡台登記「全天請假」時，中午自動標成不在（原因：全天請假）；取消全天請假時，只取消這種自動標的
-- 2. MUMU 撲滿：每一筆加分可以記原因（上課、午睡、打工、其他自填）
-- 只新增欄位與函式，不改既有資料。

alter table public.noon_day_students add column leave_reason text
  check (leave_reason is null or char_length(leave_reason) between 1 and 12);

-- 中午不在（可帶原因）。沿用 _noon_set_leave（重算封存日的結果、記事件），再寫原因
create function public.noon_set_away(p_class_id uuid, p_date date, p_student_id uuid, p_on boolean, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; v_reason text := case when p_on then nullif(left(btrim(coalesce(p_reason, '')), 12), '') else null end;
begin
  r := public._noon_set_leave(p_class_id, p_date, p_student_id, p_on, now());
  update noon_day_students set leave_reason = v_reason
  where day_id = (r->>'day_id')::uuid and student_id = p_student_id and leave_reason is distinct from v_reason;
  return r || jsonb_build_object('leave_reason', v_reason);
end $$;

-- 早上的全天請假：中午那天已經開了就直接標；還沒開，等中午那天建立時由下面的觸發器帶入
-- （不提早建立中午那天，避免中午任務太早定下來）。中午那天不能改（例如已封存）就略過，不影響早上
create or replace function public.morning_set_leave(p_day_id uuid, p_student_id uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare d morning_days;
begin
  d := _morning_open_day(p_day_id);
  if p_on then
    insert into morning_leaves (day_id, student_id, owner_id) values (d.id, p_student_id, d.owner_id) on conflict do nothing;
  else
    delete from morning_leaves where day_id = d.id and student_id = p_student_id;
  end if;
  if exists (select 1 from noon_days where class_id = d.class_id and date = d.date) then
    begin
      if p_on then
        perform public.noon_set_away(d.class_id, d.date, p_student_id, true, '全天請假');
      elsif exists (select 1 from noon_days nd join noon_day_students s on s.day_id = nd.id
                    where nd.class_id = d.class_id and nd.date = d.date and s.student_id = p_student_id
                      and s.on_leave and s.leave_reason = '全天請假') then
        perform public.noon_set_away(d.class_id, d.date, p_student_id, false, null);
      end if;
    exception when others then
      null;
    end;
  end if;
end $$;

-- 中午那天建立學生名單時，早上已登記全天請假的學生直接標成不在（原因：全天請假）
create function public._noon_student_morning_leave() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from noon_days nd join morning_days md on md.class_id = nd.class_id and md.date = nd.date
             join morning_leaves ml on ml.day_id = md.id
             where nd.id = new.day_id and ml.student_id = new.student_id) then
    new.on_leave := true;
    new.leave_reason := '全天請假';
  end if;
  return new;
end $$;
revoke all on function public._noon_student_morning_leave() from public, anon, authenticated;
create trigger noon_student_morning_leave before insert on public.noon_day_students
  for each row execute function public._noon_student_morning_leave();

-- MUMU 撲滿：加分原因
alter table public.score_events add column reason text check (reason is null or char_length(reason) between 1 and 20);
alter table public.score_settings add column reason text check (reason is null or char_length(reason) between 1 and 20);

-- score_add 多一個可省略的原因參數（舊版呼叫照樣可以用）
drop function public.score_add(uuid, uuid, int);
create function public.score_add(p_class_id uuid, p_student_id uuid, p_delta int, p_reason text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform _checkin_class_owner(p_class_id);
  if not exists (select 1 from students where id = p_student_id and class_id = p_class_id) then
    raise exception 'checkin_not_found' using errcode = 'P0002';
  end if;
  insert into score_events (owner_id, class_id, student_id, delta, reason)
  values (auth.uid(), p_class_id, p_student_id, p_delta, nullif(left(btrim(coalesce(p_reason, '')), 20), ''))
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.noon_set_away(uuid, date, uuid, boolean, text), public.morning_set_leave(uuid, uuid, boolean),
  public.score_add(uuid, uuid, int, text) from public, anon;
grant execute on function public.noon_set_away(uuid, date, uuid, boolean, text), public.morning_set_leave(uuid, uuid, boolean),
  public.score_add(uuid, uuid, int, text) to authenticated;
