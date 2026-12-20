import { describe, expect, it } from "vitest";
import { isWeekend, schoolDayStatus } from "../SchoolDayGate";

describe("假日免打卡（早上、中午共用）", () => {
  it("週末判斷不受時區影響", () => {
    expect(isWeekend("2026-12-19")).toBe(true);
    expect(isWeekend("2026-12-20")).toBe(true);
    expect(isWeekend("2026-12-21")).toBe(false);
  });
  it("規劃表優先；沒有資料時平日照常、週末放假", () => {
    expect(schoolDayStatus(true, "2026-12-19")).toBe("school"); // 補課的星期六
    expect(schoolDayStatus(false, "2026-12-21")).toBe("holiday"); // 平日放假
    expect(schoolDayStatus(null, "2026-12-20")).toBe("holiday");
    expect(schoolDayStatus(null, "2027-02-15")).toBe("school"); // 學期還沒設定的平日：不擋
  });
});
