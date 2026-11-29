import type { LogCategory, StudentLog } from "../../../lib/types";

// 明細篩選（PRD F02-03、F03-03、F06-01）。統計總覽不套篩選，避免誤以為整體數字縮減。

export type LogFilter = {
  q: string;
  category: LogCategory | "all";
  notified: "all" | "yes" | "no";
  from: string;
  to: string;
};
export const EMPTY_FILTER: LogFilter = { q: "", category: "all", notified: "all", from: "", to: "" };

export const isFiltered = (f: LogFilter) =>
  f.q.trim() !== "" || f.category !== "all" || f.notified !== "all" || f.from !== "" || f.to !== "";

/** 關鍵字是子字串比對：英文不分大小寫、忽略前後空白 */
export function matches(r: StudentLog, f: LogFilter): boolean {
  const q = f.q.trim().toLowerCase();
  return (f.category === "all" || r.category === f.category)
    && (f.notified === "all" || r.parent_notified === (f.notified === "yes"))
    && (!f.from || r.event_date >= f.from)
    && (!f.to || r.event_date <= f.to)
    && (!q || r.content.toLowerCase().includes(q));
}

export const applyFilter = (rows: StudentLog[], f: LogFilter) => rows.filter((r) => matches(r, f));

/** 預設事件日期新到舊、同日建立時間新到舊；asc 整個反過來。同一刻建立的（同批）依座號 */
export function sortLogs(rows: StudentLog[], dir: "desc" | "asc" = "desc", seatOf: (r: StudentLog) => number = (r) => r.seat_snapshot): StudentLog[] {
  const k = dir === "desc" ? -1 : 1;
  return [...rows].sort((a, b) =>
    k * a.event_date.localeCompare(b.event_date) || k * a.created_at.localeCompare(b.created_at) || seatOf(a) - seatOf(b));
}

/** 網址參數 ↔ 篩選條件，讓鑽取、返回與匯出入口帶得進條件 */
export function filterFromParams(p: URLSearchParams): LogFilter {
  const c = p.get("c");
  const n = p.get("n");
  return {
    q: p.get("q") ?? "",
    category: c === "study" || c === "life" || c === "peer" || c === "state" || c === "other" ? c : "all",
    notified: n === "yes" || n === "no" ? n : "all",
    from: p.get("from") ?? "",
    to: p.get("to") ?? "",
  };
}

export function filterToParams(f: LogFilter, extra: Record<string, string | undefined> = {}): URLSearchParams {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(extra)) if (v) p.set(k, v);
  // 不在這裡去空白：輸入框綁著網址，去掉的話打字時打不出詞與詞中間的空白（比對時才忽略前後空白）
  if (f.q.trim()) p.set("q", f.q);
  if (f.category !== "all") p.set("c", f.category);
  if (f.notified !== "all") p.set("n", f.notified);
  if (f.from) p.set("from", f.from);
  if (f.to) p.set("to", f.to);
  return p;
}
