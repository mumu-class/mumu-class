import { describe, expect, test } from "vitest";
import { buildCommentPrompt, commentFeatureOn, periodRange } from "./comment";

describe("家長評語素材", () => {
  test("下學期開學後才出現", () => {
    expect(commentFeatureOn("2026-08-31")).toBe(false);
    expect(commentFeatureOn("2027-02-11")).toBe(true);
  });
  test("期間：本週、上週、本月、上個月", () => {
    expect(periodRange("this-week", "2027-03-03")).toEqual({ from: "2027-03-01", to: "2027-03-07" });
    expect(periodRange("last-week", "2027-03-03")).toEqual({ from: "2027-02-22", to: "2027-02-28" });
    expect(periodRange("this-month", "2027-03-03")).toEqual({ from: "2027-03-01", to: "2027-03-31" });
    expect(periodRange("last-month", "2027-03-03")).toEqual({ from: "2027-02-01", to: "2027-02-28" });
  });
  test("只收期間內的紀錄、依日期排序，沒有紀錄回傳 null", () => {
    const logs = [
      { event_date: "2027-03-04", category: "life" as const, content: "主動整理書櫃" },
      { event_date: "2027-03-02", category: "study" as const, content: "數學訂正\n準時完成" },
      { event_date: "2027-02-20", category: "peer" as const, content: "不在期間" },
    ];
    const text = buildCommentPrompt({ name: "孩子", period: "this-week", range: periodRange("this-week", "2027-03-03"), logs, length: "short", parent: "媽媽" })!;
    expect(text).toContain("給媽媽的週近況評語");
    expect(text.indexOf("3/2［課業］數學訂正 準時完成")).toBeLessThan(text.indexOf("3/4［生活］主動整理書櫃"));
    expect(text).not.toContain("不在期間");
    expect(buildCommentPrompt({ name: "孩子", period: "last-week", range: { from: "2027-01-01", to: "2027-01-07" }, logs, length: "short", parent: "" })).toBeNull();
  });
});
