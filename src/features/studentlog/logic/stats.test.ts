import { describe, expect, it } from "vitest";
import { log } from "./fixtures.test-util";
import { activeLogs, countCategories, heatLevel, summarize } from "./stats";

describe("統計定義（PRD 05 統計例、U20）", () => {
  // 3 人課業（02、08、15）＋2 人生活（08、21）＋1 人生活（15）
  const rows = [
    log({ student_id: "s2", event_date: "2026-11-25", category: "study" }),
    log({ student_id: "s8", event_date: "2026-11-25", category: "study" }),
    log({ student_id: "s15", event_date: "2026-11-25", category: "study" }),
    log({ student_id: "s8", event_date: "2026-11-25", category: "life" }),
    log({ student_id: "s21", event_date: "2026-11-25", category: "life", parent_notified: true, notified_at: "x" }),
    log({ student_id: "s15", event_date: "2026-11-25", category: "life" }),
    log({ student_id: "s2", event_date: "2026-11-25", category: "peer", deleted_at: "2026-11-25T05:00:00Z" }),
  ];
  it("6 筆紀錄、4 人、課業 3、生活 3；刪除的不算", () => {
    const a = activeLogs(rows);
    expect(summarize(a)).toEqual({ records: 6, students: 4, notified: 1 });
    const c = countCategories(a);
    expect([c.study, c.life, c.peer, c.state, c.other, c.total, c.notified]).toEqual([3, 3, 0, 0, 0, 6, 1]);
  });
  it("熱度級距最多 4", () => {
    expect([0, 1, 3, 4, 9].map(heatLevel)).toEqual([0, 1, 3, 4, 4]);
  });
});
