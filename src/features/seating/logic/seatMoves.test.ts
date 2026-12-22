import { describe, expect, it } from "vitest";
import { applySeatPlan, dropChanges, planSeatChanges, rowChanges } from "./seatMoves";
import type { Seat } from "../../../lib/types";

const seat = (row: number, col: number, student_id: string | null, is_leader = false): Seat => ({ layout_id: "L", row, col, student_id, is_leader });
const cur = [seat(0, 0, "a", true), seat(0, 1, "b"), seat(1, 0, "c")];
const run = (changes: ReturnType<typeof dropChanges>) => applySeatPlan(cur, planSeatChanges(cur, changes), "L");
const who = (s: Seat[], r: number, c: number) => s.find((x) => x.row === r && x.col === c)?.student_id ?? null;

describe("座位拖拉", () => {
  it("拖到有人的座位：兩人交換", () => {
    const s = run(dropChanges(cur, "a", { row: 0, col: 1 }));
    expect([who(s, 0, 0), who(s, 0, 1)]).toEqual(["b", "a"]);
  });
  it("拖到空位：原本的座位變空", () => {
    const s = run(dropChanges(cur, "b", { row: 1, col: 1 }));
    expect([who(s, 0, 1), who(s, 1, 1)]).toEqual([null, "b"]);
  });
  it("從尚未安排拖到有人的座位：原本的人回到尚未安排", () => {
    const s = run(dropChanges(cur, "d", { row: 1, col: 0 }));
    expect(who(s, 1, 0)).toBe("d");
    expect(s.some((x) => x.student_id === "c")).toBe(false);
  });
  it("先清空再放上，沒動到的座位（含組長）不變", () => {
    const plan = planSeatChanges(cur, dropChanges(cur, "b", { row: 1, col: 0 }));
    expect(plan.clear).toEqual(expect.arrayContaining([{ row: 1, col: 0 }, { row: 0, col: 1 }]));
    expect(plan.clear.some((p) => p.row === 0 && p.col === 0)).toBe(false);
    expect(applySeatPlan(cur, plan, "L").find((x) => x.student_id === "a")?.is_leader).toBe(true);
  });
  it("拖回原位：不改", () => {
    expect(dropChanges(cur, "a", { row: 0, col: 0 })).toEqual([]);
  });
});

describe("整排輸入", () => {
  const st = [{ id: "a", student_no: 1 }, { id: "b", student_no: 2 }, { id: "c", student_no: 17 }];
  it("由左到右放進這一排，- 是空位，少的後面留空", () => {
    const r = rowChanges("17 - 1", 2, 4, st);
    expect("changes" in r && r.changes.map((c) => c.studentId)).toEqual(["c", null, "a", null]);
  });
  it("座號不存在、重複、太多都會提醒", () => {
    expect(rowChanges("1 99", 0, 3, st)).toEqual({ error: "沒有 99 號（或已轉出）" });
    expect(rowChanges("1 1", 0, 3, st)).toEqual({ error: "1 號重複了" });
    expect(rowChanges("1 2 17 1", 0, 3, st)).toEqual({ error: "這一排只有 3 個座位，輸入了 4 個" });
  });
  it("輸入別排的學生：搬過來，原本的座位變空", () => {
    const r = rowChanges("17", 0, 2, st);
    if (!("changes" in r)) throw new Error();
    const s = applySeatPlan(cur, planSeatChanges(cur, r.changes), "L");
    expect([who(s, 0, 0), who(s, 0, 1), who(s, 1, 0)]).toEqual(["c", null, null]);
  });
});
