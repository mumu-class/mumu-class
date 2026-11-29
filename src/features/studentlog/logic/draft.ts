import type { LogCategory } from "../../../lib/types";
import { isCategory } from "./categories";

// 未提交的草稿（PRD F01-08）：存在這台裝置，依帳號、班級、學期分開。
// opKey 是送出中的操作鍵（= 批次 id）：逾時或重新整理後再按儲存，沿用同一個鍵，伺服器不會重複新增（F01-06）。

export type Draft = {
  date: string; ids: string[]; category: LogCategory; content: string; notified: boolean;
  opKey: string | null;
  /** 最後一次修改的台北日期；空白草稿隔天打開時日期回到今天 */
  touched: string;
};

const PREFIX = "mumu.slog.";
export const draftKey = (userId: string, classId: string, semesterId: string) => `${PREFIX}draft.${userId}.${classId}.${semesterId}`;

export const freshDraft = (today: string, category: LogCategory = "study"): Draft =>
  ({ date: today, ids: [], category, content: "", notified: false, opKey: null, touched: today });

export const draftIsEmpty = (d: Draft) => d.ids.length === 0 && d.content.trim() === "";

/** 讀回的草稿：格式不對就重來；只保留仍在籍的學生；未來日期改回今天 */
export function restoreDraft(raw: unknown, today: string, activeIds: Set<string>): Draft {
  const d = raw as Partial<Draft> | null;
  if (!d || typeof d !== "object" || typeof d.date !== "string" || !Array.isArray(d.ids) || !isCategory(d.category)) {
    return freshDraft(today);
  }
  const ids = d.ids.filter((x): x is string => typeof x === "string" && activeIds.has(x));
  const content = typeof d.content === "string" ? d.content : "";
  let date = /^\d{4}-\d{2}-\d{2}$/.test(d.date) && d.date <= today ? d.date : today;
  if (!ids.length && !content.trim() && d.touched !== today) date = today;
  return {
    date, ids, category: d.category, content, notified: d.notified === true,
    opKey: typeof d.opKey === "string" ? d.opKey : null, touched: typeof d.touched === "string" ? d.touched : today,
  };
}

/** 儲存成功後：保留日期與分類，清空學生、內容、通知勾選（F01-06） */
export const afterSave = (d: Draft): Draft => ({ ...d, ids: [], content: "", notified: false, opKey: null });

export function loadDraft(key: string, today: string, activeIds: Set<string>): Draft {
  try {
    const s = localStorage.getItem(key);
    return restoreDraft(s ? JSON.parse(s) : null, today, activeIds);
  } catch {
    return freshDraft(today);
  }
}

export function saveDraft(key: string, d: Draft): boolean {
  try { localStorage.setItem(key, JSON.stringify(d)); return true; } catch { return false; }
}

/** 登出時清掉這台裝置上所有觀察紀錄的草稿，換帳號不會看到前一位的內容（U36） */
export function clearAllDrafts(storage: Storage = localStorage) {
  try {
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k?.startsWith(PREFIX)) keys.push(k); }
    keys.forEach((k) => storage.removeItem(k));
  } catch { /* 讀不到 storage 就沒有草稿可清 */ }
}
