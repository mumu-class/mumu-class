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
  /** 某一項某位學生免打卡（12/23）；舊資料沒有 */
  morning_exempts?: { item_id: string; student_id: string }[];
};

/** 每一格的狀態（老師的全班一覽表用） */
export type MorningCell = "ontime" | "late" | "exempt" | "leave" | "todo";
export function morningCell(day: MorningDay, itemId: string, studentId: string): MorningCell {
  const mk = day.morning_marks.find((m) => m.item_id === itemId && m.student_id === studentId);
  if (mk) return mk.result;
  if (day.morning_leaves.some((l) => l.student_id === studentId)) return "leave";
  if ((day.morning_exempts ?? []).some((e) => e.item_id === itemId && e.student_id === studentId)) return "exempt";
  return "todo";
}
export const exemptKeys = (day: MorningDay) => new Set((day.morning_exempts ?? []).map((e) => `${e.item_id}|${e.student_id}`));
export type NewMorningItem = { kind: MorningKind; name: string; detail?: string; homework_item_id?: string | null };

export type MorningFixed = { kind: "bag" | "submit"; name: string };
/** 早修固定項目的預設（2027-01-02 老師確認：繳交聯絡簿＋作業、整理今天書包；不再放小白板缺件） */
export const DEFAULT_MORNING_FIXED: MorningFixed[] = [{ kind: "submit", name: SUBMIT_NAME }, { kind: "bag", name: BAG_NAME }];
/** 老師可以勾選的常用固定項目 */
export const MORNING_FIXED_CHOICES: MorningFixed[] = [...DEFAULT_MORNING_FIXED, { kind: "submit", name: WHITEBOARD_NAME }];

/** 建立當天時的固定項目：照設定（沒有設定用預設）。固定項目一律是 bag／submit（資料庫只分 bag／submit／extra） */
export function defaultMorningItems(fixed?: MorningFixed[] | null): NewMorningItem[] {
  const list = fixed ?? DEFAULT_MORNING_FIXED;
  return list.filter((f) => f.name.trim()).slice(0, 8).map((f) => ({ kind: f.kind === "bag" ? "bag" : "submit", name: f.name.trim().slice(0, 60) }));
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
  const done = new Set([...day.morning_marks.map((m) => `${m.item_id}|${m.student_id}`), ...exemptKeys(day)]);
  const leave = new Set(day.morning_leaves.map((l) => l.student_id));
  const items = sortItems(day.morning_items).filter((i) => !itemIds || itemIds.has(i.id));
  return students.filter((s) => !leave.has(s.id)).map((s) => ({
    student: s, items: items.filter((i) => !done.has(`${i.id}|${s.id}`)),
  })).filter((r) => r.items.length > 0);
}
