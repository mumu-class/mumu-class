import { describe, expect, it } from "vitest";
import { READ_CARDS, bombCells, groupByReason, cardsSentence, drawGroups, drawPool, formatClock, formatStopwatch, levelLight, pickRandom, rmsToLevel } from "./tools";

const key = (ps: { row: number; col: number }[]) => ps.map((p) => `${p.row},${p.col}`).sort();

describe("炸彈超人圖形", () => {
  it("九宮格、小十字、直排、橫排、大十字；邊角不超出座位表", () => {
    expect(key(bombCells({ row: 2, col: 2 }, "九宮格", 5, 6))).toHaveLength(9);
    expect(key(bombCells({ row: 0, col: 0 }, "九宮格", 5, 6))).toEqual(["0,0", "0,1", "1,0", "1,1"]);
    expect(key(bombCells({ row: 0, col: 5 }, "小十字", 5, 6))).toEqual(["0,4", "0,5", "1,5"]);
    expect(bombCells({ row: 3, col: 1 }, "直排", 5, 6).every((p) => p.col === 1)).toBe(true);
    expect(bombCells({ row: 3, col: 1 }, "橫排", 5, 6)).toHaveLength(6);
    expect(bombCells({ row: 3, col: 1 }, "大十字", 5, 6)).toHaveLength(10);
  });
});

describe("抽籤名單", () => {
  const st = [1, 2, 3, 4].map((n) => ({ id: `s${n}`, student_no: n, name_zh: `生${n}`, group: n <= 2 ? 1 : 2 }));
  it("排除已抽過與請假，可只抽某一組", () => {
    expect(drawPool(st, new Set(["s1"]), new Set(["s3"])).map((s) => s.student_no)).toEqual([2, 4]);
    expect(drawPool(st, new Set(), new Set(), 2).map((s) => s.student_no)).toEqual([3, 4]);
    expect(drawGroups(st, new Set(["s1", "s2"]), new Set())).toEqual([2]);
  });
  it("隨機抽：空名單回傳 null，rand=0.999 取最後一個", () => {
    expect(pickRandom([])).toBeNull();
    expect(pickRandom([1, 2, 3], () => 0.999)).toBe(3);
  });
});

describe("朗誦卡", () => {
  const c = (id: string) => READ_CARDS.find((x) => x.id === id)!;
  it("而且／或 組成一句話", () => {
    expect(cardsSentence([c("g3")], "and")).toBe("第三組的人");
    expect(cardsSentence([c("g3"), c("girl")], "and")).toBe("第三組、而且女生的人");
    expect(cardsSentence([c("g3"), c("girl")], "or")).toBe("第三組，或女生的人");
    expect(READ_CARDS.filter((x) => x.group === "組別")).toHaveLength(6);
    expect(READ_CARDS.filter((x) => x.group === "橫排")).toHaveLength(5);
  });
});

describe("時間與音量", () => {
  it("倒數與碼表格式", () => {
    expect(formatClock(299_001)).toBe("05:00");
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(3_600_000)).toBe("1:00:00");
    expect(formatStopwatch(65_432)).toBe("01:05.43");
  });
  it("音量換算與紅綠燈", () => {
    expect(rmsToLevel(0)).toBe(0);
    expect(rmsToLevel(1)).toBe(100);
    expect(rmsToLevel(0.05)).toBeGreaterThan(30);
    expect(levelLight(40, 50, 70)).toBe("green");
    expect(levelLight(55, 50, 70)).toBe("yellow");
    expect(levelLight(70, 50, 70)).toBe("red");
  });
});

import { groupTotals, scoreTotals, topStudents } from "./tools";
describe("小計前幾名", () => {
  it("第 6 名以後有同分也不會當機，同分同名次", async () => {
    const { topStudents } = await import("./tools");
    const st = Array.from({ length: 8 }, (_, i) => ({ id: `s${i}` }));
    const totals = new Map([["s0", 50], ["s1", 40], ["s2", 30], ["s3", 20], ["s4", 10], ["s5", 5], ["s6", 5], ["s7", 5]]);
    expect(topStudents(st, totals, 5).map((r) => r.rank)).toEqual([1, 2, 3, 4, 5]);
    const tie = new Map([["s0", 10], ["s1", 10], ["s2", 8], ["s3", 8], ["s4", 8], ["s5", 8], ["s6", 1]]);
    expect(topStudents(st, tie, 5).map((r) => r.rank)).toEqual([1, 1, 3, 3, 3, 3]);
  });
});

describe("笑臉加碼", () => {
  it("一個笑臉 5 元：+1 變 5×笑臉，其他加 5×笑臉；扣分不加碼", async () => {
    const { boostedDelta } = await import("./tools");
    expect(boostedDelta(1, 0, "plus")).toBe(1);
    expect(boostedDelta(1, 1, "plus")).toBe(5);
    expect(boostedDelta(1, 2, "plus")).toBe(10);
    expect(boostedDelta(5, 1, "plus")).toBe(10);
    expect(boostedDelta(100, 5, "plus")).toBe(125);
    expect(boostedDelta(10, 3, "minus")).toBe(-10);
  });
});

describe("課堂計分器", () => {
  const st = [1, 2, 3, 4].map((n) => ({ id: `s${n}`, student_no: n, name_zh: `生${n}`, group: n <= 2 ? 1 : 2 }));
  const log = [
    { id: "a", studentId: "s1", delta: 10, at: 1 }, { id: "b", studentId: "s2", delta: 10, at: 2 },
    { id: "c", studentId: "s3", delta: 5, at: 3 }, { id: "d", studentId: "s3", delta: -5, at: 4 }, { id: "e", studentId: "s4", delta: 50, at: 5 },
  ];
  it("加扣分加總、前幾名同分並列、整組排名", () => {
    const t = scoreTotals(log);
    expect(t.get("s3")).toBe(0);
    expect(topStudents(st, t, 2).map((r) => [r.student.student_no, r.rank])).toEqual([[4, 1], [1, 2], [2, 2]]);
    expect(groupTotals(st, t)).toEqual([{ group: 2, total: 50, rank: 1 }, { group: 1, total: 20, rank: 2 }]);
  });
});

import { answerList, buzzResult, ideaClouds, similar, voteCounts } from "./tools";
describe("學生平板", () => {
  const ev = (id: number, seat: number, kind: string, at: number, body = "", round = 1, device = `d${seat}`) => ({ id, device, seat, kind, round, body, at });
  it("搶答：開始前按犯規，之後依伺服器時間排序，同組只算一次", () => {
    const groupOf: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 3 };
    const r = buzzResult([ev(1, 4, "press", 900), ev(2, 3, "press", 1100), ev(3, 2, "press", 1150), ev(4, 1, "press", 1200), ev(5, 4, "press", 1300), ev(6, 3, "press", 999, "", 0)], 1, 1000, (s) => `g${groupOf[s]}`);
    expect(r).toEqual({ order: ["g2", "g1"], fouls: ["g3"] });
  });
  it("投票以最後一票為準；答題只算第一個答案、依先後", () => {
    const es = [ev(1, 1, "vote", 1, "0"), ev(2, 2, "vote", 2, "1"), ev(3, 1, "vote", 3, "1"), ev(4, 3, "vote", 4, "9")];
    expect(voteCounts(es, 1, 2)).toEqual({ counts: [0, 2], voters: 2 });
    const as = answerList([ev(1, 2, "answer", 1500, "  光合作用 "), ev(2, 1, "answer", 1200, "呼吸"), ev(3, 2, "answer", 1600, "改答案")].sort((a, b) => a.at - b.at), 1, 1000);
    expect(as.map((a) => [a.seat, a.body, a.secs])).toEqual([[1, "呼吸", 0.2], [2, "光合作用", 0.5]]);
  });
  it("相似的想法聚在一起", () => {
    expect(similar("回收", "資源回收")).toBe(true);
    expect(similar("少用塑膠袋", "少用塑膠袋！")).toBe(true);
    expect(similar("節約用水", "騎腳踏車")).toBe(false);
    const c = ideaClouds([{ id: 1, body: "資源回收" }, { id: 2, body: "騎腳踏車" }, { id: 3, body: "回收" }, { id: 4, body: "資源回收" }]);
    expect(c.map((x) => [x.label, x.items.length])).toEqual([["資源回收", 3], ["騎腳踏車", 1]]);
  });
});

describe("撲滿小計依原因分類（12/29）", () => {
  const pool = [{ id: "a", student_no: 3 }, { id: "b", student_no: 8 }, { id: "c", student_no: 12 }];
  const log = [
    { id: "1", studentId: "a", delta: 10, at: 1, reason: "午睡" }, { id: "2", studentId: "a", delta: 10, at: 2, reason: "午睡" },
    { id: "3", studentId: "b", delta: 10, at: 3, reason: "午睡" }, { id: "4", studentId: "c", delta: 5, at: 4, reason: null },
    { id: "5", studentId: "b", delta: 15, at: 5, reason: "上課" }, { id: "6", studentId: "c", delta: 3, at: 6, reason: "幫忙搬書" },
    { id: "7", studentId: "c", delta: -3, at: 7, reason: "幫忙搬書" },
  ];
  it("同一人同一原因合併、總分高的在前、沒寫原因最後、合計為 0 的人不列", () => {
    const g = groupByReason(pool, log);
    expect(g.map((x) => [x.reason, x.total, x.people.map((p) => [p.s.student_no, p.d])])).toEqual([
      ["午睡", 30, [[3, 20], [8, 10]]], ["上課", 15, [[8, 15]]], ["沒寫原因", 5, [[12, 5]]],
    ]);
    expect(g[0].other).toBe(false);
  });
  it("自己打的原因標成其他", () => {
    const g = groupByReason(pool, [{ id: "x", studentId: "a", delta: 2, at: 1, reason: "幫忙搬書" }]);
    expect(g[0]).toMatchObject({ reason: "幫忙搬書", other: true, none: false });
  });
});

describe("撲滿：復原上一步只復原手動的（2027-01-02）", () => {
  it("跳過打卡自動扣分", async () => {
    const { lastManual, signed } = await import("./tools");
    const log = [
      { id: "a", studentId: "s1", delta: 5, at: 1 },
      { id: "b", studentId: "s2", delta: -50, at: 2, reason: "中午打卡", auto: true },
    ];
    expect(lastManual(log)?.id).toBe("a");
    expect(lastManual([log[1]])).toBeUndefined();
    expect([signed(5), signed(-50), signed(0)]).toEqual(["+5", "-50", "0"]);
  });
});
