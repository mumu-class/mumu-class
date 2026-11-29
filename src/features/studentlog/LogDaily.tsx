import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useClassData } from "../../lib/classData";
import { useToast } from "../../shared/Toast";
import { Empty } from "../../shared/ui";
import { RuleError, useSetNotified } from "./api";
import { useLogData } from "./LogData";
import { categoryLabel } from "./logic/categories";
import { applyFilter, EMPTY_FILTER, filterToParams, sortLogs, type LogFilter } from "./logic/filter";
import { groupBy, summarize } from "./logic/stats";
import { addDays, weekNo, weekText } from "./logic/weeks";
import { ConfirmDialog, FilterBar, Metrics, Panel, RecordList } from "./parts";

/** 全班日誌（PRD F03）：某一天全班的紀錄，依學生或依事件（同批）顯示 */
export function LogDaily() {
  const { cls } = useClassData();
  const { active, today, weeks, sem, info, label } = useLogData();
  const toast = useToast();
  const notify = useSetNotified(cls.id, sem.id);
  const [params, setParams] = useSearchParams();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.get("d") ?? "") ? params.get("d")! : today;
  const setDate = (d: string) => setParams(d && d !== today ? { d } : {}, { replace: true });
  const [mode, setMode] = useState<"student" | "event">("student");
  const [filter, setFilter] = useState<LogFilter>(EMPTY_FILTER);
  const [askBatch, setAskBatch] = useState<string | null>(null);

  const dayRows = active.filter((r) => r.event_date === date);
  const shown = applyFilter(dayRows, filter);
  const seat = (r: (typeof shown)[number]) => info(r).no;

  const groups: { key: string; title: string; rows: typeof shown }[] = mode === "student"
    ? [...groupBy([...shown].sort((a, b) => seat(a) - seat(b)), (r) => r.student_id)]
      .map(([id, rows]) => ({ key: id, title: label(rows[0]), rows: sortLogs(rows, "desc", seat) }))
    : [...groupBy(sortLogs(shown, "desc", seat), (r) => r.batch_id)]
      .map(([batch, rows]) => ({ key: batch, title: `${categoryLabel(rows[0].category)}・同批 ${rows.length} 位`, rows: [...rows].sort((a, b) => seat(a) - seat(b)) }));

  // 「本組全部已通知」作用在這一天、這一批的全部有效紀錄（含被篩選隱藏的），確認視窗先寫清楚人數
  const batchAll = askBatch ? dayRows.filter((r) => r.batch_id === askBatch) : [];
  const batchTodo = batchAll.filter((r) => !r.parent_notified);

  return (
    <>
      <Panel>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn" aria-label="前一天" onClick={() => setDate(addDays(date, -1))}>‹</button>
          <input type="date" className="input w-auto" aria-label="日期" max={today} value={date} onChange={(e) => setDate(e.target.value)} />
          <button type="button" className="btn" aria-label="後一天" disabled={date >= today} onClick={() => setDate(addDays(date, 1))}>›</button>
          <button type="button" className="btn" disabled={date === today} onClick={() => setDate(today)}>今天</button>
          <span className="text-sm text-muted">{weekText(weekNo(weeks, date))}</span>
          <Link className="btn ml-auto" to={`/logs/export?${filterToParams({ ...filter, from: date, to: date }).toString()}`}>⇩ 匯出當日</Link>
        </div>
      </Panel>
      <Metrics items={(() => { const s = summarize(dayRows); return [[s.records, "紀錄筆數"], [s.students, "涉及學生"], [s.notified, "已通知紀錄"]] as [number, string][]; })()} />
      <Panel>
        <div className="mb-3 flex gap-2" role="radiogroup" aria-label="顯示方式">
          <button type="button" role="radio" aria-checked={mode === "student"} className={mode === "student" ? "chip-on" : "chip"} onClick={() => setMode("student")}>依學生顯示</button>
          <button type="button" role="radio" aria-checked={mode === "event"} className={mode === "event" ? "chip-on" : "chip"} onClick={() => setMode("event")}>依事件顯示</button>
        </div>
        <FilterBar value={filter} onChange={setFilter} dates={false} />
        {shown.length !== dayRows.length && <p className="mb-2 text-sm text-muted">命中 {shown.length} 筆（當日共 {dayRows.length} 筆）</p>}
        {!dayRows.length ? <Empty>這一天沒有紀錄</Empty> : !shown.length ? <Empty>這一天沒有符合條件的紀錄</Empty> : groups.map((g) => (
          <div key={g.key} className="mb-3 rounded-lg border border-line px-3 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
              <b>{g.title}</b>
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted">{g.rows.length} 筆</span>
                {mode === "event" && <button type="button" className="btn px-2.5 py-1 text-sm" onClick={() => setAskBatch(g.key)}>本組全部已通知</button>}
              </div>
            </div>
            <RecordList rows={g.rows} showStudent={mode === "event"} />
          </div>
        ))}
      </Panel>
      {askBatch && (
        <ConfirmDialog title="本組全部標記為已通知？" busy={notify.isPending} onCancel={() => setAskBatch(null)}
          confirmLabel={batchTodo.length ? `標記 ${batchTodo.length} 筆` : "關閉"}
          onConfirm={() => {
            if (!batchTodo.length) return setAskBatch(null);
            notify.mutate({ ids: batchTodo.map((r) => r.id), notified: true }, {
              onSuccess: () => { setAskBatch(null); toast(`已標記 ${batchTodo.length} 筆為已通知`); },
              onError: (e) => { setAskBatch(null); toast(e instanceof RuleError ? e.message : "標記失敗，已還原，請再試一次"); },
            });
          }}>
          <p>{date} 這一批共 {batchAll.length} 位學生（含被篩選隱藏的）：</p>
          <p className="text-muted">{batchAll.map((r) => `${label(r)}${r.parent_notified ? "（已通知）" : ""}`).join("、")}</p>
          <p>{batchTodo.length ? `將把尚未標記的 ${batchTodo.length} 筆標記為已通知。` : "這一批都已經標記過了。"}</p>
        </ConfirmDialog>
      )}
    </>
  );
}
