import { useMemo } from "react";
import { itemTitle, useClassData } from "../../lib/classData";
import { useOpenTasks } from "../checkin/api";
import { missingByStudent, withLiveNames } from "../checkin/logic/stats";
import { morningMissing, sortItems } from "../checkin/logic/morning";
import { morningToday, useMorningDay } from "../checkin/morningApi";
import { useAssignments } from "../homework/api";
import type { Notice, Retention } from "./logic/board";
import type { WaitingList } from "./BoardScreen";
import { oweList, shortLabel } from "./logic/retentionLabels";

export type RetentionOption = { id: string; label: string; missing: number; short?: string };
export type RetentionOptions = { tasks: RetentionOption[]; morning: RetentionOption[]; homework: RetentionOption[] };

/**
 * 課間留班名單。只讀取，不改動打卡與作業資料；免交、請假、已轉出的學生不列入。
 * - 沒設定（或選「任務打卡全部」）：任務打卡「一般任務」中，進行中任務還沒全部完成的學生（原本的做法）。
 * - 自己勾選：任務打卡、早上打卡台、作業小管家中勾選的項目，任一項沒完成就列入。
 *   勾選的項目已結束（封存、刪除、換天）就自動略過。
 */
export function useRetentionList(classId: string, retention?: Retention): WaitingList & { options: RetentionOptions } {
  const { students, allStudents, items } = useClassData();
  const open = useOpenTasks(classId, true);
  const hw = useAssignments(classId);
  const morning = useMorningDay(classId, morningToday(), true);
  const picked = retention?.mode === "picked";

  const options = useMemo<RetentionOptions>(() => {
    const tasks = (open.data ?? []).map((t) => withLiveNames(t, allStudents));
    const activeIds = new Set(students.map((s) => s.id));
    const names = items.filter((i) => !i.archived_at).map((i) => i.name);
    return {
      tasks: tasks.map((t) => ({ id: t.id, label: t.name, missing: missingByStudent([t]).length, short: shortLabel(t.name, names) })),
      morning: morning.data && morning.data.status === "open"
        ? sortItems(morning.data.morning_items).filter((i) => !i.moved_at).map((i) => ({
          id: i.id, label: i.name, missing: morningMissing(morning.data!, students, new Set([i.id])).length, short: shortLabel(i.name, names),
        }))
        : [],
      homework: (hw.data ?? []).filter((a) => a.status === "open").map((a) => ({
        id: a.id, label: itemTitle(items, a.item_id, a.note),
        short: items.find((i) => i.id === a.item_id)?.name ?? itemTitle(items, a.item_id, a.note),
        missing: a.homework_checks.filter((c) => c.status === "missing" && activeIds.has(c.student_id)).length,
      })),
    };
  }, [open.data, hw.data, morning.data, students, allStudents, items]);

  const base = { options };
  if (!picked) {
    if (open.error) return { ...base, status: "error", seats: [] };
    if (open.isLoading || !open.data) return { ...base, status: "loading", seats: [] };
    const tasks = open.data.map((t) => withLiveNames(t, allStudents));
    // 沒有進行中的任務時不能說「全員完成」（PRD：避免與全員完成混淆）
    if (tasks.length === 0) return { ...base, status: "none", seats: [] };
    const owe = oweList(options.tasks);
    return { ...base, status: "ready", seats: missingByStudent(tasks).map((r) => r.student_no), items: owe };
  }

  const r = retention!;
  if ((r.tasks.length && open.error) || (r.homework.length && hw.error) || (r.morning.length && morning.error)) return { ...base, status: "error", seats: [] };
  if ((r.tasks.length && open.isLoading) || (r.homework.length && hw.isLoading) || (r.morning.length && morning.isLoading)) return { ...base, status: "loading", seats: [] };
  const pickT = new Set(r.tasks), pickH = new Set(r.homework), pickM = new Set(r.morning);
  const tasks = (open.data ?? []).filter((t) => pickT.has(t.id)).map((t) => withLiveNames(t, allStudents));
  const hwOpen = (hw.data ?? []).filter((a) => a.status === "open" && pickH.has(a.id));
  const mItems = morning.data && morning.data.status === "open" ? morning.data.morning_items.filter((i) => pickM.has(i.id)) : [];
  const rule = `依勾選的 ${tasks.length + hwOpen.length + mItems.length} 項`;
  if (tasks.length + hwOpen.length + mItems.length === 0) return { ...base, status: "none", seats: [], rule, emptyText: r.tasks.length + r.homework.length + r.morning.length ? "勾選的項目都已結束，請重新勾選" : "還沒有勾選項目" };
  const byId = new Map(students.map((s) => [s.id, s.student_no]));
  const seats = new Set<number>();
  missingByStudent(tasks).forEach((x) => seats.add(x.student_no));
  for (const a of hwOpen) for (const c of a.homework_checks) if (c.status === "missing" && byId.has(c.student_id)) seats.add(byId.get(c.student_id)!);
  if (mItems.length) morningMissing(morning.data!, students, new Set(mItems.map((i) => i.id))).forEach((x) => seats.add(x.student.student_no));
  // 名單下面列出要補的項目（只列還有人沒完成的），順序：早上打卡台、任務打卡、作業小管家
  const pickedIds = new Set([...pickT, ...pickH, ...pickM]);
  const owe = oweList([...options.morning, ...options.tasks, ...options.homework].filter((o) => pickedIds.has(o.id)));
  return { ...base, status: "ready", seats: [...seats], rule, items: owe };
}

export type NoticeRow = { id: string; label: string; seats: number[] };
export type NoticeList = { status: "off" | "loading" | "ready" | "error"; rows: NoticeRow[] };

/**
 * 看板的缺件公告（12/30 老師需求）：勾選的項目各自列出缺交的座號。只讀取，不改動打卡與作業資料；
 * 免交、免打卡、請假、已轉出的學生不列入。勾選的項目已結束（封存、換天、移走）就自動略過。
 */
export function useNoticeList(classId: string, notice?: Notice): NoticeList {
  const { students, allStudents, items } = useClassData();
  const open = useOpenTasks(classId, true);
  const hw = useAssignments(classId);
  const morning = useMorningDay(classId, morningToday(), true);
  return useMemo<NoticeList>(() => {
    if (!notice || notice.tasks.length + notice.morning.length + notice.homework.length === 0) return { status: "off", rows: [] };
    if ((notice.tasks.length && open.error) || (notice.homework.length && hw.error) || (notice.morning.length && morning.error)) return { status: "error", rows: [] };
    if ((notice.tasks.length && open.isLoading) || (notice.homework.length && hw.isLoading) || (notice.morning.length && morning.isLoading)) return { status: "loading", rows: [] };
    const names = items.filter((i) => !i.archived_at).map((i) => i.name);
    const noOf = new Map(students.map((s) => [s.id, s.student_no]));
    const sort = (xs: number[]) => [...new Set(xs)].sort((a, b) => a - b);
    const rows: NoticeRow[] = [];
    const day = morning.data && morning.data.status === "open" ? morning.data : null;
    if (day) for (const i of sortItems(day.morning_items)) {
      if (!notice.morning.includes(i.id) || i.moved_at) continue;
      rows.push({ id: i.id, label: shortLabel(i.name, names), seats: sort(morningMissing(day, students, new Set([i.id])).map((r) => r.student.student_no)) });
    }
    for (const t of (open.data ?? []).map((x) => withLiveNames(x, allStudents))) {
      if (!notice.tasks.includes(t.id)) continue;
      rows.push({ id: t.id, label: shortLabel(t.name, names), seats: sort(missingByStudent([t]).map((r) => r.student_no)) });
    }
    for (const a of hw.data ?? []) {
      if (a.status !== "open" || !notice.homework.includes(a.id)) continue;
      rows.push({
        id: a.id, label: items.find((i) => i.id === a.item_id)?.name ?? itemTitle(items, a.item_id, a.note),
        seats: sort(a.homework_checks.filter((c) => c.status === "missing" && noOf.has(c.student_id)).map((c) => noOf.get(c.student_id)!)),
      });
    }
    return { status: "ready", rows };
  }, [notice, open.data, open.error, open.isLoading, hw.data, hw.error, hw.isLoading, morning.data, morning.error, morning.isLoading, students, allStudents, items]);
}
