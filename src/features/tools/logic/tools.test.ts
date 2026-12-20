import { describe, expect, it } from "vitest";
import { READ_CARDS, bombCells, cardsSentence, drawGroups, drawPool, formatClock, formatStopwatch, levelLight, pickRandom, rmsToLevel } from "./tools";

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
