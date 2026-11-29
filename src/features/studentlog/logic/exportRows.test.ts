import { describe, expect, it } from "vitest";
import type { StudentLog } from "../../../lib/types";
import { buildExportSheets, exportFilename, seatText, weeksInRange, type ExportContext } from "./exportRows";
import { log } from "./fixtures.test-util";
import { semesterWeeks } from "./weeks";

const weeks = semesterWeeks("2026-08-31", "2027-01-20");
const names: Record<string, [number, string]> = { s2: [2, "陳小宇"], s8: [8, "劉小明"] };
const ctx: ExportContext = {
  schoolYear: 115, semesterName: "115 上", className: "311", weeks,
  student: (r: StudentLog) => ({ no: names[r.student_id][0], name: names[r.student_id][1] }),
};
const students = [{ id: "s2", no: 2, name: "陳小宇" }, { id: "s8", no: 8, name: "劉小明" }];

describe("buildExportSheets", () => {
  const rows = [
    log({ student_id: "s8", event_date: "2026-11-25", category: "study", content: "=HYPERLINK(\"x\")", parent_notified: true, notified_at: "2026-11-25T01:30:00Z" }),
    log({ student_id: "s2", event_date: "2026-11-24", category: "life", content: "物品未整理" }),
    log({ student_id: "s2", event_date: "2027-02-01", category: "peer", content: "學期外" }),
  ];
  const [detail, person, weekly, notified] = buildExportSheets(ctx, rows, students, { from: "2026-11-23", to: "2026-11-29" });

  it("四個工作表、順序與名稱固定", () => {
    expect([detail, person, weekly, notified].map((s) => s.sheet)).toEqual(["事件明細", "個人累計", "每週統計", "家長通知"]);
  });
  it("事件明細：日期舊到新、座號保留前導零、內容是文字格不會當公式", () => {
    expect(detail.rows).toHaveLength(3);
    expect(detail.rows[0]).toEqual([115, { text: "115 上" }, { text: "311" }, "第 13 週", { date: "2026-11-24" }, { text: "02" },
      { text: "陳小宇" }, "生活", { text: "物品未整理" }, "否", null]);
    expect(detail.rows[1][8]).toEqual({ text: "=HYPERLINK(\"x\")" });
    expect(detail.rows[1][10]).toBe("2026-11-25 09:30");
    expect(detail.rows[2][3]).toBe("未歸屬週次");
  });
  it("個人累計含零", () => {
    expect(person.rows).toEqual([
      [{ text: "02" }, { text: "陳小宇" }, 0, 1, 1, 0, 0, 2, 0],
      [{ text: "08" }, { text: "劉小明" }, 1, 0, 0, 0, 0, 1, 1],
    ]);
  });
  it("每週統計：交集週次加上未歸屬，每位學生一列（含零）", () => {
    expect(weekly.rows.map((r) => [r[0], r[1], (r[2] as { text: string }).text, r[9]])).toEqual([
      ["第 13 週", "2026-11-23～2026-11-29", "02", 1], ["第 13 週", "2026-11-23～2026-11-29", "08", 1],
      ["未歸屬週次", "", "02", 1], ["未歸屬週次", "", "08", 0],
    ]);
  });
  it("家長通知只有已通知＝是", () => {
    expect(notified.rows).toHaveLength(1);
    expect(notified.rows[0][9]).toBe("是");
  });
  it("空資料仍有欄名與零統計", () => {
    const empty = buildExportSheets(ctx, [], students, { from: "2026-11-23", to: "2026-11-29" });
    expect(empty[0].header).toHaveLength(11);
    expect(empty[0].rows).toEqual([]);
    expect(empty[1].rows.map((r) => r[7])).toEqual([0, 0]);
    expect(empty[2].rows).toHaveLength(2);
  });
});

describe("weeksInRange", () => {
  it("沒有起訖日是整個學期", () => expect(weeksInRange(weeks, "", "")).toHaveLength(21));
  it("月份交集到的週次", () => expect(weeksInRange(weeks, "2026-11-01", "2026-11-30").map((w) => w.no)).toEqual([9, 10, 11, 12, 13, 14]));
});

describe("檔名與座號", () => {
  it("班級_學生觀察紀錄_日期", () => expect(exportFilename("311", "2026-11-25")).toBe("311_學生觀察紀錄_20261125.xlsx"));
  it("去掉檔名不能用的字元", () => expect(exportFilename("3/11", "2026-11-25")).toBe("311_學生觀察紀錄_20261125.xlsx"));
  it("座號補零", () => expect([seatText(2), seatText(30)]).toEqual(["02", "30"]));
});
