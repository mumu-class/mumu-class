import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { Empty } from "../../shared/ui";
import { studentText, useLogData } from "./LogData";
import { CATEGORIES } from "./logic/categories";
import { applyFilter, filterFromParams, filterToParams, isFiltered, sortLogs, type LogFilter } from "./logic/filter";
import { countCategories, groupBy } from "./logic/stats";
import { weekNo, weekText } from "./logic/weeks";
import { CategoryBars, FilterBar, Metrics, Panel, RecordList } from "./parts";
import type { LogCategory } from "../../lib/types";

/** 個人紀錄（PRD F02）：學期累計、每週總表、事件明細。學生與篩選條件都放在網址，鑽取、返回、匯出都帶得進去 */
export function LogPerson() {
  const { active, pickable, weeks, currentWeek, info } = useLogData();
  const [params, setParams] = useSearchParams();
  const studentId = params.get("s") && pickable.some((s) => s.id === params.get("s")) ? params.get("s")! : pickable[0]?.id ?? "";
  const filter = filterFromParams(params);
  const dir = params.get("sort") === "asc" ? "asc" : "desc";
  const setFilter = (f: LogFilter, extra: Record<string, string | undefined> = {}) =>
    setParams(filterToParams(f, { s: studentId, sort: dir === "asc" ? "asc" : undefined, ...extra }), { replace: true });

  const rows = useMemo(() => active.filter((r) => r.student_id === studentId), [active, studentId]);
  const byWeek = useMemo(() => groupBy(rows, (r) => weekNo(weeks, r.event_date)), [rows, weeks]);
  const shown = sortLogs(applyFilter(rows, filter), dir, (r) => info(r).no);
  const stu = pickable.find((s) => s.id === studentId);

  // 從週報或熱度表鑽取過來時（網址帶 #details），捲到明細
  const { hash } = useLocation();
  useEffect(() => { if (hash === "#details") document.getElementById("details")?.scrollIntoView({ behavior: "smooth" }); }, [hash, params]);

  const [showAllWeeks, setShowAllWeeks] = useState(false);
  if (!stu) return <Empty>名單上還沒有學生</Empty>;

  const weekRows = weeks.filter((w) => showAllWeeks || w.no <= Math.max(currentWeek, 1) || byWeek.has(w.no));
  const drill = (no: number, c: LogCategory | "all") => {
    const w = weeks.find((x) => x.no === no);
    setFilter({ q: "", category: c, notified: "all", from: w?.start ?? "", to: w?.end ?? "" }, { wk: no ? undefined : "0" });
    document.getElementById("details")?.scrollIntoView({ behavior: "smooth" });
  };
  // 「未歸屬週次」沒有日期區間，用 wk=0 表示只看學期外的日期
  const onlyOutside = params.get("wk") === "0";
  const detailRows = onlyOutside ? shown.filter((r) => !weekNo(weeks, r.event_date)) : shown;
  const exportHref = `/logs/export?${filterToParams(filter, { s: studentId }).toString()}`;

  return (
    <>
      <Panel>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="min-w-60 flex-1">
            <label className="label" htmlFor="person-student">學生（座號姓名）</label>
            <select id="person-student" className="input" value={studentId}
              onChange={(e) => setParams(filterToParams({ q: "", category: "all", notified: "all", from: "", to: "" }, { s: e.target.value }), { replace: true })}>
              {pickable.map((s) => <option key={s.id} value={s.id}>{studentText(s)}</option>)}
            </select>
          </div>
          <Link className="btn" to={exportHref}>⇩ 匯出個人</Link>
        </div>
      </Panel>
      <Metrics items={[[rows.length, "學期累計"], [byWeek.get(currentWeek)?.length ?? 0, "本週紀錄"], [rows.filter((r) => r.parent_notified).length, "已通知紀錄"]]} />
      <Panel title="各分類累計"><CategoryBars rows={rows} /></Panel>

      <Panel title={<>每週統計 <span className="text-sm font-normal text-muted">點數字看明細</span></>}
        right={<label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showAllWeeks} onChange={(e) => setShowAllWeeks(e.target.checked)} />顯示尚未開始的週次</label>}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm whitespace-nowrap">
            <thead><tr className="bg-paper text-muted">
              <th className="px-2 py-2 text-left">週次</th>
              {CATEGORIES.map((c) => <th key={c.key} className="px-2 py-2">{c.label}</th>)}
              <th className="px-2 py-2">合計</th>
            </tr></thead>
            <tbody>
              {[...weekRows.map((w) => ({ no: w.no, label: `${weekText(w.no)}${w.no === currentWeek ? "（本週）" : ""}` })),
                ...(byWeek.has(0) ? [{ no: 0, label: weekText(0) }] : [])].map(({ no, label }) => {
                const c = countCategories(byWeek.get(no) ?? []);
                return (
                  <tr key={no} className="border-b border-line">
                    <td className="px-2 py-1.5">{label}</td>
                    {CATEGORIES.map((x) => <td key={x.key} className="text-center"><NumButton n={c[x.key]} onClick={() => drill(no, x.key)} /></td>)}
                    <td className="text-center font-bold"><NumButton n={c.total} onClick={() => drill(no, "all")} /></td>
                  </tr>
                );
              })}
              <tr className="bg-paper font-black">
                <td className="px-2 py-2">學期累計</td>
                {CATEGORIES.map((x) => <td key={x.key} className="text-center">{countCategories(rows)[x.key]}</td>)}
                <td className="text-center">{rows.length}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel id="details" title="事件明細" right={
        <button type="button" className="btn px-2.5 py-1 text-sm"
          onClick={() => setParams(filterToParams(filter, { s: studentId, sort: dir === "desc" ? "asc" : undefined, wk: onlyOutside ? "0" : undefined }), { replace: true })}>
          {dir === "desc" ? "新 → 舊" : "舊 → 新"} ⇅
        </button>
      }>
        <FilterBar value={filter} onChange={(f) => setFilter(f)} />
        {onlyOutside && <p className="mb-2 text-sm text-muted">只顯示未歸屬週次的紀錄 <button className="text-sage underline" onClick={() => setFilter(filter)}>顯示全部</button></p>}
        {(isFiltered(filter) || onlyOutside) && <p className="mb-2 text-sm text-muted">命中 {detailRows.length} 筆（學期共 {rows.length} 筆）</p>}
        <RecordList rows={detailRows} showStudent={false} />
      </Panel>
    </>
  );
}

export function NumButton({ n, onClick }: { n: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`min-w-8 rounded px-1.5 py-1 tabular-nums underline-offset-4 hover:bg-sage-soft ${n ? "font-bold text-sage underline" : "text-muted"}`}>
      {n}
    </button>
  );
}
