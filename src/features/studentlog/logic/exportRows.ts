import type { StudentLog } from "../../../lib/types";
import { fmtStamp } from "../../checkin/logic/time";
import { CATEGORIES, categoryLabel } from "./categories";
import { countCategories, groupBy } from "./stats";
import { weekNo, weekText, type Week } from "./weeks";

// Excel 匯出的四個工作表（PRD F07、「四個工作表」）。純函式，寫檔在 xlsx.ts。
// 日期用日期格式；座號、姓名、事件內容一律存成文字格（不會被當成數字或公式執行）。

export type XCell = string | number | null | { date: string } | { text: string };
export type XSheet = { sheet: string; header: string[]; rows: XCell[][] };
export type ExportStudent = { id: string; no: number; name: string };
export type ExportContext = {
  schoolYear: number; semesterName: string; className: string; weeks: Week[];
  /** 依 student_id 取目前的座號姓名；找不到時用紀錄上的快照 */
  student: (r: StudentLog) => { no: number; name: string };
};

export const seatText = (no: number) => String(no).padStart(2, "0");
const text = (s: string): XCell => ({ text: s });

const DETAIL_HEADER = ["學年度", "學期", "班級", "週次", "日期", "座號", "姓名", "分類", "事件內容", "已通知家長", "標記時間"];

function detailRows(ctx: ExportContext, rows: StudentLog[]): XCell[][] {
  return [...rows]
    .sort((a, b) => a.event_date.localeCompare(b.event_date) || ctx.student(a).no - ctx.student(b).no || a.created_at.localeCompare(b.created_at))
    .map((r) => {
      const s = ctx.student(r);
      return [
        ctx.schoolYear, text(ctx.semesterName), text(ctx.className), weekText(weekNo(ctx.weeks, r.event_date)),
        { date: r.event_date }, text(seatText(s.no)), text(s.name), categoryLabel(r.category), text(r.content),
        r.parent_notified ? "是" : "否", r.notified_at ? fmtStamp(r.notified_at) : null,
      ];
    });
}

const countCells = (rows: StudentLog[]): XCell[] => {
  const c = countCategories(rows);
  return [...CATEGORIES.map((x) => c[x.key]), c.total, c.notified];
};

/** 匯出範圍交集到的週次；沒有起訖日就是整個學期 */
export function weeksInRange(weeks: Week[], from: string, to: string): Week[] {
  return weeks.filter((w) => (!to || w.start <= to) && (!from || w.end >= from));
}

export function buildExportSheets(ctx: ExportContext, rows: StudentLog[], students: ExportStudent[], range: { from: string; to: string }): XSheet[] {
  const byStudent = groupBy(rows, (r) => r.student_id);
  const byWeek = groupBy(rows, (r) => weekNo(ctx.weeks, r.event_date));
  const catHeader = CATEGORIES.map((c) => c.label);

  const weekly: XCell[][] = [];
  const weekList: { no: number; label: string }[] = weeksInRange(ctx.weeks, range.from, range.to)
    .map((w) => ({ no: w.no, label: `${w.start}～${w.end}` }));
  if (byWeek.has(0)) weekList.push({ no: 0, label: "" });
  for (const w of weekList) {
    const inWeek = groupBy(byWeek.get(w.no) ?? [], (r) => r.student_id);
    for (const s of students) {
      weekly.push([weekText(w.no), w.label, text(seatText(s.no)), text(s.name), ...countCells(inWeek.get(s.id) ?? [])]);
    }
  }

  return [
    { sheet: "事件明細", header: DETAIL_HEADER, rows: detailRows(ctx, rows) },
    {
      sheet: "個人累計",
      header: ["座號", "姓名", ...catHeader, "合計", "已通知筆數"],
      rows: students.map((s) => [text(seatText(s.no)), text(s.name), ...countCells(byStudent.get(s.id) ?? [])]),
    },
    { sheet: "每週統計", header: ["週次", "週起迄日", "座號", "姓名", ...catHeader, "合計", "已通知筆數"], rows: weekly },
    { sheet: "家長通知", header: DETAIL_HEADER, rows: detailRows(ctx, rows.filter((r) => r.parent_notified)) },
  ];
}

/** 311_學生觀察紀錄_20261125.xlsx；班級名稱去掉檔名不能用的字元 */
export function exportFilename(className: string, today: string): string {
  const safe = className.replace(/[\\/:*?"<>|]/g, "").trim() || "班級";
  return `${safe}_學生觀察紀錄_${today.replace(/-/g, "")}.xlsx`;
}
