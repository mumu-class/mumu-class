-- 抽籤名單狀態：所有裝置同步（老師需求 2026-12-21）。只新增，不動既有資料。
-- state 例：{"leave":{"date":"2026-12-22","ids":[...]},"views":{"wheel":{"drawn":[],"groups":[],"skip":[],"history":[],"result":null}}}
create table public.lottery_states (
  class_id uuid primary key references public.classes on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  state jsonb not null default '{}'::jsonb check (jsonb_typeof(state) = 'object' and pg_column_size(state) < 200000),
  updated_at timestamptz not null default now()
);
create trigger set_updated_at before update on public.lottery_states for each row execute function public.set_updated_at();
alter table public.lottery_states enable row level security;
create policy owner_all on public.lottery_states for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and exists (select 1 from public.classes c where c.id = class_id and c.owner_id = auth.uid()));
revoke all on public.lottery_states from anon, authenticated;
grant select, insert, update on public.lottery_states to authenticated;
