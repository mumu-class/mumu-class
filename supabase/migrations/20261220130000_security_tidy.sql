-- Supabase 安全檢查建議的整理（2026-12-20）：只調整權限與函式設定，不動任何資料。
-- 1) write_audit 是觸發器專用函式，不需要讓任何人直接呼叫（觸發器照常運作：權限只在建立觸發器時檢查）
revoke execute on function public.write_audit() from public, anon, authenticated;
-- 2) 固定函式的 search_path（避免被其他 schema 的同名物件影響）
alter function public.noon_guard_mark() set search_path = public;
alter function public.noon_guard_day_student() set search_path = public;
alter function public.set_updated_at() set search_path = public;
alter function public.upgrade_planner_columns_20261016() set search_path = public;
alter function public.checkin_guard_task() set search_path = public;
alter function public.checkin_guard_mark() set search_path = public;
alter function public._slog_today() set search_path = public;
