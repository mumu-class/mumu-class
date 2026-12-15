-- 班級看板（看板 V2 併入 MuMu 班級工作台）
-- 只新增一張表與一個 RPC，不修改、不刪除任何既有資料表或資料。
-- 每個班級一列，state 存整份看板內容（六個情境、各自的時間行程、期考考程、倒數計時）。
-- version 做條件更新：兩台裝置同時修改時，後送出的一方會收到衝突，不會靜默覆蓋。

create table public.board_states (
  class_id uuid primary key references public.classes on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  state jsonb not null check (jsonb_typeof(state) = 'object' and pg_column_size(state) <= 262144),
  version int not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger set_updated_at before update on public.board_states
  for each row execute function public.set_updated_at();
-- 每次修改前的內容會留在 audit_log，誤改時可以找回
create trigger audit after update or delete on public.board_states
  for each row execute function public.write_audit();

alter table public.board_states enable row level security;
-- 只開放讀取；寫入一律走下面的 RPC，由 RPC 檢查班級屬於登入者並比對 version
create policy owner_read on public.board_states for select to authenticated using (owner_id = auth.uid());
revoke all on public.board_states from anon, authenticated;
grant select on public.board_states to authenticated;

-- 儲存看板：p_version 是這台裝置最後讀到的版本（第一次儲存傳 0）。
-- 成功回傳新的 version；有人先存過了回傳 -1（前端提示選擇要保留哪一份）。
create function public.board_save(p_class_id uuid, p_state jsonb, p_version int) returns int
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  if not exists (select 1 from classes c where c.id = p_class_id and c.owner_id = auth.uid()) then
    raise exception 'class not found' using errcode = '42501';
  end if;
  if p_version = 0 then
    insert into board_states (class_id, owner_id, state, version)
    values (p_class_id, auth.uid(), p_state, 1)
    on conflict (class_id) do nothing
    returning version into v;
  else
    update board_states set state = p_state, version = version + 1
    where class_id = p_class_id and owner_id = auth.uid() and version = p_version
    returning version into v;
  end if;
  return coalesce(v, -1);
end $$;

revoke all on function public.board_save(uuid, jsonb, int) from public, anon;
grant execute on function public.board_save(uuid, jsonb, int) to authenticated;
