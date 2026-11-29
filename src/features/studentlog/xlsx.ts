import { columnWidths } from "../checkin/exportXlsx";
import type { XSheet } from "./logic/exportRows";

/** 轉成 write-excel-file 的資料：日期格用日期格式（UTC 午夜，不會因時區跑掉一天），{ text } 格強制為文字格（@） */
export function toExcelData(sheets: XSheet[]) {
  return sheets.map((s) => {
    const plain = s.rows.map((r) => r.map((c) => c === null ? null : typeof c === "object" ? ("date" in c ? c.date : c.text) : c));
    return {
      sheet: s.sheet,
      data: [
        s.header.map((h) => ({ value: h, fontWeight: "bold" as const })),
        ...s.rows.map((r) => r.map((c) => {
          if (c === null) return null;
          if (typeof c === "object" && "date" in c) {
            const [y, m, d] = c.date.split("-").map(Number);
            return { value: new Date(Date.UTC(y, m - 1, d)), type: Date, format: "yyyy-mm-dd" };
          }
          if (typeof c === "object") return { value: c.text, type: String, format: "@" };
          return { value: c };
        })),
      ],
      columns: columnWidths(s.header, plain).map((w) => ({ width: w })),
      stickyRowsCount: 1,
    };
  });
}

/** 產生 .xlsx 並下載。write-excel-file 按下時才載入，不算在首次載入的大小裡 */
export async function downloadLogXlsx(filename: string, sheets: XSheet[]): Promise<void> {
  const { default: writeExcelFile } = await import("write-excel-file/browser");
  // write-excel-file 的型別對 cell 物件很嚴格，這裡的格式已依它的文件組好
  await writeExcelFile(toExcelData(sheets) as never).toFile(filename);
}
