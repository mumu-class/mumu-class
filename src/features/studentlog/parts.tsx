import { useState, type ReactNode } from "react";
import { useClassData } from "../../lib/classData";
import type { LogCategory, StudentLog } from "../../lib/types";
import { Dialog } from "../../shared/Dialog";
import { useToast } from "../../shared/Toast";
import { Empty } from "../../shared/ui";
import { fmtDateTime } from "../checkin/logic/time";
import { RuleError, useDeleteLog, useSetNotified, useUpdateLog } from "./api";
import { studentText, useLogData } from "./LogData";
import { CATEGORIES, categoryOf, CONTENT_MAX } from "./logic/categories";
import { isFiltered, type LogFilter } from "./logic/filter";
import { countCategories } from "./logic/stats";
import { monthRange, weekNo, weekText } from "./logic/weeks";

export function CategoryTag({ c }: { c: LogCategory }) {
  const x = categoryOf(c);
  return <span className="rounded px-1.5 py-0.5 text-xs font-bold whitespace-nowrap" style={{ background: x.tint, color: x.color }}>{x.label}</span>;
}

export function Metrics({ items }: { items: [number, string][] }) {
  return (
    <div className="mb-4 grid grid-cols-3 gap-2">
      {items.map(([v, l]) => (
        <div key={l} className="stat p-3"><div className="stat-label text-xs sm:text-sm">{l}</div><div className="stat-num text-sage">{v}</div></div>
      ))}
    </div>
  );
}

/** 五分類橫條圖；長度只是相對比例，每條旁邊都寫出數字 */
export function CategoryBars({ rows }: { rows: StudentLog[] }) {
  const c = countCategories(rows);
  const max = Math.max(1, ...CATEGORIES.map((x) => c[x.key]));
  return (
    <div className="space-y-2">
      {CATEGORIES.map((x) => (
        <div key={x.key} className="flex items-center gap-3 text-sm">
          <span className="w-9 shrink-0 font-bold">{x.label}</span>
          <div className="h-3 flex-1 overflow-hidden rounded bg-paper" aria-hidden>
            <div className="h-full rounded" style={{ width: `${(100 * c[x.key]) / max}%`, background: x.color }} />
          </div>
          <b className="w-8 text-right tabular-nums">{c[x.key]}</b>
        </div>
      ))}
    </div>
  );
}

export function Panel({ title, right, children, id }: { title?: ReactNode; right?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="card mb-4 min-w-0 p-4">
      {(title || right) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-base font-black">{title}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function ConfirmDialog({ title, children, confirmLabel = "確定", danger, onConfirm, onCancel, busy }: {
  title: string; children: ReactNode; confirmLabel?: string; danger?: boolean; busy?: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  return (
    <Dialog title={title} onClose={onCancel}>
      <div className="space-y-2 text-sm">{children}</div>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className="btn" onClick={onCancel}>取消</button>
        <button type="button" className={danger ? "btn-danger" : "btn-primary"} disabled={busy} onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </Dialog>
  );
}

/** 明細篩選列：關鍵字、分類、通知狀態；dates 時加上本週／本月／本學期與自訂起訖 */
export function FilterBar({ value, onChange, dates = true }: { value: LogFilter; onChange: (f: LogFilter) => void; dates?: boolean }) {
  const { weeks, today, currentWeek } = useLogData();
  const set = (patch: Partial<LogFilter>) => onChange({ ...value, ...patch });
  const w = weeks.find((x) => x.no === currentWeek);
  const m = monthRange(today);
  const quick: [string, string, string][] = [
    ...(w ? [["本週", w.start, w.end] as [string, string, string]] : []),
    ["本月", m.from, m.to],
    ["本學期", "", ""],
  ];
  return (
    <div className="mb-3 space-y-2">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[2fr_1fr_1fr]">
        <input type="search" className="input" aria-label="事件關鍵字" placeholder="事件關鍵字" value={value.q} onChange={(e) => set({ q: e.target.value })} />
        <select className="input" aria-label="分類" value={value.category} onChange={(e) => set({ category: e.target.value as LogFilter["category"] })}>
          <option value="all">全部分類</option>
          {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
        </select>
        <select className="input" aria-label="通知狀態" value={value.notified} onChange={(e) => set({ notified: e.target.value as LogFilter["notified"] })}>
          <option value="all">所有通知狀態</option>
          <option value="yes">已通知</option>
          <option value="no">未標記通知</option>
        </select>
      </div>
      {dates && (
        <div className="flex flex-wrap items-end gap-2">
          {quick.map(([l, from, to]) => (
            <button key={l} type="button" className={value.from === from && value.to === to ? "chip-on" : "chip"} onClick={() => set({ from, to })}>{l}</button>
          ))}
          <label className="text-sm text-muted">起日 <input type="date" className="input w-auto py-1" value={value.from} max={value.to || undefined} onChange={(e) => set({ from: e.target.value })} /></label>
          <label className="text-sm text-muted">迄日 <input type="date" className="input w-auto py-1" value={value.to} min={value.from || undefined} onChange={(e) => set({ to: e.target.value })} /></label>
        </div>
      )}
      {isFiltered(value) && (
        <button type="button" className="text-sm font-bold text-sage underline" onClick={() => onChange({ q: "", category: "all", notified: "all", from: "", to: "" })}>清除篩選</button>
      )}
    </div>
  );
}

/** 一筆紀錄：快速勾選通知、編輯、刪除（只動這位學生的這一筆） */
export function RecordCard({ r, showStudent = true }: { r: StudentLog; showStudent?: boolean }) {
  const { cls } = useClassData();
  const { sem, weeks, label } = useLogData();
  const toast = useToast();
  const notify = useSetNotified(cls.id, sem.id);
  const del = useDeleteLog();
  const [editing, setEditing] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  return (
    <div className="border-b border-line py-3 last:border-b-0">
      <div className="flex flex-wrap items-center gap-2">
        {showStudent && <b>{label(r)}</b>}
        <CategoryTag c={r.category} />
        <span className="text-xs text-muted">{r.event_date}・{weekText(weekNo(weeks, r.event_date))}</span>
      </div>
      <p className="my-1.5 whitespace-pre-wrap break-words">{r.content}</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="h-5 w-5 accent-sage" checked={r.parent_notified}
            onChange={(e) => { const v = e.target.checked; notify.mutate({ ids: [r.id], notified: v }, {
              onSuccess: () => toast(v ? "已標記通知家長" : "已取消通知標記"),
              onError: (err) => toast(err instanceof RuleError ? err.message : "通知標記沒有更新成功，已還原，請再試一次"),
            }); }} />
          已通知家長
          {r.notified_at && <span className="text-xs text-muted" title="標記時間（系統操作時間）">✓ {fmtDateTime(r.notified_at)}</span>}
        </label>
        <div className="flex gap-2">
          <button type="button" className="btn px-2.5 py-1 text-sm" onClick={() => setEditing(true)}>編輯</button>
          <button type="button" className="btn-danger px-2.5 py-1 text-sm" onClick={() => setConfirmDel(true)}>刪除</button>
        </div>
      </div>
      {editing && <EditDialog r={r} onClose={() => setEditing(false)} />}
      {confirmDel && (
        <ConfirmDialog title="移到回收桶？" confirmLabel="移到回收桶" danger busy={del.isPending} onCancel={() => setConfirmDel(false)}
          onConfirm={() => del.mutate(r.id, {
            onSuccess: () => { setConfirmDel(false); toast("已移到回收桶，可在回收桶還原"); },
            onError: (e) => toast(e instanceof RuleError ? e.message : "刪除失敗，請再試一次"),
          })}>
          <p>{label(r)}・{r.event_date}</p>
          <p className="text-muted">「{r.content.length > 60 ? r.content.slice(0, 60) + "…" : r.content}」</p>
          <p>回收桶的紀錄不列入統計與匯出，可隨時還原。</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

export function RecordList({ rows, showStudent = true, empty = "沒有符合條件的紀錄" }: { rows: StudentLog[]; showStudent?: boolean; empty?: string }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  return <div>{rows.map((r) => <RecordCard key={r.id} r={r} showStudent={showStudent} />)}</div>;
}

/** 編輯單筆：日期、學生、分類、文字、通知。版本已變（另一台裝置改過）時伺服器拒絕，請老師重新載入 */
function EditDialog({ r, onClose }: { r: StudentLog; onClose: () => void }) {
  const { today, pickable, info } = useLogData();
  const toast = useToast();
  const update = useUpdateLog();
  const [studentId, setStudentId] = useState(r.student_id);
  const [date, setDate] = useState(r.event_date);
  const [category, setCategory] = useState(r.category);
  const [content, setContent] = useState(r.content);
  const [notified, setNotified] = useState(r.parent_notified);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const options = pickable.some((s) => s.id === r.student_id) ? pickable : [info(r), ...pickable];
  const tooLong = content.length > CONTENT_MAX;
  const valid = !!date && date <= today && content.trim() !== "" && !tooLong;
  const save = () => update.mutate(
    { id: r.id, version: r.version, studentId, date, category, content, notified },
    {
      onSuccess: () => { toast("已更新，統計同步更新"); onClose(); },
      onError: (e) => {
        if (e instanceof RuleError) { setError(e.message); setConflict(e.code === "slog_conflict" || e.code === "slog_deleted"); }
        else setError("儲存失敗，內容仍保留在這裡，請檢查網路後再按一次儲存");
      },
    },
  );
  return (
    <Dialog title="編輯紀錄" onClose={onClose} wide>
      <p className="mb-3 text-sm text-muted">只修改這位學生的這一筆，同批其他學生不受影響。</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="edit-student">學生</label>
          <select id="edit-student" className="input" value={studentId} onChange={(e) => setStudentId(e.target.value)}>
            {options.map((s) => <option key={s.id} value={s.id} disabled={s.left && s.id !== r.student_id}>{studentText(s)}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="edit-date">日期</label>
          <input id="edit-date" type="date" className="input" max={today} value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
      </div>
      <div className="mt-3">
        <div className="label">分類</div>
        <CategoryPicker value={category} onChange={setCategory} />
      </div>
      <div className="mt-3">
        <label className="label" htmlFor="edit-content">事件說明</label>
        <textarea id="edit-content" className="input min-h-28" value={content} onChange={(e) => setContent(e.target.value)} />
        <CharCount n={content.length} />
      </div>
      <label className="mt-2 flex items-center gap-2"><input type="checkbox" className="h-5 w-5 accent-sage" checked={notified} onChange={(e) => setNotified(e.target.checked)} />已通知家長</label>
      {error && <p role="alert" className="mt-3 rounded-lg bg-rose p-2 text-sm text-rose-ink">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className="btn" onClick={onClose}>{conflict ? "關閉並重新載入" : "取消"}</button>
        {!conflict && <button type="button" className="btn-primary" disabled={!valid || update.isPending} onClick={save}>{update.isPending ? "儲存中…" : "儲存修改"}</button>}
      </div>
    </Dialog>
  );
}

export function CategoryPicker({ value, onChange }: { value: LogCategory; onChange: (c: LogCategory) => void }) {
  return (
    <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="事件分類">
      {CATEGORIES.map((c) => {
        const on = value === c.key;
        return (
          <button key={c.key} type="button" role="radio" aria-checked={on} onClick={() => onChange(c.key)}
            className="rounded-lg border px-1 py-2 font-bold"
            style={on ? { background: c.color, borderColor: c.color, color: "white" } : { borderColor: "var(--color-line)", background: "var(--color-sheet)" }}>
            {on ? "✓ " : ""}{c.label}
          </button>
        );
      })}
    </div>
  );
}

export function CharCount({ n, max = CONTENT_MAX }: { n: number; max?: number }) {
  return <div className={`mt-1 text-right text-xs ${n > max ? "font-bold text-rose-ink" : "text-muted"}`}>{n > max ? `超過上限 ${n - max} 字，請刪減後再儲存` : `${n} / ${max}`}</div>;
}
