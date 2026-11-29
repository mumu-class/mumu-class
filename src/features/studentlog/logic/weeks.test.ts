import { describe, expect, it } from "vitest";
import { addDays, mondayOf, monthRange, semesterWeeks, weekNo, weekText } from "./weeks";

describe("semesterWeeks", () => {
  const weeks = semesterWeeks("2026-08-31", "2027-01-20");
  it("以週一為一週開始，115 上共 21 週", () => {
    expect(weeks).toHaveLength(21);
    expect(weeks[0]).toEqual({ no: 1, start: "2026-08-31", end: "2026-09-06" });
    expect(weeks[12]).toEqual({ no: 13, start: "2026-11-23", end: "2026-11-29" });
    expect(weeks[20]).toEqual({ no: 21, start: "2027-01-18", end: "2027-01-20" });
  });
  it("學期不是從週一開始時，第一週從開學日起算", () => {
    const w = semesterWeeks("2026-09-02", "2026-09-20");
    expect(w.map((x) => [x.no, x.start, x.end])).toEqual([[1, "2026-09-02", "2026-09-06"], [2, "2026-09-07", "2026-09-13"], [3, "2026-09-14", "2026-09-20"]]);
    expect(weekNo(w, "2026-09-07")).toBe(2);
  });
  it("起訖日顛倒時沒有週次", () => expect(semesterWeeks("2027-01-20", "2026-08-31")).toEqual([]));
});

describe("weekNo", () => {
  const weeks = semesterWeeks("2026-08-31", "2027-01-20");
  it("事件日期決定週次（含週末）", () => {
    expect(weekNo(weeks, "2026-11-25")).toBe(13);
    expect(weekNo(weeks, "2026-11-29")).toBe(13);
    expect(weekNo(weeks, "2026-11-30")).toBe(14);
  });
  it("學期外是 0（未歸屬）", () => {
    expect(weekNo(weeks, "2026-08-30")).toBe(0);
    expect(weekNo(weeks, "2027-01-21")).toBe(0);
    expect(weekText(0)).toBe("未歸屬週次");
    expect(weekText(13)).toBe("第 13 週");
  });
});

describe("日期工具", () => {
  it("addDays 跨月、跨年", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
  });
  it("mondayOf", () => {
    expect(mondayOf("2026-11-29")).toBe("2026-11-23");
    expect(mondayOf("2026-11-23")).toBe("2026-11-23");
  });
  it("monthRange", () => {
    expect(monthRange("2026-11-25")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(monthRange("2028-02-10")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });
});
