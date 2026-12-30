import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useClassData } from "../../lib/classData";
import { useToast } from "../../shared/Toast";
import { useClassroom } from "../checkin/classroom";
import { SCORE_STEPS, boostedDelta, pad2 } from "./logic/tools";
import { useScoreMutations, useScores, useScoreSettings } from "./scoreApi";
import { Reasons } from "./Scoreboard";
import { buzz, chime, tick, unlock } from "./sound";
import { ScoreIcon } from "./ToolIcons";

type Mode = "closed" | "open" | "bar";
type Corner = "br" | "bl" | "tr" | "tl";
const KEY = "mumu.quickScore";
type Saved = { mode: Mode; corner: Corner; hideNames: boolean };
function load(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return {
      mode: ["closed", "open", "bar"].includes(v.mode) ? v.mode : "closed",
      corner: ["br", "bl", "tr", "tl"].includes(v.corner) ? v.corner : "br",
      hideNames: v.hideNames === true,
    };
  } catch { return { mode: "closed", corner: "br", hideNames: false }; }
}
const POS: Record<Corner, string> = { br: "right-4 bottom-4", bl: "left-4 bottom-4", tr: "right-4 top-4", tl: "left-4 top-4" };
const PANEL_POS: Record<Corner, string> = { br: "right-4 bottom-24", bl: "left-4 bottom-24", tr: "right-4 top-24", tl: "left-4 top-24" };
/** 這些頁面不放小豬：學生看的投影頁、座位表投影與列印、撲滿頁本身 */
const HIDE = [/^\/board\/screen/, /^\/seating\/[^/]+\/(show|print)/, /^\/tools\/score/];

/**
 * 撲滿小視窗（12/30 老師確認示範圖）：任何老師畫面的角落都有一顆小豬，點開就能加分，不用切回撲滿頁。
 * 用的是撲滿同一份資料與設定（每次幾分、加或扣、笑臉、原因），所有裝置同步。
 * 小豬可以拖到其他角落；小視窗可以收成一條橫條。教室模式上鎖時不出現。
 */
export function QuickScore() {
  const { pathname } = useLocation();
  const { canTeach } = useClassroom();
  const [saved, setSaved] = useState<Saved>(load);
  const save = (p: Partial<Saved>) => setSaved((s) => { const n = { ...s, ...p }; try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* */ } return n; });
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  if (!canTeach || HIDE.some((r) => r.test(pathname))) return null;

  const onDown = (e: React.PointerEvent) => { drag.current = { x: e.clientX, y: e.clientY, moved: false }; (e.target as Element).setPointerCapture?.(e.pointerId); };
  const onMove = (e: React.PointerEvent) => { const d = drag.current; if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12) d.moved = true; };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current; drag.current = null;
    if (!d) return;
    if (d.moved) {
      // 拖到哪一邊就停在最近的角落
      const right = e.clientX > window.innerWidth / 2, bottom = e.clientY > window.innerHeight / 2;
      save({ corner: `${bottom ? "b" : "t"}${right ? "r" : "l"}` as Corner });
      return;
    }
    save({ mode: saved.mode === "closed" ? "open" : "closed" });
  };

  return (
    <div className="print:hidden">
      {saved.mode !== "bar" && (
        <button type="button" aria-label={saved.mode === "open" ? "關閉撲滿小視窗" : "打開撲滿小視窗（可以拖到其他角落）"} aria-expanded={saved.mode === "open"}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => { drag.current = null; }}
          className={`fixed z-[60] flex h-14 w-14 touch-none items-center justify-center rounded-full border-2 border-gold-ink bg-gold-soft shadow-lg active:scale-95 ${POS[saved.corner]}`}>
          <ScoreIcon size={36} />
        </button>
      )}
      {saved.mode !== "closed" && <Panel saved={saved} save={save} />}
    </div>
  );
}

function Panel({ saved, save }: { saved: Saved; save: (p: Partial<Saved>) => void }) {
  const { cls, students } = useClassData();
  const toast = useToast();
  const scores = useScores(cls.id);
  const m = useScoreMutations(cls.id);
  const sync = useScoreSettings(cls.id);
  const { step, sign, smiles, reason } = sync.settings;
  const actual = boostedDelta(step, smiles, sign);
  const log = useMemo(() => scores.data ?? [], [scores.data]);
  const last = log[log.length - 1];
  const lastS = last ? students.find((s) => s.id === last.studentId) : undefined;
  const [flash, setFlash] = useState<string | null>(null);
  useEffect(() => { if (!flash) return; const t = window.setTimeout(() => setFlash(null), 700); return () => window.clearTimeout(t); }, [flash]);
  const list = [...students].sort((a, b) => a.student_no - b.student_no);
  const add = (id: string) => {
    unlock();
    m.add.mutate({ studentId: id, delta: actual, reason }, { onError: () => toast("沒有存到，請再按一次") });
    setFlash(id);
    if (actual > 0) (step >= 50 ? chime : () => tick(true))(); else buzz();
  };
  const lastText = last && lastS ? `${pad2(lastS.student_no)}${saved.hideNames ? " 號" : ` ${lastS.name_zh}`} ${last.delta > 0 ? `+${last.delta}` : last.delta}${last.reason ? `（${last.reason}）` : ""}` : "";
  const undo = <button type="button" className="shrink-0 rounded-lg border-2 border-sage px-3 py-0.5 text-sm font-black text-sage disabled:opacity-40" disabled={!log.length || m.undo.isPending}
    onClick={() => m.undo.mutate(undefined, { onError: () => toast("沒有復原，請再按一次") })}>復原上一步</button>;

  if (saved.mode === "bar") {
    return (
      <div className={`fixed z-[60] flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full border-2 border-gold-ink bg-sheet py-1.5 pr-2 pl-3 shadow-lg ${POS[saved.corner]}`} role="region" aria-label="撲滿小視窗（收起）">
        <ScoreIcon size={28} />
        <b className="tabular-nums">{actual > 0 ? `+${actual}` : actual}{reason ? `・${reason}` : ""}</b>
        {lastText && <span className="hidden truncate text-muted sm:inline">｜上一步 {lastText}</span>}
        <button type="button" className="rounded-full border-2 border-line px-3 py-1 text-sm font-black" onClick={() => save({ mode: "open" })}>展開 ▴</button>
        <button type="button" aria-label="關閉撲滿小視窗" className="rounded-full px-2 py-1 text-sm font-black text-muted" onClick={() => save({ mode: "closed" })}>✕</button>
      </div>
    );
  }
  const chip = (on: boolean) => `rounded-xl border-2 px-3 py-1 text-base font-black ${on ? "border-gold-ink bg-gold-soft text-gold-ink" : "border-line bg-sheet text-muted"}`;
  return (
    <div className={`fixed z-[60] max-h-[calc(100dvh-8rem)] w-[min(560px,calc(100vw-2rem))] overflow-y-auto rounded-2xl border-2 border-line bg-sheet p-4 shadow-2xl ${PANEL_POS[saved.corner]}`} role="dialog" aria-label="撲滿小視窗">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <ScoreIcon size={32} /><b className="flex-1 text-xl">MUMU 撲滿</b>
        <button type="button" aria-pressed={saved.hideNames} className={chip(saved.hideNames)} onClick={() => save({ hideNames: !saved.hideNames })}>只顯示座號</button>
        <Link to="/tools/score" className="rounded-xl border-2 border-line px-3 py-1 text-base font-black text-muted" onClick={() => save({ mode: "closed" })}>開完整撲滿</Link>
        <button type="button" className="rounded-xl border-2 border-line px-3 py-1 text-base font-black text-muted" onClick={() => save({ mode: "bar" })}>收起 ▾</button>
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="每次加扣多少">
        <span className="text-sm font-bold text-muted">分數</span>
        {SCORE_STEPS.map((n) => (
          <button key={n} type="button" role="radio" aria-checked={step === n} onClick={() => sync.set({ step: n })}
            className={`min-w-12 rounded-xl border-2 px-2.5 py-1 text-lg font-black tabular-nums ${step === n ? (sign === "plus" ? "border-sage bg-sage text-white" : "border-late bg-late text-white") : "border-line bg-sheet"}`}>
            {sign === "plus" ? "+" : "−"}{n}
          </button>
        ))}
        <button type="button" aria-pressed={sign === "minus"} className={chip(sign === "minus")} onClick={() => sync.set({ sign: sign === "plus" ? "minus" : "plus" })}>{sign === "plus" ? "改成扣分" : "改回加分"}</button>
        {smiles > 0 && sign === "plus" && <span className="text-sm font-bold text-gold-ink">笑臉 {smiles} 個：實際 +{actual}</span>}
      </div>
      <div className="mb-3"><Reasons value={reason} onChange={(v) => sync.set({ reason: v })} /></div>
      <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8">
        {list.map((s) => (
          <button key={s.id} type="button" onClick={() => add(s.id)} aria-label={`${pad2(s.student_no)} ${s.name_zh}，${actual > 0 ? "加" : "扣"} ${Math.abs(actual)}`}
            className={`flex min-h-11 touch-manipulation flex-col items-center justify-center rounded-lg border-2 px-0.5 py-1 font-black transition active:scale-95 ${flash === s.id ? "border-sage bg-sage text-white" : "border-line bg-paper"}`}>
            <span className="text-lg leading-none tabular-nums">{pad2(s.student_no)}</span>
            {!saved.hideNames && <span className="max-w-full truncate text-[11px] font-bold opacity-80">{s.name_zh}</span>}
          </button>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-sage-soft px-3 py-2 font-black text-sage" aria-live="polite">
        <span className="min-w-0 truncate">{lastText || "點座號就加分"}</span>{undo}
      </div>
    </div>
  );
}
