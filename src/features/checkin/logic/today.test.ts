import { describe, expect, it } from "vitest";
import type { MorningDay } from "./morning";
import type { NoonView } from "./noon";
import { buildToday, dailyClose, itemStats, nextSlot, noonCutoff, noonVisible, studentStatus, undoLabel } from "./today";

const S = [1, 2, 3, 4].map((n) => ({ id: `s${n}`, student_no: n, name_zh: `學生${n}` }));

const morning: MorningDay = {
  id: "d", class_id: "c", date: "2027-01-04", status: "open", transferred_at: null, transfer_summary: null,
  morning_items: [
    { id: "bag", day_id: "d", kind: "bag", name: "整理今天書包", detail: "", homework_item_id: null, deadline: "09:55:00", sort_order: 20 },
    { id: "sub", day_id: "d", kind: "submit", name: "繳交聯絡簿＋作業", detail: "", homework_item_id: null, deadline: "09:55:00", sort_order: 10 },
    { id: "ex", day_id: "d", kind: "extra", name: "國習訂正", detail: "L3", homework_item_id: null, deadline: "09:55:00", sort_order: 30 },
    { id: "gone", day_id: "d", kind: "extra", name: "舊的已移走", detail: "", homework_item_id: null, deadline: "09:55:00", sort_order: 40, moved_at: "x" },
  ],
  morning_marks: [
    { item_id: "bag", student_id: "s1", result: "ontime", done_at: "x" },
    { item_id: "sub", student_id: "s1", result: "late", done_at: "x" },
  ],
  morning_leaves: [{ student_id: "s3" }],
  morning_exempts: [{ item_id: "ex", student_id: "s2" }],
};

const noon: NoonView & { classExempt: Set<string> } = {
  items: [
    { template_id: "n1", day_item_id: "di1", name: "整理環境（桌面＋地板）", deadline: "12:50", sort_order: 0 },
    { template_id: "n2", day_item_id: "di2", name: "喝水裝水上廁所", deadline: "12:50", sort_order: 1 },
  ],
  students: S.map((s) => ({ student_id: s.id, student_no: s.student_no, name_zh: s.name_zh, on_leave: s.id === "s4" })),
  mark: (t, sid) => ({ result: t === "n1" && sid === "s1" ? "ontime" : "pending", done_at: null, source: null }),
  classExempt: new Set(["n2"]),
};

const tasks = [
  { id: "t1", slot: 2, name: "數習", note: "p.30", task_date: "2027-01-04", status: "open",
    checkin_task_marks: [
      { student_id: "s1", state: "done" as const, removed_at: null }, { student_id: "s2", state: "exempt" as const, removed_at: null },
      { student_id: "s3", state: "pending" as const, removed_at: null }, { student_id: "s4", state: "pending" as const, removed_at: "x" },
    ] },
  { id: "t2", slot: 1, name: "明天的", note: "", task_date: "2027-01-05", status: "open", checkin_task_marks: [] },
];

describe("今日打卡台", () => {
  const data = buildToday({ today: "2027-01-04", morning, noon, tasks });

  it("三組依序：早修（照設定順序：繳交、書包）→ 中午 → 其他（加項、任務）；移走的、明天的不列", () => {
    expect(data.items.map((i) => `${i.group}:${i.name}`)).toEqual([
      "morning:繳交聯絡簿＋作業", "morning:整理今天書包", "noon:整理環境（桌面＋地板）", "noon:喝水裝水上廁所", "other:國習訂正", "other:數習",
    ]);
  });

  it("每一格的狀態：請假、免、全班免、轉出", () => {
    expect(data.cell("m:sub", "s1")).toBe("late");
    expect(data.cell("m:bag", "s3")).toBe("leave");
    expect(data.cell("m:ex", "s2")).toBe("exempt");
    expect(data.cell("n:n2", "s1")).toBe("exempt");
    expect(data.cell("n:n1", "s4")).toBe("leave");
    expect(data.cell("t:t1", "s4")).toBe("na");
    expect(data.cell("t:t1", "s1")).toBe("ontime");
  });

  it("學生還欠什麼（免、請假、無關的不算）", () => {
    const s1 = studentStatus(data, "s1");
    expect(s1.owe.map((i) => i.name)).toEqual(["國習訂正"]);
    expect(s1.need.length).toBe(5);
    const s3 = studentStatus(data, "s3");
    expect(s3.owe.map((i) => i.name)).toEqual(["整理環境（桌面＋地板）", "數習"]); // 全天請假：早上的項目都不用打
    expect(studentStatus(data, "s2").owe.map((i) => i.name)).toEqual(["繳交聯絡簿＋作業", "整理今天書包", "整理環境（桌面＋地板）"]);
  });

  it("老師看的每一項：已交、還缺、全班免", () => {
    const sub = itemStats(data, S, data.items[0]);
    expect([sub.done, sub.total, sub.missing.map((s) => s.id)]).toEqual([1, 3, ["s2", "s4"]]);
    const n2 = itemStats(data, S, data.items[3]);
    expect(n2.allExempt).toBe(true);
    expect(itemStats(data, S, data.items[2]).allExempt).toBe(false);
  });

  it("時間規則：舊日子照舊", () => {
    expect(noonCutoff("2027-01-04")).toBe("13:35");
    expect(noonCutoff("2026-12-31")).toBe("17:00");
    expect(dailyClose("2027-01-04")).toBe("17:10");
    expect(dailyClose("2026-12-31")).toBe("17:05");
    expect(noonVisible("12:09", "2027-01-04")).toBe(false);
    expect(noonVisible("12:10", "2027-01-04")).toBe(true);
    expect(noonVisible("13:35", "2027-01-04")).toBe(false);
  });

  it("下一個空格、最多 12 格", () => {
    expect(nextSlot([{ slot: 1, status: "open" }, { slot: 3, status: "open" }, { slot: 2, status: "archived" }])).toBe(2);
    expect(nextSlot(Array.from({ length: 12 }, (_, i) => ({ slot: i + 1, status: "open" })))).toBeNull();
  });

  it("按錯了的提示文字", () => {
    const it0 = data.items[0], it1 = data.items[1], it2 = data.items[4];
    expect(undoLabel(S[2], [{ item: it1, studentId: "s3" }])).toBe("剛剛：03 學生3 完成了 整理今天書包");
    expect(undoLabel(S[2], [it0, it1, it2].map((item) => ({ item, studentId: "s3" })))).toBe("剛剛：03 學生3 完成了 繳交聯絡簿＋作業、整理今天書包 等 3 項");
  });
});
