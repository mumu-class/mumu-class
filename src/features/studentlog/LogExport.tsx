import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useClassData } from "../../lib/classData";
import { useToast } from "../../shared/Toast";
import { fetchLogs, logExport, slogKeys } from "./api";
import { studentText, useLogData } from "./LogData";
import { categoryLabel } from "./logic/categories";
import { buildExportSheets, exportFilename, type ExportStudent } from "./logic/exportRows";
import { applyFilter, filterFromParams, filterToParams, isFiltered, type LogFilter } from "./logic/filter";
import { activeLogs } from "./logic/stats";
import type { StudentLog } from "../../lib/types";
import { FilterBar, Panel } from "./parts";
import { downloadLogXlsx } from "./xlsx";

const SHEETS: [string, string][] = [
  ["事件明細", "每位學生的每一筆事件"],
  ["個人累計", "範圍內每位學生的五分類、合計、已通知筆數（含零）"],
  ["每週統計", "範圍交集到的每個教學週次 × 每位學生（含零）"],
  ["家長通知", "事件明細中「已通知家長＝是」的紀錄（不是聯繫待辦）"],
];

/** Excel 匯出中心（PRD F07）：從個人、日誌、週報、搜尋帶入條件，可再調整；顯示筆數後下載 .xlsx */
export function LogExport() {
  const { cls } = useClassData();
  const { active, pickable, sem, weeks, today, info } = useLogData();
  const qc = useQueryClient();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const studentId = params.get("s") ?? "";
  const filter = filterFromParams(params);
  const setAll = (f: LogFilter, s = studentId) => setParams(filterToParams(f, { s: s || undefined }), { replace: true });
  const [busy, setBusy] = useState(false);

  const select = (rows: StudentLog[]) => applyFilter(rows.filter((r) => !studentId || r.student_id === studentId), filter);
  const count = select(active).length;
  const stu = pickable.find((s) => s.id === studentId);

  async function download() {
    setBusy(true);
    try {
      // 重讀一次：四個工作表都來自同一份最新快照；回收桶不匯出
      const fresh = await fetchLogs(cls.id, sem.id);
      qc.setQueryData(slogKeys.logs(cls.id, sem.id), fresh);
      const rows = select(activeLogs(fresh));
      const withRows = new Set(rows.map((r) => r.student_id));
      const students: ExportStudent[] = (studentId ? pickable.filter((s) => s.id === studentId) : pickable.filter((s) => !s.left || withRows.has(s.id)))
        .map((s) => ({ id: s.id, no: s.no, name: s.name })).sort((a, b) => a.no - b.no);
      const sheets = buildExportSheets(
        { schoolYear: cls.school_year, semesterName: sem.name, className: cls.name, weeks, student: info },
        rows, students, { from: filter.from || sem.start_date, to: filter.to || sem.end_date },
      );
      await downloadLogXlsx(exportFilename(cls.name, today), sheets);
      toast(`已匯出 ${rows.length} 筆`);
      const scope: Record<string, string> = Object.fromEntries(filterToParams(filter, { s: studentId || undefined }));
      logExport(cls.id, scope, rows.length).catch(() => {});
    } catch {
      toast("匯出失敗，請檢查網路後再試一次");
    } finally {
      setBusy(false);
    }
  }

  const conditions = [
    stu ? studentText(stu) : "全班",
    filter.from || filter.to ? `${filter.from || sem.start_date} ～ ${filter.to || sem.end_date}` : `本學期（${sem.start_date} ～ ${sem.end_date}）`,
    filter.category === "all" ? "全部分類" : categoryLabel(filter.category),
    filter.notified === "all" ? "所有通知狀態" : filter.notified === "yes" ? "已通知" : "未標記通知",
    ...(filter.q.trim() ? [`關鍵字「${filter.q.trim()}」`] : []),
  ];

  return (
    <Panel title="Excel 匯出中心">
      <label className="label" htmlFor="export-student">學生範圍</label>
      <select id="export-student" className="input mb-2" value={studentId} onChange={(e) => setAll(filter, e.target.value)}>
        <option value="">全班</option>
        {pickable.map((s) => <option key={s.id} value={s.id}>{studentText(s)}</option>)}
      </select>
      <div className="mb-2">
        <button type="button" className={filter.from === today && filter.to === today ? "chip-on" : "chip"} onClick={() => setAll({ ...filter, from: today, to: today })}>今日</button>
      </div>
      <FilterBar value={filter} onChange={(f) => setAll(f)} />
      <div className="my-3 rounded-lg bg-sage-soft p-3 text-sm">
        <div className="font-bold">匯出條件：{conditions.join("｜")}</div>
        <div className="mt-1">共 <b className="text-lg">{count}</b> 筆有效紀錄{isFiltered(filter) || studentId ? "符合條件" : ""}（回收桶不匯出）</div>
      </div>
      <h3 className="mb-1 font-black">活頁簿內容（四個工作表）</h3>
      <ol className="mb-4 space-y-1 text-sm">
        {SHEETS.map(([n, t], i) => <li key={n}><b>0{i + 1}　{n}</b>　<span className="text-muted">{t}</span></li>)}
      </ol>
      <button type="button" className="btn-primary w-full py-3" disabled={busy} onClick={download}>
        {busy ? "準備中…" : `下載 Excel（${exportFilename(cls.name, today)}）`}
      </button>
      <p className="mt-2 text-xs text-muted">沒有資料也會產出欄名與零統計。Excel 不是完整的系統備份；完整備份在「設定 → 備份與帳號」。</p>
    </Panel>
  );
}
