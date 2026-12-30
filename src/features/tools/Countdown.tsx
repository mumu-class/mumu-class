import { useEffect, useRef, useState } from "react";
import { MiniBomb, MiniFlower, MiniHourglass } from "./MiniIcons";
import { C, INK } from "../../shared/NavIcons";
import { formatClock } from "./logic/tools";
import { bloom, boom, softBell, tick, unlock } from "./sound";
import { Segmented, ToolFrame } from "./ToolFrame";
import { TimerToolIcon } from "./ToolIcons";
import { usePersisted } from "./usePersisted";

type Theme = "bomb" | "hourglass" | "flower";
const THEMES: { value: Theme; label: string; icon?: React.ReactNode }[] = [
  { value: "bomb", label: "炸彈（刺激）", icon: <MiniBomb /> }, { value: "hourglass", label: "沙漏（溫和）", icon: <MiniHourglass /> }, { value: "flower", label: "開花（緩和）", icon: <MiniFlower /> },
];
const PRESETS = [30, 60, 120, 180, 300, 600, 900];
const KEY = "mumu.tools.countdown";
function load(): { theme: Theme; duration: number } {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "{}"); return { theme: ["bomb", "hourglass", "flower"].includes(v.theme) ? v.theme : "hourglass", duration: Number(v.duration) > 0 ? Math.min(5999, Number(v.duration)) : 300 }; }
  catch { return { theme: "hourglass", duration: 300 }; }
}

/** 倒數計時：可以選炸彈（刺激，最後 10 秒滴答、結束爆炸）、沙漏（溫和）、開花（緩和） */
export function Countdown() {
  const init = load();
  const [theme, setTheme] = useState<Theme>(init.theme);
  const [duration, setDuration] = useState(init.duration);
  // 進行中的倒數會記住（切到其他畫面、iPad 重新載入頁面都會繼續倒數），只有按重設才重來
  const [remaining, setRemaining] = usePersisted("mumu.tools.countdown.remaining", init.duration * 1000, "local");
  const [endAt, setEndAt] = usePersisted<number | null>("mumu.tools.countdown.endAt", null, "local");
  const [done, setDone] = usePersisted("mumu.tools.countdown.done", false, "local");
  const lastSec = useRef<number>(-1);
  const running = endAt !== null;

  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify({ theme, duration })); } catch { /* */ } }, [theme, duration]);

  useEffect(() => {
    if (endAt === null) return;
    const id = window.setInterval(() => {
      const left = endAt - Date.now();
      const sec = Math.ceil(left / 1000);
      if (left <= 0) {
        setRemaining(0); setEndAt(null); setDone(true);
        (theme === "bomb" ? boom : theme === "hourglass" ? softBell : bloom)();
        return;
      }
      if (sec !== lastSec.current) {
        lastSec.current = sec;
        if (theme === "bomb" && sec <= 10) tick(sec <= 3);
        else if (theme !== "bomb" && sec <= 3) tick(false);
      }
      setRemaining(left);
    }, 100);
    return () => window.clearInterval(id);
  }, [endAt, theme]);

  const setTime = (sec: number) => { const s = Math.max(1, Math.min(5999, sec)); setDuration(s); setRemaining(s * 1000); setEndAt(null); setDone(false); };
  const start = () => { unlock(); setDone(false); const ms = remaining > 0 ? remaining : duration * 1000; setRemaining(ms); setEndAt(Date.now() + ms); };
  const pause = () => { if (endAt) setRemaining(Math.max(0, endAt - Date.now())); setEndAt(null); };
  const reset = () => { setEndAt(null); setRemaining(duration * 1000); setDone(false); };
  /** ±5 秒（12/30 老師需求）：倒數中、暫停中直接加減剩下的時間；還沒開始就改設定的時間 */
  const nudge = (d: number) => {
    if (running && endAt) {
      const left = Math.max(1000, endAt - Date.now() + d * 1000);
      setEndAt(Date.now() + left);
      if (left > duration * 1000) setDuration(Math.min(5999, Math.ceil(left / 1000)));
    } else if (!done && remaining > 0 && remaining < duration * 1000) {
      const left = Math.max(1000, Math.min(5999_000, remaining + d * 1000));
      setRemaining(left);
      if (left > duration * 1000) setDuration(Math.ceil(left / 1000));
    } else setTime(duration + d);
  };
  const p = Math.max(0, Math.min(1, remaining / (duration * 1000)));
  const urgent = running && remaining <= 10_000;

  return (
    <ToolFrame title="倒數計時" icon={<TimerToolIcon size={34} />}>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented label="倒數圖案" value={theme} options={THEMES} onChange={(t) => { setTheme(t); setDone(false); }} />
      </div>
      <div className="mt-2 grid flex-1 items-center gap-6 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className={`mx-auto aspect-square w-full max-w-[min(62vh,560px)] ${urgent && theme === "bomb" ? "tool-shake" : ""}`}>
          {theme === "bomb" ? <BombArt p={p} done={done} /> : theme === "hourglass" ? <HourglassArt p={p} running={running} done={done} /> : <FlowerArt p={p} done={done} />}
        </div>
        <div className="flex flex-col items-center gap-5">
          <div className={`font-black tabular-nums leading-none ${urgent ? "text-rose-ink" : "text-ink"}`} style={{ fontSize: "clamp(64px, 11.4cqi, 180px)" }} aria-live="off">
            {done ? (theme === "bomb" ? "BOOM!" : "時間到") : formatClock(remaining)}
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            {running ? <button type="button" className="btn px-8! py-4! text-2xl" onClick={pause}>暫停</button>
              : <button type="button" className="btn-primary px-10! py-4! text-2xl" onClick={start}>{remaining < duration * 1000 && remaining > 0 ? "繼續" : "開始"}</button>}
            <button type="button" className="btn px-6! py-4! text-2xl" onClick={reset}>重設</button>
          </div>
          {running && (
            <div className="flex justify-center gap-2">
              <button type="button" className="btn px-5! py-2! text-lg" onClick={() => nudge(-5)}>−5 秒</button>
              <button type="button" className="btn px-5! py-2! text-lg" onClick={() => nudge(5)}>+5 秒</button>
            </div>
          )}
          {!running && (
            <div className="flex max-w-xl flex-col items-center gap-3">
              <div className="flex flex-wrap justify-center gap-2">
                {PRESETS.map((s) => (
                  <button key={s} type="button" className={`${duration === s ? "chip-on" : "chip"} px-4! py-2! text-lg`} onClick={() => setTime(s)}>{s < 60 ? `${s} 秒` : `${s / 60} 分`}</button>
                ))}
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {[[-60, "−1 分"], [-10, "−10 秒"], [-5, "−5 秒"], [5, "+5 秒"], [10, "+10 秒"], [60, "+1 分"]].map(([d, l]) => (
                  <button key={l} type="button" className="btn px-4! py-2! text-lg" onClick={() => (Math.abs(d as number) === 5 ? nudge(d as number) : setTime(duration + (d as number)))}>{l}</button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </ToolFrame>
  );
}

/** 炸彈：引信隨時間燒短，最後 20% 表情緊張，結束時爆炸 */
function BombArt({ p, done }: { p: number; done: boolean }) {
  if (done) {
    const pts = Array.from({ length: 24 }, (_, i) => { const r = i % 2 ? 46 : 92; const a = (i / 24) * Math.PI * 2; return `${100 + r * Math.cos(a)},${105 + r * Math.sin(a)}`; }).join(" ");
    return (
      <svg viewBox="0 0 200 200" className="h-full w-full tool-pop" role="img" aria-label="爆炸了">
        <polygon points={pts} fill={C.gold} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
        <polygon points={pts} fill={C.rose} stroke="none" transform="translate(100 105) scale(.62) translate(-100 -105)" />
        <text x="100" y="118" textAnchor="middle" fontSize="34" fontWeight="900" fill={INK}>BOOM</text>
      </svg>
    );
  }
  // 引信：從炸彈頂端 (128,62) 往右上彎到 (182,18)，燒到哪裡火花就在哪裡
  const fx = (t: number) => 128 + 54 * t, fy = (t: number) => 62 - 44 * t - 14 * Math.sin(Math.PI * t);
  const pts = Array.from({ length: 21 }, (_, i) => i / 20).filter((t) => t <= p + 1e-6).map((t) => `${fx(t)},${fy(t)}`).join(" ");
  const worried = p < 0.2;
  return (
    <svg viewBox="0 0 200 200" className="h-full w-full" role="img" aria-label={`炸彈引信剩 ${Math.round(p * 100)}%`}>
      {p > 0.005 && <polyline points={pts} fill="none" stroke="#8a7a5e" strokeWidth={5} strokeLinecap="round" strokeDasharray="2 5" />}
      {p > 0.005 && (
        <g transform={`translate(${fx(p)} ${fy(p)})`}>
          <circle r={11} fill={C.gold} opacity={0.5} className="tool-flicker" />
          <path d="M0 -10 L3 -3 L10 0 L3 3 L0 10 L-3 3 L-10 0 L-3 -3 Z" fill={C.gold} stroke="#c08a57" strokeWidth={1.5} />
        </g>
      )}
      <rect x={110} y={52} width={26} height={20} rx={5} fill={C.sage} stroke={INK} strokeWidth={3} transform="rotate(38 123 62)" />
      <circle cx={96} cy={118} r={64} fill={C.blue} stroke={INK} strokeWidth={3.5} />
      <path d="M58 92 Q64 76 80 70" stroke="#fff" strokeWidth={6} strokeLinecap="round" fill="none" opacity={0.8} />
      <g stroke={INK} strokeWidth={3} strokeLinecap="round" fill="none">
        {worried ? <><path d="M72 112 L84 108" /><path d="M120 108 L108 112" /></> : null}
        <circle cx={80} cy={118} r={4.5} fill={INK} stroke="none" />
        <circle cx={112} cy={118} r={4.5} fill={INK} stroke="none" />
        {worried ? <ellipse cx={96} cy={140} rx={7} ry={8} fill={C.roseSoft} /> : <path d="M86 134 Q96 144 106 134" />}
      </g>
      <circle cx={68} cy={132} r={7} fill={C.rose} opacity={0.8} />
      <circle cx={124} cy={132} r={7} fill={C.rose} opacity={0.8} />
    </svg>
  );
}

/** 沙漏：上方的沙隨時間減少、下方增加，進行中有細沙落下 */
function HourglassArt({ p, running, done }: { p: number; running: boolean; done: boolean }) {
  const topH = 62 * p, botH = 62 * (1 - p);
  return (
    <svg viewBox="0 0 200 200" className="h-full w-full" role="img" aria-label={`沙漏剩 ${Math.round(p * 100)}%`}>
      <defs>
        <clipPath id="hg-top"><path d="M58 32 H142 Q142 70 104 96 H96 Q58 70 58 32 Z" /></clipPath>
        <clipPath id="hg-bot"><path d="M96 104 H104 Q142 130 142 168 H58 Q58 130 96 104 Z" /></clipPath>
      </defs>
      <path d="M58 32 H142 Q142 70 104 96 H96 Q58 70 58 32 Z" fill={C.cream} />
      <path d="M96 104 H104 Q142 130 142 168 H58 Q58 130 96 104 Z" fill={C.cream} />
      <rect x={50} y={96 - topH} width={100} height={topH + 2} fill={C.gold} clipPath="url(#hg-top)" />
      <rect x={50} y={168 - botH} width={100} height={botH + 2} fill={C.gold} clipPath="url(#hg-bot)" />
      {running && p > 0 && <line x1={100} y1={96} x2={100} y2={166} stroke="#d4a95e" strokeWidth={3} strokeDasharray="4 5" className="tool-sand" />}
      <path d="M58 32 H142 Q142 70 104 96 H96 Q58 70 58 32 Z M96 104 H104 Q142 130 142 168 H58 Q58 130 96 104 Z" fill="none" stroke={INK} strokeWidth={3.5} strokeLinejoin="round" />
      <rect x={44} y={20} width={112} height={14} rx={7} fill={C.sage} stroke={INK} strokeWidth={3} />
      <rect x={44} y={166} width={112} height={14} rx={7} fill={C.sage} stroke={INK} strokeWidth={3} />
      {done && <g transform="translate(100 140)"><circle cx={-8} cy={0} r={3} fill={INK} /><circle cx={8} cy={0} r={3} fill={INK} /><path d="M-6 7 Q0 12 6 7" stroke={INK} strokeWidth={2.5} fill="none" strokeLinecap="round" /></g>}
    </svg>
  );
}

/** 開花：花苞隨時間慢慢綻放，結束時完全盛開、露出笑臉 */
function FlowerArt({ p, done }: { p: number; done: boolean }) {
  const open = done ? 1 : 1 - p;
  const scale = 0.25 + 0.75 * open;
  const petals = 8;
  return (
    <svg viewBox="0 0 200 200" className="h-full w-full" role="img" aria-label={`花開了 ${Math.round(open * 100)}%`}>
      <path d="M100 196 Q96 150 100 112" stroke="#6f8f6b" strokeWidth={6} fill="none" strokeLinecap="round" />
      <path d="M99 168 Q72 160 64 138 Q90 140 99 160 Z" fill={C.sage} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
      <path d="M101 150 Q128 144 138 122 Q110 124 101 144 Z" fill={C.sage} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
      <g transform={`translate(100 84) scale(${scale})`} style={{ transition: "transform .4s ease" }}>
        {Array.from({ length: petals }, (_, i) => (
          <ellipse key={i} cx={0} cy={-38} rx={20} ry={36} fill={i % 2 ? C.rose : C.roseSoft} stroke={INK} strokeWidth={3 / scale} transform={`rotate(${(360 / petals) * i + open * 12})`} />
        ))}
        <circle r={26} fill={C.gold} stroke={INK} strokeWidth={3 / scale} />
        {open > 0.6 && <g stroke={INK} strokeWidth={2.6 / scale} fill="none" strokeLinecap="round"><circle cx={-8} cy={-3} r={2.6} fill={INK} stroke="none" /><circle cx={8} cy={-3} r={2.6} fill={INK} stroke="none" /><path d="M-7 6 Q0 13 7 6" /></g>}
      </g>
    </svg>
  );
}
