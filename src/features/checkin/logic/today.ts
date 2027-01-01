/**
 * 今日打卡台（2027-01-02 老師需求）：早修、中午、其他三組合成一個打卡台給學生用。
 * 早修是早上打卡台的固定項目；中午是中午打卡台的固定項目（12:10 出現、13:35 結算）；
 * 其他是早上打卡台的加項與任務打卡（一般打卡台，最多 12 項）。資料仍存在原本的三個地方，紀錄頁照舊。
 */
import { morningCell, sortItems, type MorningDay } from "./morning";
import type { NoonView } from "./noon";

export type TodayGroup = "morning" | "noon" | "other";
export const GROUP_LABEL: Record<TodayGroup, string> = { morning: "早修", noon: "中午", other: "其他" };
/** na：這項和這位學生無關（轉出、名單外） */
export type TodayCell = "ontime" | "late" | "exempt" | "leave" | "todo" | "na";
export type TodaySrc =
  | { t: "morning"; itemId: string }
  | { t: "noon"; templateId: string }
  | { t: "task"; taskId: string };
export type TodayItem = { key: string; group: TodayGroup; name: string; detail: string; src: TodaySrc };
export type TodayStudent = { id: string; student_no: number; name_zh: string };
export type TodayData = { items: TodayItem[]; cell: (key: string, studentId: string) => TodayCell };

/** 中午項目 12:10 起出現 */
export const NOON_SHOW_FROM = "12:10";
/** 中午結算時間（伺服器 _noon_cutoff：2027-01-03 起 13:35，之前 17:00） */
export const noonCutoff = (date: string) => (date >= "2027-01-03" ? "13:35" : "17:00");
/** 一般打卡台、早上打卡台的每日結算（伺服器 _checkin_close） */
export const dailyClose = (date: string) => (date >= "2027-01-03" ? "17:10" : "17:05");
/** 一般打卡台（其他項目）最多 12 項 */
export const MAX_SLOTS = 12;
export const SLOTS = Array.from({ length: MAX_SLOTS }, (_, i) => i + 1);

export function noonVisible(nowHHMM: string, date: string): boolean {
  return nowHHMM >= NOON_SHOW_FROM && nowHHMM < noonCutoff(date);
}

type TaskLike = {
  id: string; slot: number; name: string; note: string; task_date: string; status: string;
  checkin_task_marks: { student_id: string; state: "pending" | "done" | "exempt"; removed_at: string | null }[];
};

export function buildToday(args: {
  today: string;
  morning: MorningDay | null | undefined;
  noon: (NoonView & { classExempt: Set<string> }) | null;
  tasks: TaskLike[];
}): TodayData {
  const items: TodayItem[] = [];
  const cells = new Map<string, (sid: string) => TodayCell>();
  const add = (it: TodayItem, f: (sid: string) => TodayCell) => { items.push(it); cells.set(it.key, f); };

  const m = args.morning;
  if (m && m.status === "open") {
    // 固定項目照老師設定的順序（建立時的 sort_order）
    const list = m.morning_items.filter((i) => !i.moved_at && i.kind !== "extra")
      .sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id));
    for (const i of list) {
      add({ key: `m:${i.id}`, group: "morning", name: i.name, detail: "", src: { t: "morning", itemId: i.id } }, (sid) => morningCell(m, i.id, sid));
    }
  }
  const n = args.noon;
  if (n) {
    const onLeave = new Set(n.students.filter((s) => s.on_leave).map((s) => s.student_id));
    for (const i of n.items) {
      add({ key: `n:${i.template_id}`, group: "noon", name: i.name, detail: "", src: { t: "noon", templateId: i.template_id } }, (sid) => {
        if (onLeave.has(sid)) return "leave";
        if (n.classExempt.has(i.template_id)) return "exempt";
        const r = n.mark(i.template_id, sid).result;
        return r === "pending" ? "todo" : r;
      });
    }
  }
  if (m && m.status === "open") {
    for (const i of sortItems(m.morning_items).filter((x) => x.kind === "extra" && !x.moved_at)) {
      add({ key: `m:${i.id}`, group: "other", name: i.name, detail: i.detail, src: { t: "morning", itemId: i.id } }, (sid) => morningCell(m, i.id, sid));
    }
  }
  for (const t of [...args.tasks].filter((x) => x.status === "open" && x.task_date <= args.today).sort((a, b) => a.slot - b.slot)) {
    const marks = new Map(t.checkin_task_marks.map((x) => [x.student_id, x]));
    add({ key: `t:${t.id}`, group: "other", name: t.name, detail: t.note, src: { t: "task", taskId: t.id } }, (sid) => {
      const mk = marks.get(sid);
      if (!mk || mk.removed_at) return "na";
      return mk.state === "done" ? "ontime" : mk.state === "exempt" ? "exempt" : "todo";
    });
  }
  return { items, cell: (key, sid) => cells.get(key)?.(sid) ?? "na" };
}

const isDone = (c: TodayCell) => c === "ontime" || c === "late";
const counts = (c: TodayCell) => c === "ontime" || c === "late" || c === "todo";

/** 一位學生今天要做的（免打卡、請假、無關的不算）與還欠的 */
export function studentStatus(data: TodayData, studentId: string) {
  const need = data.items.filter((i) => counts(data.cell(i.key, studentId)));
  const owe = need.filter((i) => data.cell(i.key, studentId) === "todo");
  return { need, owe, done: need.length - owe.length };
}

/** 老師看的每一項：已交幾人、還缺誰、是不是全班免 */
export function itemStats(data: TodayData, students: TodayStudent[], item: TodayItem) {
  let done = 0, total = 0, exempt = 0;
  const missing: TodayStudent[] = [];
  for (const s of students) {
    const c = data.cell(item.key, s.id);
    if (c === "exempt") exempt++;
    if (!counts(c)) continue;
    total++;
    if (isDone(c)) done++;
    else missing.push(s);
  }
  // 全班免：沒有人還要做，而且有人是免（已經完成的不算）
  return { done, total, missing, exempt, allExempt: exempt > 0 && missing.length === 0 };
}

/** 下一個空的一般打卡台格子；滿了是 null */
export function nextSlot(tasks: { slot: number; status: string }[]): number | null {
  const used = new Set(tasks.filter((t) => t.status === "open").map((t) => t.slot));
  return SLOTS.find((s) => !used.has(s)) ?? null;
}

/** 剛剛那位學生按了哪些（給「按錯了」復原用） */
export type TodayAction = { item: TodayItem; studentId: string };
export function undoLabel(student: TodayStudent, actions: TodayAction[]): string {
  const names = actions.map((a) => a.item.name);
  const shown = names.slice(0, 2).join("、") + (names.length > 2 ? ` 等 ${names.length} 項` : "");
  return `剛剛：${String(student.student_no).padStart(2, "0")} ${student.name_zh} 完成了 ${shown}`;
}
