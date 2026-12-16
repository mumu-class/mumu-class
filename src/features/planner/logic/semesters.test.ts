import { describe, expect, test } from "vitest";
import { nextSemesterDefaults, pickSemester, semesterError } from "./semesters";

const up = { id: "a", name: "115 上", start_date: "2026-08-31", end_date: "2027-01-20" };
const down = { id: "b", name: "115 下", start_date: "2027-02-11", end_date: "2027-06-30" };

describe("學期切換", () => {
  test("今天落在哪個學期就用哪個；寒假仍用上學期；下學期開始當天自動換", () => {
    expect(pickSemester([down, up], "2026-12-16")?.id).toBe("a");
    expect(pickSemester([down, up], "2027-02-01")?.id).toBe("a");
    expect(pickSemester([down, up], "2027-02-11")?.id).toBe("b");
    expect(pickSemester([down, up], "2027-08-01")?.id).toBe("b");
    expect(pickSemester([down, up], "2026-08-01")?.id).toBe("a");
    expect(pickSemester([up], "2027-03-01")?.id).toBe("a");
  });
  test("新增學期的預設名稱與日期", () => {
    expect(nextSemesterDefaults(up)).toEqual({ name: "115 下", start_date: "2027-02-11", end_date: "2027-06-30" });
    expect(nextSemesterDefaults(down)).toEqual({ name: "116 上", start_date: "2027-08-31", end_date: "2028-01-20" });
  });
  test("日期不能重疊、結束要晚於開始", () => {
    expect(semesterError(down, [up])).toBeNull();
    expect(semesterError({ ...down, start_date: "2027-01-15" }, [up])).toContain("115 上");
    expect(semesterError({ ...down, end_date: "2027-02-01" }, [up])).toContain("晚於");
    expect(semesterError({ ...down, name: " " }, [up])).toContain("名稱");
  });
});
