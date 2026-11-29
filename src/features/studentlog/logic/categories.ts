import type { LogCategory } from "../../../lib/types";

/** 固定五類（PRD F01-03）。顏色只輔助辨識，畫面上一律同時寫出文字 */
export const CATEGORIES: { key: LogCategory; label: string; color: string; tint: string }[] = [
  { key: "study", label: "課業", color: "#3f6f9f", tint: "#e8f0f8" },
  { key: "life", label: "生活", color: "#4c7a5c", tint: "#e6f0e8" },
  { key: "peer", label: "同儕", color: "#9a6a2f", tint: "#f7eddc" },
  { key: "state", label: "狀態", color: "#7a5f9c", tint: "#f0eaf7" },
  { key: "other", label: "其他", color: "#5f6a6a", tint: "#edf0f0" },
];

export const CATEGORY_KEYS = CATEGORIES.map((c) => c.key);
const BY_KEY = new Map(CATEGORIES.map((c) => [c.key, c]));
export const categoryOf = (k: LogCategory) => BY_KEY.get(k)!;
export const categoryLabel = (k: LogCategory) => BY_KEY.get(k)?.label ?? k;
export const isCategory = (s: string | null | undefined): s is LogCategory => !!s && BY_KEY.has(s as LogCategory);

/** 事件內容、快捷文字的長度上限（PRD 03 建議值；超過時擋下並提示，不默默截斷） */
export const CONTENT_MAX = 2000;
export const SHORTCUT_MAX = 80;
