import type { LogCategory, StudentLog } from "../../../lib/types";
import { CATEGORY_KEYS } from "./categories";

// 共同統計定義（PRD F04-04）：有效紀錄＝未刪除；一人一事件一筆；學生數以 student_id 去重；已通知數是 parent_notified

export const activeLogs = (rows: StudentLog[]) => rows.filter((r) => !r.deleted_at);

export type Summary = { records: number; students: number; notified: number };
export function summarize(rows: StudentLog[]): Summary {
  return { records: rows.length, students: new Set(rows.map((r) => r.student_id)).size, notified: rows.filter((r) => r.parent_notified).length };
}

export type CategoryCounts = Record<LogCategory, number> & { total: number; notified: number };
export function countCategories(rows: StudentLog[]): CategoryCounts {
  const c = Object.fromEntries(CATEGORY_KEYS.map((k) => [k, 0])) as CategoryCounts;
  c.total = 0;
  c.notified = 0;
  for (const r of rows) { c[r.category]++; c.total++; if (r.parent_notified) c.notified++; }
  return c;
}

/** 依 key 分組（保留原本順序） */
export function groupBy<T, K>(rows: T[], key: (r: T) => K): Map<K, T[]> {
  const m = new Map<K, T[]>();
  for (const r of rows) { const k = key(r); const list = m.get(k); if (list) list.push(r); else m.set(k, [r]); }
  return m;
}

/** 熱度表的深淺級距 0–4；只表示筆數，不評定學生表現 */
export const heatLevel = (n: number) => Math.min(4, n);
