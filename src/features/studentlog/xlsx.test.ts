import writeExcelFile from "write-excel-file/node";
import { describe, expect, it } from "vitest";
import { buildExportSheets } from "./logic/exportRows";
import { log } from "./logic/fixtures.test-util";
import { semesterWeeks } from "./logic/weeks";
import { toExcelData } from "./xlsx";

describe("toExcelData → .xlsx", () => {
  it("日期是日期格、座號與內容是文字格，產得出可開啟的活頁簿", async () => {
    const sheets = buildExportSheets(
      { schoolYear: 115, semesterName: "115 上", className: "311", weeks: semesterWeeks("2026-08-31", "2027-01-20"), student: () => ({ no: 2, name: "陳小宇" }) },
      [log({ student_id: "s2", event_date: "2026-11-25", category: "study", content: "=1+1" })],
      [{ id: "s2", no: 2, name: "陳小宇" }], { from: "2026-11-23", to: "2026-11-29" },
    );
    const data = toExcelData(sheets);
    const row = data[0].data[1] as { value: unknown; type?: unknown; format?: string }[];
    expect(row[4]).toEqual({ value: new Date("2026-11-25T00:00:00.000Z"), type: Date, format: "yyyy-mm-dd" });
    expect(row[5]).toEqual({ value: "02", type: String, format: "@" });
    expect(row[8]).toEqual({ value: "=1+1", type: String, format: "@" });
    const buf = await writeExcelFile(data as never).toBuffer();
    expect(buf.subarray(0, 2).toString()).toBe("PK");
    const out = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.SLOG_XLSX_OUT;
    if (out) await writeExcelFile(data as never).toFile(out); // 手動檢查用：SLOG_XLSX_OUT=路徑 npx vitest run
  });
});
