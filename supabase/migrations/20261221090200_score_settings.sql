-- MUMU 撲滿（原課堂計分器）：笑臉加碼與目前選的加分，所有裝置同步（老師需求 2026-12-20）
--  - 笑臉加碼：一個笑臉 5 元；按 +1 時變成「5 × 笑臉數」，其他是「原本 ＋ 5 × 笑臉數」，所以一次可能加到 125
--  - 只新增，既有紀錄不動：放寬 score_events.delta 的檢查（原本只允許 ±1/5/10/50/100）
alter table public.score_events drop constraint score_events_delta_check;
alter table public.score_events add constraint score_events_delta_check check (delta <> 0 and delta between -1000 and 1000);

create table public.score_settings (
  class_id uuid primary key references public.classes on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  smiles int not null default 0 check (smiles between 0 and 5),
  step int not null default 1 check (step in (1, 5, 10, 50, 100)),
  sign text not null default 'plus' check (sign in ('plus', 'minus')),
  updated_at timestamptz not null default now()
);
create trigger set_updated_at before update on public.score_settings for each row execute function public.set_updated_at();
alter table public.score_settings enable row level security;
create policy owner_all on public.score_settings for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and exists (select 1 from public.classes c where c.id = class_id and c.owner_id = auth.uid()));
revoke all on public.score_settings from anon, authenticated;
grant select, insert, update on public.score_settings to authenticated;
