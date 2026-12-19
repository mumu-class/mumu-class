import { describe, expect, it } from "vitest";
import { BAG_NAME, CONTACT_BOOK, defaultMorningItems, morningMissing, morningSources, type MorningDay } from "./morning";

const sem = { start: "2026-12-14", end: "2026-12-25", holidays: {} as Record<string, string>, offDays: new Set<string>() };

describe("早上打卡台預設項目", () => {
  it("書包帶今天的作業總覽＋訂簽；繳交帶前一個上學日的作業（不含考試預告）", () => {
    const values = {
      "2026-12-18": { 國習: "L3", 數學: "習作p.20", 國複卷: "訂簽" },
      "2026-12-21": { 甲本: "L4", 字詞考: "L4" },
      "2026-12-22": { 社單元考: "3" },
    };
    const src = morningSources({ ...sem, values, today: "2026-12-21" });
    expect(src.prevDate).toBe("2026-12-18");
    const items = defaultMorningItems(src.today, src.prev);
    expect(items[0].name).toBe(BAG_NAME);
    expect(items[0].detail).toContain("甲本｜L4");
    expect(items[0].detail).toContain("週二考社3單元考");
    expect(items.filter((i) => i.kind === "submit").map((i) => i.name)).toEqual([CONTACT_BOOK, "國習 L3", "數學 習作p.20", "國複卷 訂簽"]);
  });

  it("前一天是假日就往前找；學期第一天只有聯絡簿", () => {
    const src = morningSources({ ...sem, holidays: { "2026-12-18": "假" }, values: { "2026-12-17": { 國習: "L2" } }, today: "2026-12-21" });
    expect(src.prevDate).toBe("2026-12-17");
    const first = morningSources({ ...sem, values: {}, today: "2026-12-14" });
    expect(defaultMorningItems(first.today, first.prev).map((i) => i.name)).toEqual([BAG_NAME, CONTACT_BOOK]);
  });

  it("不在學期裡：isSchoolDay = null", () => {
    expect(morningSources({ ...sem, values: {}, today: "2027-01-05" }).isSchoolDay).toBeNull();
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
