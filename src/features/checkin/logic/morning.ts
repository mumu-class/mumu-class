/**
 * 早上打卡台（2026-12-19 老師需求，同日修正；2026-12-21 加「小白板缺件」）：每天固定三項
 * 「整理今天書包」「繳交聯絡簿＋作業」「小白板缺件」（固定項目不移到任務打卡、不轉作業小管家），
 * 不帶入規劃表的內容；其他項目由老師自己新增。規劃表只用來判斷今天是不是上學日（只讀）。
 */
import { buildRows } from "../../planner/logic/calendar";

export const MORNING_DEADLINE = "09:55";
export const BAG_NAME = "整理今天書包";
export const SUBMIT_NAME = "繳交聯絡簿＋作業";
export const WHITEBOARD_NAME = "小白板缺件";

export type MorningKind = "bag" | "submit" | "extra";
export type MorningItem = {
  id: string; day_id: string; kind: MorningKind; name: string; detail: string;
  homework_item_id: string | null; deadline: string; sort_order: number;
  /** 期限到時還有人沒完成，已搬到一般打卡台 */
  moved_at?: string | null;
};
export type MorningMark = { item_id: string; student_id: string; result: "ontime" | "late"; done_at: string };
export type MorningDay = {
  id: string; class_id: string; date: string; status: "open" | "archived";
  transferred_at: string | null; transfer_summary: { item: string; missing: number }[] | null;
  morning_items: MorningItem[]; morning_marks: MorningMark[]; morning_leaves: { student_id: string }[];
};
export type NewMorningItem = { kind: MorningKind; name: string; detail?: string; homework_item_id?: string | null };

/** 建立當天時的固定三項。小白板缺件和聯絡簿一樣用 submit（固定項目；資料庫只分 bag／submit／extra），排在聯絡簿後面 */
export function defaultMorningItems(): NewMorningItem[] {
  return [{ kind: "bag", name: BAG_NAME }, { kind: "submit", name: SUBMIT_NAME }, { kind: "submit", name: WHITEBOARD_NAME }];
}

/** 規劃表上今天是不是上學日；不在學期裡回傳 null */
export function morningSchoolDay(args: { start: string; end: string; holidays: Record<string, string>; offDays: Set<string>; today: string }): boolean | null {
  const row = buildRows(args.start, args.end, args.holidays, args.offDays).find((r) => r.key === args.today);
  return row ? row.isSchoolDay : null;
}

/** 依顯示順序：書包 → 繳交 → 當天加項 */
export function sortItems(items: MorningItem[]): MorningItem[] {
  const rank = { bag: 0, submit: 1, extra: 2 } as const;
  return [...items].sort((a, b) => rank[a.kind] - rank[b.kind] || a.sort_order - b.sort_order || a.id.localeCompare(b.id));
}

/** 每位學生還沒完成的項目（請假、轉出的不列） */
export function morningMissing(day: MorningDay, students: { id: string; student_no: number; name_zh: string }[], itemIds?: Set<string>) {
  const done = new Set(day.morning_marks.map((m) => `${m.item_id}|${m.student_id}`));
  const leave = new Set(day.morning_leaves.map((l) => l.student_id));
  const items = sortItems(day.morning_items).filter((i) => !itemIds || itemIds.has(i.id));
  return students.filter((s) => !leave.has(s.id)).map((s) => ({
    student: s, items: items.filter((i) => !done.has(`${i.id}|${s.id}`)),
  })).filter((r) => r.items.length > 0);
}
