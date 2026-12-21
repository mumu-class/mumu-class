import { describe, expect, it } from "vitest";
import { BAG_NAME, SUBMIT_NAME, WHITEBOARD_NAME, defaultMorningItems, morningMissing, morningSchoolDay, type MorningDay } from "./morning";

const sem = { start: "2026-12-14", end: "2026-12-25", holidays: {} as Record<string, string>, offDays: new Set<string>() };

describe("早上打卡台", () => {
  it("每天固定三項（書包、聯絡簿、小白板缺件），不帶入規劃表內容", () => {
    expect(defaultMorningItems()).toEqual([{ kind: "bag", name: BAG_NAME }, { kind: "submit", name: SUBMIT_NAME }, { kind: "submit", name: WHITEBOARD_NAME }]);
    expect(SUBMIT_NAME).toBe("繳交聯絡簿＋作業");
  });

  it("用規劃表判斷是不是上學日", () => {
    expect(morningSchoolDay({ ...sem, today: "2026-12-21" })).toBe(true);
    expect(morningSchoolDay({ ...sem, today: "2026-12-19" })).toBeNull(); // 週末不在規劃表上：不自動建立
    expect(morningSchoolDay({ ...sem, holidays: { "2026-12-21": "假" }, today: "2026-12-21" })).toBe(false);
    expect(morningSchoolDay({ ...sem, today: "2027-01-05" })).toBeNull();
  });

  it("未完成名單不含請假的學生", () => {
    const day = {
      morning_items: [{ id: "a", kind: "bag", sort_order: 1 }, { id: "b", kind: "extra", sort_order: 2 }],
      morning_marks: [{ item_id: "a", student_id: "s1" }, { item_id: "b", student_id: "s1" }, { item_id: "a", student_id: "s2" }],
      morning_leaves: [{ student_id: "s3" }],
    } as unknown as MorningDay;
    const st = [1, 2, 3].map((n) => ({ id: `s${n}`, student_no: n, name_zh: `生${n}` }));
    const rows = morningMissing(day, st);
    expect(rows.map((r) => [r.student.student_no, r.items.map((i) => i.id)])).toEqual([[2, ["b"]]]);
    expect(morningMissing(day, st, new Set(["a"]))).toEqual([]);
  });
});
