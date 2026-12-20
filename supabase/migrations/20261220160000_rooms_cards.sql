-- 大風吹朗讀卡「手機當遙控器」（2026-12-20 老師需求）：iPad 投影只顯示卡片，老師用另一台裝置（手機）點選。
-- 沿用課堂互動房間，只是多一種 kind 'cards'（兩台都是老師自己登入的裝置，學生不用加入）。
-- 只放寬檢查條件與更新 room_open，不動任何資料。
alter table public.class_rooms drop constraint class_rooms_kind_check;
alter table public.class_rooms add constraint class_rooms_kind_check check (kind in ('buzz','cloud','cards'));

create or replace function public.room_open(p_class_id uuid, p_kind text, p_state jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_code text; v_id uuid; i int := 0;
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
begin
  perform _checkin_class_owner(p_class_id);
  if p_kind not in ('buzz','cloud','cards') then raise exception 'room_bad_kind' using errcode = '22023'; end if;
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
revoke all on function public.room_open(uuid, text, jsonb) from public, anon;
grant execute on function public.room_open(uuid, text, jsonb) to authenticated;
