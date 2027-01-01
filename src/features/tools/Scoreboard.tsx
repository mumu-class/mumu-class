import { useEffect, useMemo, useState } from "react";
import { MiniMedal } from "./MiniIcons";
import { useClassData } from "../../lib/classData";
import { GROUP_LABEL, SCORE_REASONS, SCORE_STEPS, boostedDelta, groupByReason, groupTotals, lastManual, pad2, scoreTotals, topStudents, type ScoreLog } from "./logic/tools";
import { useScoreMutations, useScores, useScoreSettings } from "./scoreApi";
import { useToast } from "../../shared/Toast";
import { buzz, chime, tick, unlock } from "./sound";
import { Segmented, ToolFrame } from "./ToolFrame";
import { ScoreIcon } from "./ToolIcons";
import { useToolsClass } from "./useToolsClass";

/**
 * MUMU 撲滿（原「課堂計分器」，2026-12-20 老師需求）：上課時記下每位學生被加（扣）了多少 MUMU 幣，下課一次發給學生。
 * 笑臉加碼：一個笑臉 5 元（按 +1 時變 5×笑臉數，其他是原本＋5×笑臉數）；扣分不加碼。
 * 笑臉、加或扣、每次幾分都存在資料庫，所有裝置同步。
 * 目前不連動 MUMU 銀行。紀錄存在資料庫（換裝置也看得到），發完後手動按「重置」；重置與復原只做標記，不刪除紀錄。
 */
export function Scoreboard() {
  const { cls } = useClassData();
  const data = useToolsClass();
  const toast = useToast();
  const scores = useScores(cls.id);
  const m = useScoreMutations(cls.id);
  const log = useMemo(() => scores.data ?? [], [scores.data]);
  const sync = useScoreSettings(cls.id);
  const { step, sign, smiles, reason } = sync.settings;
  const setReason = (v: string | null) => sync.set({ reason: v });
  const setStep = (v: number) => sync.set({ step: v });
  const setSign = (v: "plus" | "minus") => sync.set({ sign: v });
  const setSmiles = (v: number) => sync.set({ smiles: v });
  const [view, setView] = useState<"seat" | "number">("seat");
  const [panel, setPanel] = useState<"none" | "summary" | "reset">("none");
  const [flash, setFlash] = useState<{ id: string; delta: number; n: number } | null>(null);
  const actual = boostedDelta(step, smiles, sign);
  const totals = useMemo(() => scoreTotals(log), [log]);
  const layout = data.layout;
  const useSeat = view === "seat" && !!layout && data.seatOf.size > 0;

  const add = (studentId: string) => {
    unlock();
    const delta = actual;
    m.add.mutate({ studentId, delta, reason }, { onError: () => toast("沒有存到，請再按一次") });
    setFlash({ id: studentId, delta, n: Date.now() });
    if (delta > 0) (step >= 50 ? chime : () => tick(true))(); else buzz();
  };
  const undo = () => m.undo.mutate(undefined, { onError: () => toast("沒有復原，請再按一次") });
  const last = lastManual(log);
  const lastStudent = last ? data.pool.find((s) => s.id === last.studentId) : undefined;
  const sum = [...totals.values()].reduce((a, b) => a + b, 0);

  const tile = (id: string) => {
    const s = data.pool.find((p) => p.id === id);
    if (!s) return null;
    const t = totals.get(id) ?? 0;
    const f = flash && flash.id === id ? flash : null;
    return (
      <button key={id} type="button" onClick={() => add(id)}
        className={`relative flex min-h-20 touch-manipulation select-none flex-col items-center justify-center rounded-xl border-2 p-1 text-center transition active:scale-95 ${t > 0 ? "border-[#a9c0a4] bg-sage-soft" : t < 0 ? "border-late-line bg-late-soft" : "border-line bg-sheet"}`}>
        <span className="text-2xl font-black tabular-nums leading-none">{pad2(s.student_no)}</span>
        <span className="max-w-full truncate text-sm font-bold">{s.name_zh}</span>
        <span className={`text-xl font-black tabular-nums ${t > 0 ? "text-sage" : t < 0 ? "text-late-ink" : "text-muted/50"}`}>{t > 0 ? `+${t}` : t}</span>
        {f && <span key={f.n} className={`tool-float pointer-events-none absolute -top-2 right-1 rounded-full px-2 text-lg font-black text-white ${f.delta > 0 ? "bg-sage" : "bg-late"}`}>{f.delta > 0 ? `+${f.delta}` : f.delta}</span>}
      </button>
    );
  };

  const rows = layout ? Array.from({ length: layout.rows }, (_, i) => i) : [];
  const cols = layout ? Array.from({ length: layout.cols }, (_, i) => i) : [];
  const at = new Map(data.seats.map((s) => [`${s.row},${s.col}`, s.student_id]));

  return (
    <ToolFrame title="MUMU 撲滿" icon={<ScoreIcon size={34} />}>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented label="加或扣" value={sign} onChange={setSign} options={[{ value: "plus", label: "＋ 加分" }, { value: "minus", label: "－ 扣分" }]} />
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="每次加扣多少">
          {SCORE_STEPS.map((n) => (
            <button key={n} type="button" role="radio" aria-checked={step === n} onClick={() => setStep(n)}
              className={`min-w-16 rounded-xl border-2 px-4 py-2 text-2xl font-black tabular-nums ${step === n ? (sign === "plus" ? "border-sage bg-sage text-white" : "border-late bg-late text-white") : "border-line bg-sheet"}`}>
              {sign === "plus" ? "+" : "−"}{n}
            </button>
          ))}
        </div>
        <Smiles n={smiles} onChange={setSmiles} />
        <Reasons value={reason} onChange={setReason} />
        <div className="ml-auto flex flex-wrap gap-2">
          <button type="button" className="btn px-4! py-2! text-lg" disabled={!last} onClick={undo}>復原上一步</button>
          <button type="button" className="btn-primary px-5! py-2! text-lg" onClick={() => setPanel(panel === "summary" ? "none" : "summary")}>小計</button>
          <button type="button" className="btn px-4! py-2! text-lg text-rose-ink" disabled={!log.length} onClick={() => setPanel("reset")}>重置</button>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-base font-bold text-muted">
        {layout && <Segmented label="排列" value={view} onChange={setView} options={[{ value: "seat", label: "依座位表" }, { value: "number", label: "依座號" }]} />}
        <span>點學生就{sign === "plus" ? "加" : "扣"} {Math.abs(actual)}{sign === "plus" && smiles > 0 ? `（${step === 1 ? `笑臉 ${smiles} 個 × 5` : `${step}＋笑臉 ${smiles} 個 × 5`}）` : ""}。這節課共 {sum > 0 ? `+${sum}` : sum}</span>
        {last && lastStudent && <span>上一步：{pad2(lastStudent.student_no)} {lastStudent.name_zh} {last.delta > 0 ? `+${last.delta}` : last.delta}{last.reason ? `（${last.reason}）` : ""}</span>}
      </div>

      {panel === "reset" && (
        <div className="card mt-3 flex flex-wrap items-center gap-3 border-2 border-rose p-4">
          <p className="flex-1 text-lg font-black">MUMU 幣都發給學生了嗎？重置後這節課的紀錄會全部歸零（不會影響 MUMU 銀行）。</p>
          <button type="button" className="btn px-5! py-2! text-lg" onClick={() => setPanel("none")}>還沒</button>
          <button type="button" className="btn-primary bg-rose-ink px-5! py-2! text-lg" disabled={m.reset.isPending} onClick={() => m.reset.mutate(undefined, { onSuccess: () => { setPanel("none"); setFlash(null); toast("已重置"); }, onError: () => toast("沒有重置成功，請再試一次") })}>確定重置</button>
        </div>
      )}
      {panel === "summary" && <Summary pool={data.pool} totals={totals} log={log} onClose={() => setPanel("none")} />}

      <div className="mt-3 flex-1">
        {useSeat ? (
          <div className="flex flex-col gap-2">
            <div className="rounded-lg bg-sage py-1 text-center text-lg font-black tracking-[.5em] text-white">黑板</div>
            <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(0, 1fr))` }}>
              {rows.flatMap((r) => cols.map((c) => { const id = at.get(`${r},${c}`); return id ? tile(id) : <div key={`${r},${c}`} className="min-h-20 rounded-xl border-2 border-dashed border-line" />; }))}
            </div>
            {data.pool.some((s) => !data.seatOf.has(s.id)) && (
              <div className="mt-2 grid grid-cols-5 gap-2 @xl:grid-cols-6 @4xl:grid-cols-8">{data.pool.filter((s) => !data.seatOf.has(s.id)).map((s) => tile(s.id))}</div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-5 gap-2 @xl:grid-cols-6 @4xl:grid-cols-8">{data.pool.map((s) => tile(s.id))}</div>
        )}
      </div>
      <p className="mt-2 text-center text-sm text-muted">{scores.error ? "讀不到紀錄，請確認網路" : "紀錄會自動儲存，換裝置也看得到；不會連動 MUMU 銀行。發完 MUMU 幣後按「重置」。"}</p>
    </ToolFrame>
  );
}

function Summary({ pool, totals, log, onClose }: { pool: ReturnType<typeof useToolsClass>["pool"]; totals: Map<string, number>; log: ScoreLog[]; onClose: () => void }) {
  const reasonGroups = groupByReason(pool, log);
  const top = topStudents(pool, totals, 5);
  const groups = groupTotals(pool, totals);
  const give = pool.filter((s) => (totals.get(s.id) ?? 0) !== 0);
  const medal = (r: number) => (r <= 3 ? <MiniMedal rank={r as 1 | 2 | 3} size={30} /> : `第${r}`);
  return (
    <div className="card mt-3 grid gap-4 p-4 @4xl:grid-cols-3" role="region" aria-label="小計">
      <div>
        <h3 className="mb-2 text-xl font-black">這節課表現最好</h3>
        {top.length === 0 ? <p className="text-muted">還沒有人加分</p> : (
          <ol className="space-y-1">{top.map((r) => <li key={r.student.id} className="flex items-center gap-2 rounded-lg bg-sage-soft px-3 py-2 text-xl font-black"><span className="w-12">{medal(r.rank)}</span><span className="flex-1">{pad2(r.student.student_no)} {r.student.name_zh}</span><span className="tabular-nums text-sage">+{r.total}</span></li>)}</ol>
        )}
      </div>
      <div>
        <h3 className="mb-2 text-xl font-black">整組加總排名</h3>
        {groups.length === 0 ? <p className="text-muted">座位表還沒有排組別</p> : (
          <ol className="space-y-1">{groups.map((g) => <li key={g.group} className="flex items-center gap-2 rounded-lg bg-gold-soft px-3 py-2 text-xl font-black"><span className="w-12">{g.total > 0 ? medal(g.rank) : "—"}</span><span className="flex-1">{GROUP_LABEL(g.group)}</span><span className="tabular-nums">{g.total > 0 ? `+${g.total}` : g.total}</span></li>)}</ol>
        )}
      </div>
      <div>
        <h3 className="mb-2 flex items-center justify-between text-xl font-black">要發的 MUMU 幣 <button type="button" className="text-sm font-bold text-muted underline" onClick={onClose}>收起</button></h3>
        {give.length === 0 ? <p className="text-muted">目前沒有</p> : (
          <ul className="grid grid-cols-2 gap-1 text-lg font-bold">{give.map((s) => { const t = totals.get(s.id)!; return <li key={s.id} className="flex justify-between rounded-lg bg-paper px-2 py-1"><span>{pad2(s.student_no)} {s.name_zh}</span><span className={`tabular-nums ${t > 0 ? "text-sage" : "text-late-ink"}`}>{t > 0 ? `+${t}` : t}</span></li>; })}</ul>
        )}
      </div>
      {reasonGroups.length > 0 && (
        <div className="@4xl:col-span-3">
          <h3 className="mb-2 text-xl font-black">加分原因</h3>
          <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 320px), 1fr))" }}>
            {reasonGroups.map((g) => (
              <section key={g.reason} className={`rounded-xl border-2 p-3 ${g.none ? "border-line bg-paper" : "border-gold-ink/40 bg-gold-soft/40"}`}>
                <h4 className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2 text-xl font-black">
                  <span>{g.reason}{g.other && <span className="ml-1 text-sm text-muted">（其他）</span>}</span>
                  <span className={`tabular-nums ${g.total >= 0 ? "text-sage" : "text-late-ink"}`}>共 {g.total > 0 ? `+${g.total}` : g.total}<span className="ml-1 text-sm text-muted">・{g.people.length} 人</span></span>
                </h4>
                <ul className="grid grid-cols-2 gap-1 text-lg font-bold">
                  {g.people.map(({ s, d }) => (
                    <li key={s.id} className="flex justify-between gap-1 rounded-lg bg-sheet px-2 py-1">
                      <span className="truncate">{pad2(s.student_no)} {s.name_zh}</span>
                      <span className={`tabular-nums ${d >= 0 ? "text-sage" : "text-late-ink"}`}>{d > 0 ? `+${d}` : d}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** 笑臉加碼：5 個暗色笑臉，點第幾個就亮到第幾個；再點最後一個亮的就熄掉它 */
export function Smiles({ n, onChange }: { n: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center gap-1 rounded-xl bg-gold-soft/60 px-2 py-1" role="group" aria-label={`笑臉加碼：亮 ${n} 個，一個笑臉 5 元`}>
      {[1, 2, 3, 4, 5].map((i) => {
        const lit = i <= n;
        return (
          <button key={i} type="button" aria-pressed={lit} aria-label={`笑臉 ${i}`} onClick={() => onChange(i === n ? i - 1 : i)}
            className={`touch-manipulation rounded-full transition active:scale-90 ${lit ? "tool-pop" : "opacity-45 grayscale"}`}>
            <svg viewBox="0 0 40 40" width={40} height={40} aria-hidden="true">
              <circle cx={20} cy={20} r={17} fill={lit ? "#f6c94c" : "#bdb6a6"} stroke="#3e4a3d" strokeWidth={2.5} />
              <circle cx={14} cy={16} r={2.4} fill="#3e4a3d" /><circle cx={26} cy={16} r={2.4} fill="#3e4a3d" />
              <path d="M12.5 23 Q20 31 27.5 23" fill="none" stroke="#3e4a3d" strokeWidth={2.6} strokeLinecap="round" />
              {lit && <><circle cx={10.5} cy={23} r={2.2} fill="#e6aea4" /><circle cx={29.5} cy={23} r={2.2} fill="#e6aea4" /></>}
            </svg>
          </button>
        );
      })}
      {n > 0 && <span className="ml-1 text-lg font-black text-gold-ink tabular-nums">+{n * 5} 元</span>}
    </div>
  );
}

/** 加分原因：上課、午睡、打工、其他（可以自己打字）；再點一次同一個就不記原因 */
export function Reasons({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const preset = SCORE_REASONS as readonly string[];
  const isOther = !!value && !preset.includes(value);
  const [text, setText] = useState(isOther && value !== "其他" ? value : "");
  useEffect(() => { if (isOther && value !== "其他") setText(value); }, [value, isOther]);
  const chip = (on: boolean) => `rounded-xl border-2 px-3 py-1.5 text-lg font-black ${on ? "border-gold-ink bg-gold-soft text-gold-ink" : "border-line bg-sheet text-muted"}`;
  const saveText = () => { const t = text.trim(); onChange(t ? t.slice(0, 20) : "其他"); };
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="加分原因">
      <span className="text-base font-bold text-muted">原因</span>
      {preset.map((r) => <button key={r} type="button" aria-pressed={value === r} className={chip(value === r)} onClick={() => onChange(value === r ? null : r)}>{r}</button>)}
      <button type="button" aria-pressed={isOther} className={chip(isOther)} onClick={() => (isOther ? onChange(null) : saveText())}>其他</button>
      {isOther && (
        <input className="input w-32 py-1.5! text-base" maxLength={20} placeholder="自己打" value={text}
          onChange={(e) => setText(e.target.value)} onBlur={saveText} onKeyDown={(e) => {
            // 注音選字時按 Enter 是在選字，不是打完（12/29 老師回饋）
            if (e.key !== "Enter" || e.nativeEvent.isComposing || e.keyCode === 229) return;
            (e.target as HTMLInputElement).blur();
          }} />
      )}
    </div>
  );
}

