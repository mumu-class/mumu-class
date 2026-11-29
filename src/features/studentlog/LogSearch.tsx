import { useSearchParams } from "react-router-dom";
import { Link } from "react-router-dom";
import { studentText, useLogData } from "./LogData";
import { applyFilter, filterFromParams, filterToParams, isFiltered, sortLogs } from "./logic/filter";
import { Panel, RecordList } from "./parts";
import { FilterBar } from "./parts";

/** 全學期事件搜尋（PRD F06）：關鍵字 × 學生 × 日期 × 分類 × 通知狀態 */
export function LogSearch() {
  const { active, pickable, info } = useLogData();
  const [params, setParams] = useSearchParams();
  const studentId = params.get("s") ?? "";
  const filter = filterFromParams(params);
  const rows = sortLogs(applyFilter(active.filter((r) => !studentId || r.student_id === studentId), filter), "desc", (r) => info(r).no);
  const searching = isFiltered(filter) || !!studentId;
  return (
    <Panel title="全學期事件搜尋" right={<Link className="btn px-2.5 py-1 text-sm" to={`/logs/export?${params.toString()}`}>⇩ 匯出這些條件</Link>}>
      <label className="label" htmlFor="search-student">學生</label>
      <select id="search-student" className="input mb-2" value={studentId}
        onChange={(e) => setParams(filterToParams(filter, { s: e.target.value || undefined }), { replace: true })}>
        <option value="">全班</option>
        {pickable.map((s) => <option key={s.id} value={s.id}>{studentText(s)}</option>)}
      </select>
      <FilterBar value={filter} onChange={(f) => setParams(filterToParams(f, { s: studentId || undefined }), { replace: true })} />
      <p className="mb-2 text-sm text-muted" aria-live="polite">
        {searching ? `共 ${rows.length} 筆符合條件` : `本學期共 ${rows.length} 筆有效紀錄（回收桶不列入）`}
      </p>
      <RecordList rows={rows} empty={searching ? "沒有符合條件的紀錄，試試清除篩選或換個關鍵字" : "本學期還沒有紀錄"} />
    </Panel>
  );
}
