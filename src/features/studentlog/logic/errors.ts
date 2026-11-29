// RPC 以 raise exception 'slog_xxx' 拒絕的業務規則。這些錯誤重試也不會成功，直接提示，不進 SaveStatus 的重試

const TEXT = new Map([
  ["slog_forbidden", "沒有權限，請重新登入"],
  ["slog_bad_date", "日期不能是未來"],
  ["slog_bad_input", "請確認分類與事件內容（不可空白、最多 2,000 字）"],
  ["slog_no_student", "名單已更新，請重新選擇學生"],
  ["slog_conflict", "這筆紀錄已在其他裝置修改，請重新載入後再改"],
  ["slog_deleted", "這筆紀錄已被刪除"],
  ["slog_not_undoable", "這一批已經不能復原（可能已有更新的新增或已復原）"],
  ["slog_stale", "這一批紀錄剛剛有變動，請重新確認"],
]);

type ErrLike = { message?: unknown; code?: unknown } | null | undefined;

export function slogRuleCode(e: unknown): string | null {
  const err = e as ErrLike;
  if (err?.code === "23505") return "duplicate";
  return typeof err?.message === "string" && TEXT.has(err.message) ? err.message : null;
}

export function slogErrorText(e: unknown): string {
  const code = slogRuleCode(e);
  if (code === "duplicate") return "同分類已有相同的快捷文字";
  return (code && TEXT.get(code)) || "儲存失敗，請檢查網路後再試一次";
}
