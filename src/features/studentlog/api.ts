import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { fetchAll } from "../../lib/fetchAll";
import { must, supabase } from "../../lib/supabase";
import type { LogBatch, LogCategory, LogShortcut, StudentLog } from "../../lib/types";
import { slogErrorText, slogRuleCode } from "./logic/errors";

const LOG_COLS = "id,batch_id,student_id,seat_snapshot,name_snapshot,event_date,category,content,parent_notified,notified_at,version,created_at,updated_at,deleted_at";

export const slogKeys = {
  all: ["slog"],
  logs: (classId: string, semesterId: string) => ["slog", "logs", classId, semesterId],
  latestBatch: (classId: string, semesterId: string) => ["slog", "latest-batch", classId, semesterId],
  shortcuts: (classId: string) => ["slog", "shortcuts", classId],
};

/** 業務規則的拒絕（版本衝突、驗證不過…）：重試也沒用，交給畫面提示，不進 SaveStatus 的重試 */
export class RuleError extends Error {
  code: string;
  /** SaveStatus 看到 rule 就不列入「未儲存，點此重試」 */
  readonly rule = true;
  constructor(code: string, text: string) { super(text); this.code = code; }
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    const code = slogRuleCode(error);
    if (code) throw new RuleError(code, slogErrorText(error));
    throw error;
  }
  return data as T;
}

/** 網路錯誤最多再試兩次；規則錯誤不重試 */
const retry = (count: number, err: unknown) => !(err instanceof RuleError) && count < 2;

// ───────────── 讀取 ─────────────

/** 這個班級、學期的所有紀錄（含回收桶）。各頁面共用這一份快照計算統計，數字才會一致（F04-04）。
 *  每 60 秒及回到前景時重讀，另一台裝置的變更會跟上（F09-02） */
export function useLogs(classId: string, semesterId: string) {
  return useQuery({
    queryKey: slogKeys.logs(classId, semesterId),
    enabled: !!semesterId,
    refetchInterval: 60_000,
    queryFn: () => fetchLogs(classId, semesterId),
  });
}

/** 直接讀一次（匯出用：匯出前重讀，四個工作表都用同一份快照） */
export const fetchLogs = (classId: string, semesterId: string) =>
  fetchAll<StudentLog>((from, to) => supabase.from("student_logs").select(LOG_COLS)
    .eq("class_id", classId).eq("semester_id", semesterId).order("id").range(from, to));

/** 這個班級、學期最後一個批次：「復原上一筆新增」與「重新選取上一批」都看它（F01-07、F08-01） */
export function useLatestBatch(classId: string, semesterId: string) {
  return useQuery({
    queryKey: slogKeys.latestBatch(classId, semesterId),
    enabled: !!semesterId,
    queryFn: async (): Promise<LogBatch | null> => {
      const rows = await must(supabase.from("student_log_batches").select("id,created_at,undone_at,input")
        .eq("class_id", classId).eq("semester_id", semesterId)
        .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1).returns<LogBatch[]>());
      return rows[0] ?? null;
    },
  });
}

export function useShortcuts(classId: string) {
  return useQuery({
    queryKey: slogKeys.shortcuts(classId),
    queryFn: () => must(supabase.from("student_log_shortcuts").select("id,class_id,category,label,sort_order")
      .eq("class_id", classId).order("sort_order").order("label").returns<LogShortcut[]>()),
  });
}

// ───────────── 寫入 ─────────────

/** 不回傳 promise：呼叫端的 onSuccess 不必等所有查詢重讀完（元件可能已因資料更新而卸載） */
const refreshLogs = (qc: QueryClient) => { qc.invalidateQueries({ queryKey: slogKeys.all }); };

export type CreateVars = {
  batchId: string; classId: string; semesterId: string; date: string; category: LogCategory;
  content: string; notified: boolean; studentIds: string[];
};
export type CreateResult = { batch_id: string; count: number; replayed: boolean };

/** 新增：batchId 是操作鍵，網路逾時自動重試或老師再按一次都不會重複新增 */
export function useCreateLogs() {
  const qc = useQueryClient();
  return useMutation({
    retry,
    mutationFn: (v: CreateVars) => rpc<CreateResult>("slog_create", {
      p_batch_id: v.batchId, p_class_id: v.classId, p_semester_id: v.semesterId, p_date: v.date, p_category: v.category,
      p_content: v.content, p_notified: v.notified, p_student_ids: v.studentIds,
    }),
    onSettled: () => refreshLogs(qc),
  });
}

export type UpdateVars = {
  id: string; version: number; studentId: string; date: string; category: LogCategory; content: string; notified: boolean;
};
export function useUpdateLog() {
  const qc = useQueryClient();
  return useMutation({
    retry,
    mutationFn: (v: UpdateVars) => rpc<{ id: string; version: number }>("slog_update", {
      p_id: v.id, p_version: v.version, p_student_id: v.studentId, p_date: v.date, p_category: v.category,
      p_content: v.content, p_notified: v.notified,
    }),
    onSettled: () => refreshLogs(qc),
  });
}

/** 快速勾選通知：先改畫面，失敗時還原並提示（F02/F03-06：避免假成功） */
export function useSetNotified(classId: string, semesterId: string) {
  const qc = useQueryClient();
  const key = slogKeys.logs(classId, semesterId);
  return useMutation({
    retry,
    mutationFn: (v: { ids: string[]; notified: boolean }) => rpc<number>("slog_set_notified", { p_ids: v.ids, p_notified: v.notified }),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<StudentLog[]>(key);
      const ids = new Set(v.ids);
      const at = new Date().toISOString();
      qc.setQueryData<StudentLog[]>(key, (list) => list?.map((r) => !ids.has(r.id) || r.parent_notified === v.notified ? r
        : { ...r, parent_notified: v.notified, notified_at: v.notified ? at : null }));
      return { prev };
    },
    onError: (_e, _v, ctx) => { if (ctx?.prev) qc.setQueryData(key, ctx.prev); },
    onSettled: () => refreshLogs(qc),
  });
}

function useSimpleRpc<V>(fn: string, args: (v: V) => Record<string, unknown>) {
  const qc = useQueryClient();
  return useMutation({
    retry,
    mutationFn: (v: V) => rpc<unknown>(fn, args(v)),
    onSettled: () => refreshLogs(qc),
  });
}

export const useDeleteLog = () => useSimpleRpc<string>("slog_delete", (id) => ({ p_id: id }));
export const useRestoreLog = () => useSimpleRpc<string>("slog_restore", (id) => ({ p_id: id }));
export const usePurgeLogs = () => useSimpleRpc<string[]>("slog_purge", (ids) => ({ p_ids: ids }));
export const useUndoBatch = () =>
  useSimpleRpc<{ batchId: string; versions: Record<string, number> }>("slog_undo_batch", (v) => ({ p_batch_id: v.batchId, p_versions: v.versions }));

/** 匯出稽核：只記條件與筆數。記錄失敗不影響已下載的檔案 */
export async function logExport(classId: string, scope: Record<string, string>, count: number) {
  await supabase.rpc("slog_log_export", { p_class_id: classId, p_scope: scope, p_count: count });
}

// ───────────── 快捷事件（直接讀寫，RLS 限定本人） ─────────────

export function useShortcutMutations(classId: string) {
  const qc = useQueryClient();
  const key = slogKeys.shortcuts(classId);
  const opts = { retry, onSettled: () => { qc.invalidateQueries({ queryKey: key }); } };
  const wrap = async (p: PromiseLike<{ data: unknown; error: unknown }>) => {
    const { error } = await p;
    if (error) {
      const code = slogRuleCode(error);
      if (code) throw new RuleError(code, slogErrorText(error));
      throw error;
    }
  };
  const add = useMutation({
    ...opts,
    mutationFn: (v: { category: LogCategory; label: string; sort_order: number }) =>
      wrap(supabase.from("student_log_shortcuts").insert({ class_id: classId, ...v })),
  });
  const rename = useMutation({
    ...opts,
    mutationFn: (v: { id: string; label: string }) => wrap(supabase.from("student_log_shortcuts").update({ label: v.label }).eq("id", v.id)),
  });
  const remove = useMutation({
    ...opts,
    mutationFn: (id: string) => wrap(supabase.from("student_log_shortcuts").delete().eq("id", id)),
  });
  /** 排序：把整個分類的順序重寫成 1..n */
  const reorder = useMutation({
    ...opts,
    mutationFn: async (ids: string[]) => {
      for (const [i, id] of ids.entries()) await wrap(supabase.from("student_log_shortcuts").update({ sort_order: i + 1 }).eq("id", id));
    },
    onMutate: async (ids) => {
      await qc.cancelQueries({ queryKey: key });
      const order = new Map(ids.map((id, i) => [id, i + 1]));
      qc.setQueryData<LogShortcut[]>(key, (list) => list?.map((s) => order.has(s.id) ? { ...s, sort_order: order.get(s.id)! } : s)
        .sort((a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label)));
    },
  });
  return { add, rename, remove, reorder };
}
