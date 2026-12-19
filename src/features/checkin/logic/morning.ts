/**
 * 早上打卡台的預設項目（2026-12-19 老師需求）：
 * - 「整理今天書包」：內容是規劃表「今天」的作業總覽＋訂簽總覽。
 * - 「繳交聯絡簿和作業」：聯絡簿，加上「前一個上學日」作業總覽的每一項，每項分開打勾（老師可增刪）。
 * 只讀規劃表，不寫入。
 */
import { buildRows, nextSchoolDay, prevSchoolDay, type DayRow } from "../../planner/logic/calendar";
import { summaryItems, summaryText, type DayValues, type Summary, type SummaryItem } from "../../planner/logic/rules";

export const MORNING_DEADLINE = "09:55";
export const BAG_NAME = "整理今天書包";
export const SUBMIT_GROUP = "繳交聯絡簿和作業";
export const CONTACT_BOOK = "聯絡簿";

export type MorningKind = "bag" | "submit" | "extra";
export type MorningItem = {
  id: string; day_id: string; kind: MorningKind; name: string; detail: string;
  homework_item_id: string | null; deadline: string; sort_order: number;
};
export type MorningMark = { item_id: string; student_id: string; result: "ontime" | "late"; done_at: string };
export type MorningDay = {
  id: string; class_id: string; date: string; status: "open" | "archived";
  transferred_at: string | null; transfer_summary: { item: string; missing: number }[] | null;
  morning_items: MorningItem[]; morning_marks: MorningMark[]; morning_leaves: { student_id: string }[];
};
export type NewMorningItem = { kind: MorningKind; name: string; detail?: string; homework_item_id?: string | null };

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const itemLine = (x: SummaryItem) => (x.plain ? x.text : `${x.label} ${x.text}`.trim());

/** 規劃表一天的作業總覽（含下一個上學日的考試預告）；那天不在學期裡回傳 null */
export function plannerSummary(rows: DayRow[], values: Record<string, DayValues>, date: string): Summary | null {
  const row = rows.find((r) => r.key === date);
  if (!row) return null;
  const next = nextSchoolDay(rows, date);
  return summaryItems(values[date] ?? {}, next ? { vals: values[next.key] ?? {}, dow: next.dow } : null);
}

export function bagDetail(today: Summary | null): string {
  if (!today) return "";
  const parts = [];
  if (today.homework.length) parts.push(`作業：${summaryText(today.homework)}`);
  if (today.sign.length) parts.push(`訂簽：${summaryText(today.sign)}`);
  return clip(parts.join("\n"), 600);
}

/** 建立當天時的預設項目。前一個上學日的考試預告不算要交的作業 */
export function defaultMorningItems(today: Summary | null, prev: Summary | null): NewMorningItem[] {
  const out: NewMorningItem[] = [{ kind: "bag", name: BAG_NAME, detail: bagDetail(today) }, { kind: "submit", name: CONTACT_BOOK }];
  const seen = new Set([CONTACT_BOOK]);
  for (const x of [...(prev?.homework ?? []), ...(prev?.sign ?? [])]) {
    if (x.plain) continue;
    const name = clip(itemLine(x), 60);
    if (seen.has(name)) continue;
    seen.add(name);
    out.push({ kind: "submit", name });
  }
  return out;
}

/** 規劃表的格子 → 每天的值（與規劃表頁相同的組法） */
export function plannerValues(entries: { date: string; column_id: string; value: string }[], colKey: Map<string, string>) {
  const v: Record<string, DayValues> = {};
  for (const e of entries) { const k = colKey.get(e.column_id); if (k) (v[e.date] ??= {})[k] = e.value; }
  return v;
}

/** 今天與前一個上學日的作業總覽 */
export function morningSources(args: {
  start: string; end: string; holidays: Record<string, string>; offDays: Set<string>;
  values: Record<string, DayValues>; today: string;
}): { isSchoolDay: boolean | null; today: Summary | null; prev: Summary | null; prevDate: string | null } {
  const rows = buildRows(args.start, args.end, args.holidays, args.offDays);
  const row = rows.find((r) => r.key === args.today);
  const prev = row ? prevSchoolDay(rows, args.today) : null;
  return {
    isSchoolDay: row ? row.isSchoolDay : null,
    today: plannerSummary(rows, args.values, args.today),
    prev: prev ? plannerSummary(rows, args.values, prev.key) : null,
    prevDate: prev?.key ?? null,
  };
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
