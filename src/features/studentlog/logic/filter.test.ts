import { describe, expect, it } from "vitest";
import { applyFilter, EMPTY_FILTER, filterFromParams, filterToParams, isFiltered, sortLogs } from "./filter";
import { log } from "./fixtures.test-util";

const rows = [
  log({ student_id: "s2", event_date: "2026-11-25", category: "study", content: "國語未完成訂正" }),
  log({ student_id: "s8", event_date: "2026-11-19", category: "study", content: "Math HW missing", parent_notified: true, notified_at: "2026-11-19T02:00:00Z" }),
  log({ student_id: "s8", event_date: "2026-11-24", category: "life", content: "物品未整理" }),
];

describe("applyFilter", () => {
  it("關鍵字是子字串、英文不分大小寫、忽略前後空白", () => {
    expect(applyFilter(rows, { ...EMPTY_FILTER, q: "  訂正 " }).map((r) => r.student_id)).toEqual(["s2"]);
    expect(applyFilter(rows, { ...EMPTY_FILTER, q: "hw" })).toHaveLength(1);
  });
  it("分類、通知狀態、日期區間（含端點）交叉", () => {
    expect(applyFilter(rows, { ...EMPTY_FILTER, category: "study", notified: "no" })).toHaveLength(1);
    expect(applyFilter(rows, { ...EMPTY_FILTER, from: "2026-11-19", to: "2026-11-24" })).toHaveLength(2);
    expect(applyFilter(rows, { ...EMPTY_FILTER, notified: "yes" })[0].content).toBe("Math HW missing");
  });
  it("沒有條件時是完整列表", () => {
    expect(applyFilter(rows, EMPTY_FILTER)).toHaveLength(3);
    expect(isFiltered(EMPTY_FILTER)).toBe(false);
    expect(isFiltered({ ...EMPTY_FILTER, q: " " })).toBe(false);
  });
});

describe("sortLogs", () => {
  it("預設事件日期新到舊，可反轉", () => {
    expect(sortLogs(rows).map((r) => r.event_date)).toEqual(["2026-11-25", "2026-11-24", "2026-11-19"]);
    expect(sortLogs(rows, "asc").map((r) => r.event_date)).toEqual(["2026-11-19", "2026-11-24", "2026-11-25"]);
  });
  it("同日依建立時間新到舊，同一刻依座號", () => {
    const a = log({ student_id: "s15", event_date: "2026-11-25", category: "study", created_at: "2026-11-25T03:00:00Z" });
    const b = log({ student_id: "s2", event_date: "2026-11-25", category: "study", created_at: "2026-11-25T03:00:00Z" });
    const c = log({ student_id: "s1", event_date: "2026-11-25", category: "study", created_at: "2026-11-25T04:00:00Z" });
    expect(sortLogs([a, b, c]).map((r) => r.student_id)).toEqual(["s1", "s2", "s15"]);
  });
  it("不改動原陣列", () => {
    const copy = [...rows];
    sortLogs(rows, "asc");
    expect(rows).toEqual(copy);
  });
});

describe("網址參數", () => {
  it("來回轉換", () => {
    const f = { q: "訂正", category: "life" as const, notified: "yes" as const, from: "2026-11-23", to: "2026-11-29" };
    const p = filterToParams(f, { s: "id1" });
    expect(p.get("s")).toBe("id1");
    expect(filterFromParams(p)).toEqual(f);
  });
  it("不認得的值回到預設", () => {
    expect(filterFromParams(new URLSearchParams("c=bad&n=maybe"))).toEqual(EMPTY_FILTER);
  });
});
