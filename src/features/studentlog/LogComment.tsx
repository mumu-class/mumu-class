import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useToast } from "../../shared/Toast";
import { useLogData } from "./LogData";
import { buildCommentPrompt, commentFeatureOn, PERIOD_LABEL, periodRange, type CommentLength, type CommentPeriod } from "./logic/comment";
import { md } from "./logic/weeks";

/**
 * 家長評語素材（老師選 C 做法）：選學生與期間，系統把這段期間的觀察紀錄連同口氣說明整理成一段文字，
 * 老師複製後貼到 Claude，就能得到用老師口氣寫的週評／月評。下學期開學後才出現在選單。
 */
export function LogComment() {
  const { pickable, active, today, sem } = useLogData();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const studentId = params.get("s") && pickable.some((s) => s.id === params.get("s")) ? params.get("s")! : pickable[0]?.id ?? "";
  const [period, setPeriod] = useState<CommentPeriod>("this-week");
  const [length, setLength] = useState<CommentLength>("short");
  const [useName, setUseName] = useState(false);
  const [parent, setParent] = useState("媽媽");
  const stu = pickable.find((s) => s.id === studentId);
  const range = periodRange(period, today);
  const rows = useMemo(() => active.filter((r) => r.student_id === studentId), [active, studentId]);
  const text = stu ? buildCommentPrompt({ name: useName ? stu.name : "孩子", period, range, logs: rows, length, parent }) : null;

  if (!commentFeatureOn(sem.start_date)) {
    return <section className="card p-4 text-muted">家長評語素材會在下學期開學後開放。</section>;
  }
  const copy = async () => {
    if (!text) return;
    try { await navigator.clipboard.writeText(text); toast("已複製，貼到 Claude 就能產生評語"); }
    catch { toast("無法自動複製，請長按下方文字選取後複製"); }
  };
  const chip = (on: boolean) => `${on ? "chip-on" : "chip"} px-3! py-1!`;

  return (
    <section className="card space-y-4 p-4">
      <div>
        <h2 className="text-lg font-black">家長評語素材</h2>
        <p className="text-sm text-muted">選好學生和期間，按「複製」後貼到 Claude，就會用你平常跟家長說話的口氣寫成短評。內容只根據這段期間的觀察紀錄。</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div><label className="label" htmlFor="cm-stu">學生</label>
          <select id="cm-stu" className="input" value={studentId} onChange={(e) => setParams({ s: e.target.value }, { replace: true })}>
            {pickable.map((s) => <option key={s.id} value={s.id}>{String(s.no).padStart(2, "0")} {s.name}{s.left ? "（已轉出）" : ""}</option>)}
          </select></div>
        <div><span className="label">期間</span>
          <div className="flex flex-wrap gap-1">{(Object.keys(PERIOD_LABEL) as CommentPeriod[]).map((p) => <button key={p} className={chip(p === period)} aria-pressed={p === period} onClick={() => setPeriod(p)}>{PERIOD_LABEL[p]}</button>)}</div></div>
        <div><span className="label">長度</span>
          <div className="flex gap-1"><button className={chip(length === "short")} aria-pressed={length === "short"} onClick={() => setLength("short")}>短（約 100 字）</button><button className={chip(length === "medium")} aria-pressed={length === "medium"} onClick={() => setLength("medium")}>中（約 180 字）</button></div></div>
        <div><label className="label" htmlFor="cm-parent">寫給</label>
          <select id="cm-parent" className="input" value={parent} onChange={(e) => setParent(e.target.value)}>
            {["媽媽", "爸爸", "家長"].map((x) => <option key={x}>{x}</option>)}
          </select></div>
        <label className="flex items-center gap-2 pb-2 text-sm font-bold"><input type="checkbox" checked={useName} onChange={(e) => setUseName(e.target.checked)} />文字裡寫出學生姓名（預設只寫「孩子」）</label>
      </div>
      <p className="text-sm text-muted">{stu ? `${stu.name}` : ""}・{md(range.from)}～{md(range.to)}・{rows.filter((r) => r.event_date >= range.from && r.event_date <= range.to).length} 筆紀錄</p>
      {text ? (<>
        <textarea readOnly className="input min-h-72 w-full font-mono text-sm" value={text} aria-label="評語素材" />
        <button className="btn-primary" onClick={() => void copy()}>複製，貼到 Claude</button>
      </>) : <p className="rounded-lg bg-paper p-4 text-center text-muted">這段期間沒有觀察紀錄，換個期間或先新增紀錄。</p>}
    </section>
  );
}
