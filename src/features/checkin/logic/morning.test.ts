import { describe, expect, it } from "vitest";
import { BAG_NAME, SUBMIT_NAME, WHITEBOARD_NAME, defaultMorningItems, morningCell, morningMissing, morningSchoolDay, type MorningDay } from "./morning";

const sem = { start: "2026-12-14", end: "2026-12-25", holidays: {} as Record<string, string>, offDays: new Set<string>() };

describe("早上打卡台", () => {
  it("早修固定項目：預設繳交聯絡簿＋作業、整理今天書包（2027-01-02 起不放小白板缺件），老師可以改", () => {
    expect(defaultMorningItems()).toEqual([{ kind: "submit", name: SUBMIT_NAME }, { kind: "bag", name: BAG_NAME }]);
    expect(SUBMIT_NAME).toBe("繳交聯絡簿＋作業");
    expect(defaultMorningItems([{ kind: "bag", name: BAG_NAME }, { kind: "submit", name: WHITEBOARD_NAME }, { kind: "submit", name: "  " }]))
      .toEqual([{ kind: "bag", name: BAG_NAME }, { kind: "submit", name: WHITEBOARD_NAME }]);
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

describe("早上打卡台：每一格免打卡（12/23）", () => {
  const item = (id: string) => ({ id, day_id: "d", kind: "extra" as const, name: id, detail: "", homework_item_id: null, deadline: "09:55:00", sort_order: 1 });
  const day: MorningDay = {
    id: "d", class_id: "c", date: "2030-01-07", status: "open", transferred_at: null, transfer_summary: null,
    morning_items: [item("a"), item("b")],
    morning_marks: [{ item_id: "a", student_id: "s1", result: "ontime", done_at: "" }, { item_id: "b", student_id: "s1", result: "late", done_at: "" }],
    morning_leaves: [{ student_id: "s3" }],
    morning_exempts: [{ item_id: "a", student_id: "s2" }],
  };
  const students = [1, 2, 3].map((n) => ({ id: `s${n}`, student_no: n, name_zh: `${n}` }));
  it("每一格的狀態", () => {
    expect(morningCell(day, "a", "s1")).toBe("ontime");
    expect(morningCell(day, "b", "s1")).toBe("late");
    expect(morningCell(day, "a", "s2")).toBe("exempt");
    expect(morningCell(day, "b", "s2")).toBe("todo");
    expect(morningCell(day, "a", "s3")).toBe("leave");
  });
  it("免打卡只影響那一項", () => {
    const m = morningMissing(day, students);
    expect(m.map((r) => [r.student.id, r.items.map((i) => i.id)])).toEqual([["s2", ["b"]]]);
  });
  it("沒有 morning_exempts 的舊資料照常", () => {
    const { morning_exempts: _x, ...old } = day;
    expect(morningMissing(old as MorningDay, students).find((r) => r.student.id === "s2")?.items.length).toBe(2);
  });
});
