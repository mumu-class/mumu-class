import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useClassData } from "../../lib/classData";
import { useToast } from "../../shared/Toast";
import { useClassroom } from "../checkin/classroom";
import { SCORE_STEPS, boostedDelta, lastManual, pad2, scoreTotals, signed } from "./logic/tools";
import { useScoreMutations, useScores, useScoreSettings } from "./scoreApi";
import { Reasons } from "./Scoreboard";
import { buzz, chime, tick, unlock } from "./sound";
import { ScoreIcon } from "./ToolIcons";

type Mode = "closed" | "open" | "bar";
/** 小豬的位置：左上角相對於畫面的比例（0～1），換螢幕大小也會在畫面內（1/2 老師回饋：要可以自由拖動） */
type Pos = { x: number; y: number };
const KEY = "mumu.quickScore";
const SIZE = 56;
type Saved = { mode: Mode; pos: Pos; hideNames: boolean };
const OLD_CORNER: Record<string, Pos> = { br: { x: 1, y: 1 }, bl: { x: 0, y: 1 }, tr: { x: 1, y: 0 }, tl: { x: 0, y: 0 } };
const clamp01 = (n: unknown, d: number) => (typeof n === "number" && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : d);
function load(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    const pos = v.pos ? { x: clamp01(v.pos.x, 1), y: clamp01(v.pos.y, 1) } : OLD_CORNER[v.corner] ?? { x: 1, y: 1 };
    return { mode: ["closed", "open", "bar"].includes(v.mode) ? v.mode : "closed", pos, hideNames: v.hideNames === true };
  } catch { return { mode: "closed", pos: { x: 1, y: 1 }, hideNames: false }; }
}
/** 比例換成畫面上的 px（留 16px 邊界） */
function toPx(p: Pos) {
  const m = 16, w = window.innerWidth, h = window.innerHeight;
  return { left: m + p.x * Math.max(0, w - SIZE - 2 * m), top: m + p.y * Math.max(0, h - SIZE - 2 * m) };
}
function toPos(left: number, top: number): Pos {
  const m = 16, w = window.innerWidth, h = window.innerHeight;
  return { x: clamp01((left - m) / Math.max(1, w - SIZE - 2 * m), 1), y: clamp01((top - m) / Math.max(1, h - SIZE - 2 * m), 1) };
}
/** 小視窗開在小豬旁邊：小豬在右半邊就往左開，在下半邊就往上開 */
/** 收起的橫條放在小豬原本的位置 */
function barStyle(p: Pos): React.CSSProperties {
  const { left, top } = toPx(p);
  return {
    ...(p.x > 0.5 ? { right: Math.max(8, window.innerWidth - left - SIZE) } : { left: Math.max(8, left) }),
    ...(p.y > 0.5 ? { bottom: Math.max(8, window.innerHeight - top - SIZE) } : { top: Math.max(8, top) }),
  };
}
function panelStyle(p: Pos): React.CSSProperties {
  const { left, top } = toPx(p);
  const right = p.x > 0.5, bottom = p.y > 0.5;
  return {
    ...(right ? { right: Math.max(8, window.innerWidth - left - SIZE) } : { left: Math.max(8, left) }),
    ...(bottom ? { bottom: Math.max(8, window.innerHeight - top + 8) } : { top: Math.max(8, top + SIZE + 8) }),
  };
}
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
  // 拖動中小豬跟著手指走；放開就停在那裡（記住位置）
  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const [live, setLive] = useState<{ left: number; top: number } | null>(null);
  const [, setResize] = useState(0);
  useEffect(() => { const f = () => setResize((n) => n + 1); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  if (!canTeach || HIDE.some((r) => r.test(pathname))) return null;

  const onDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    drag.current = { x: e.clientX, y: e.clientY, left: r.left, top: r.top, moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) d.moved = true;
    if (d.moved) {
      const left = Math.min(window.innerWidth - SIZE - 4, Math.max(4, d.left + e.clientX - d.x));
      const top = Math.min(window.innerHeight - SIZE - 4, Math.max(4, d.top + e.clientY - d.y));
      setLive({ left, top });
    }
  };
  const onUp = () => {
    const d = drag.current; drag.current = null;
    if (!d) return;
    if (d.moved) {
      if (live) save({ pos: toPos(live.left, live.top) });
      setLive(null);
      return;
    }
    save({ mode: saved.mode === "closed" ? "open" : "closed" });
  };
  const at = live ?? toPx(saved.pos);

  return (
    <div className="print:hidden">
      {saved.mode !== "bar" && (
        <button type="button" aria-label={saved.mode === "open" ? "關閉撲滿小視窗（按住可以拖動）" : "打開撲滿小視窗（按住可以拖動）"} aria-expanded={saved.mode === "open"}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => { drag.current = null; setLive(null); }}
          style={{ left: at.left, top: at.top }}
          className={`fixed z-[60] flex h-14 w-14 touch-none items-center justify-center rounded-full border-2 border-gold-ink bg-gold-soft shadow-lg select-none ${live ? "scale-110 cursor-grabbing" : "active:scale-95"}`}>
          <ScoreIcon size={36} />
          <PigTotal />
        </button>
      )}
      {saved.mode !== "closed" && <Panel saved={saved} save={save} />}
    </div>
  );
}

/** 小豬上的小標籤：撲滿全班目前共多少（和撲滿頁同一份資料，每 6 秒更新） */
function PigTotal() {
  const { cls } = useClassData();
  const scores = useScores(cls.id);
  const sum = useMemo(() => (scores.data ?? []).reduce((a, l) => a + l.delta, 0), [scores.data]);
  if (!scores.data) return null;
  return (
    <span aria-label={`撲滿全班共 ${signed(sum)}`}
      className={`pointer-events-none absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-full border-2 border-gold-ink bg-sheet px-1.5 text-xs leading-4 font-black whitespace-nowrap tabular-nums ${sum < 0 ? "text-late-ink" : "text-gold-ink"}`}>
      {signed(sum)}
    </span>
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
  const last = lastManual(log);
  const totals = useMemo(() => scoreTotals(log), [log]);
  const sum = useMemo(() => [...totals.values()].reduce((a, b) => a + b, 0), [totals]);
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
  const undo = <button type="button" className="shrink-0 rounded-lg border-2 border-sage px-3 py-0.5 text-sm font-black text-sage disabled:opacity-40" disabled={!last || m.undo.isPending}
    onClick={() => m.undo.mutate(undefined, { onError: () => toast("沒有復原，請再按一次") })}>復原上一步</button>;

  if (saved.mode === "bar") {
    return (
      <div style={barStyle(saved.pos)} className="fixed z-[60] flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full border-2 border-gold-ink bg-sheet py-1.5 pr-2 pl-3 shadow-lg" role="region" aria-label="撲滿小視窗（收起）">
        <ScoreIcon size={28} />
        <b className="tabular-nums">{actual > 0 ? `+${actual}` : actual}{reason ? `・${reason}` : ""}</b>
        <span className="rounded-full bg-gold-soft px-2 text-sm font-black text-gold-ink tabular-nums" aria-label={`撲滿全班共 ${signed(sum)}`}>全班 {signed(sum)}</span>
        {lastText && <span className="hidden truncate text-muted sm:inline">｜上一步 {lastText}</span>}
        <button type="button" className="rounded-full border-2 border-line px-3 py-1 text-sm font-black" onClick={() => save({ mode: "open" })}>展開 ▴</button>
        <button type="button" aria-label="關閉撲滿小視窗" className="rounded-full px-2 py-1 text-sm font-black text-muted" onClick={() => save({ mode: "closed" })}>✕</button>
      </div>
    );
  }
  const chip = (on: boolean) => `rounded-xl border-2 px-3 py-1 text-base font-black ${on ? "border-gold-ink bg-gold-soft text-gold-ink" : "border-line bg-sheet text-muted"}`;
  return (
    <div style={panelStyle(saved.pos)} className="fixed z-[60] max-h-[calc(100dvh-6rem)] w-[min(560px,calc(100vw-2rem))] overflow-y-auto rounded-2xl border-2 border-line bg-sheet p-4 shadow-2xl" role="dialog" aria-label="撲滿小視窗">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <ScoreIcon size={32} /><b className="text-xl">MUMU 撲滿</b>
        <span className="flex-1 text-base font-black whitespace-nowrap text-gold-ink tabular-nums">全班 {signed(sum)}</span>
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
          <button key={s.id} type="button" onClick={() => add(s.id)} aria-label={`${pad2(s.student_no)} ${s.name_zh}，目前 ${signed(totals.get(s.id) ?? 0)}，${actual > 0 ? "加" : "扣"} ${Math.abs(actual)}`}
            className={`flex min-h-11 touch-manipulation flex-col items-center justify-center rounded-lg border-2 px-0.5 py-1 font-black transition active:scale-95 ${flash === s.id ? "border-sage bg-sage text-white" : "border-line bg-paper"}`}>
            <span className="text-lg leading-none tabular-nums">{pad2(s.student_no)}</span>
            {!saved.hideNames && <span className="max-w-full truncate text-[11px] font-bold opacity-80">{s.name_zh}</span>}
            <span className={`text-xs font-black tabular-nums ${flash === s.id ? "" : (totals.get(s.id) ?? 0) < 0 ? "text-late-ink" : (totals.get(s.id) ?? 0) > 0 ? "text-sage" : "text-muted"}`}>{signed(totals.get(s.id) ?? 0)}</span>
          </button>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-sage-soft px-3 py-2 font-black text-sage" aria-live="polite">
        <span className="min-w-0 truncate">{lastText || "點座號就加分"}</span>{undo}
      </div>
    </div>
  );
}
