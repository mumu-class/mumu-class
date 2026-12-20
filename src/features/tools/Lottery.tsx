import { useEffect, useMemo, useRef, useState } from "react";
import { C, INK } from "../../shared/NavIcons";
import { GROUP_LABEL, drawGroups, drawPool, pad2, pickRandom, type PoolStudent } from "./logic/tools";
import { drum, fanfare, tick, unlock } from "./sound";
import { Segmented, ToolFrame } from "./ToolFrame";
import { LotteryIcon } from "./ToolIcons";
import { useToolsClass } from "./useToolsClass";
import { morningToday } from "../checkin/morningApi";
import { usePersisted } from "./usePersisted";

type View = "wheel" | "tube" | "gift";
type Target = "class" | "group";
type Item = { key: string; label: string; sub: string };
type Result = { label: string; sub: string; group?: number };
const COLORS = [C.rose, C.gold, C.sage, C.blue, C.roseSoft, C.goldSoft, C.sageSoft, C.blueSoft];
const DUR = { wheel: 4600, tube: 2000, gift: 1500 } as const;

/** 已抽過的名單存在這台 iPad 的這個分頁，換天自動清空 */
const MEMO = "mumu.tools.lottery";
function loadMemo(): { date: string; students: string[]; groups: number[] } {
  try { const v = JSON.parse(sessionStorage.getItem(MEMO) ?? "{}"); if (v.date === morningToday()) return v; } catch { /* */ }
  return { date: morningToday(), students: [], groups: [] };
}

/**
 * 抽籤（2026-12-20 老師需求）：直接從班級名單抽座號；可以排除已抽過、請假（轉出的學生本來就不在名單）。
 * 畫面：轉盤（全班／組別）、抽籤筒（全班／組別）、打開禮物盒（全班）。組別用座位表的組別。
 */
export function Lottery() {
  const data = useToolsClass();
  // 切到其他畫面再回來都會維持原狀（抽過的名單、設定、最後抽到的結果），只有按「重新開始」才清空
  const [view, setView] = usePersisted<View>("mumu.tools.lottery.view", "wheel");
  const [target, setTarget] = usePersisted<Target>("mumu.tools.lottery.target", "class");
  const [noRepeat, setNoRepeat] = usePersisted("mumu.tools.lottery.noRepeat", true);
  const memo = useRef(loadMemo());
  const [drawn, setDrawn] = useState<Set<string>>(new Set(memo.current.students));
  const [drawnGroups, setDrawnGroups] = useState<Set<number>>(new Set(memo.current.groups));
  const [leaveList, setLeaveList] = usePersisted<string[] | null>(`mumu.tools.lottery.leave.${morningToday()}`, null);
  const leave = leaveList ? new Set(leaveList) : null;
  const setLeave = (f: () => Set<string>) => setLeaveList([...f()]);
  const [savedResult, setSavedResult] = usePersisted<Result | null>("mumu.tools.lottery.result", null);
  const [phase, setPhase] = useState<"idle" | "rolling" | "result">(savedResult ? "result" : "idle");
  const [result, setResultState] = useState<Result | null>(savedResult);
  const setResult = (r: Result | null) => { setResultState(r); setSavedResult(r); };
  const [winnerIdx, setWinnerIdx] = useState(-1);
  const [history, setHistory] = usePersisted<Result[]>(`mumu.tools.lottery.history.${morningToday()}`, []);
  const [showSettings, setShowSettings] = useState(false);
  const leaveSet = leave ?? data.todayLeave;
  const hasGroups = data.pool.some((s) => s.group !== null);
  const t: Target = view === "gift" || !hasGroups ? "class" : target;

  useEffect(() => {
    try { sessionStorage.setItem(MEMO, JSON.stringify({ date: morningToday(), students: [...drawn], groups: [...drawnGroups] })); } catch { /* */ }
  }, [drawn, drawnGroups]);

  const none = new Set<string>();
  const items: Item[] = useMemo(() => {
    if (t === "class") return drawPool(data.pool, noRepeat ? drawn : none, leaveSet).map((s) => ({ key: s.id, label: pad2(s.student_no), sub: s.name_zh }));
    return drawGroups(data.pool, none, leaveSet).filter((g) => !noRepeat || !drawnGroups.has(g)).map((g) => ({
      key: `g${g}`, label: GROUP_LABEL(g), sub: data.pool.filter((s) => s.group === g && !leaveSet.has(s.id)).map((s) => pad2(s.student_no)).join(" "),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, data.pool, drawn, drawnGroups, leaveSet, noRepeat]);

  // 還在轉、還沒揭曉的抽籤；按「重新開始」時取消，避免結果在重設後才跳出來
  const pending = useRef<number[]>([]);
  useEffect(() => () => pending.current.forEach(clearTimeout), []);
  const later = (f: () => void, ms: number) => { const id = window.setTimeout(f, ms); pending.current.push(id); };
  const draw = () => {
    if (phase === "rolling" || !items.length) return;
    unlock();
    const idx = Math.floor(Math.random() * items.length);
    const it = items[idx];
    setWinnerIdx(idx); setPhase("rolling"); setResult(null);
    later(() => {
      const r: Result = t === "class" ? { label: it.label, sub: it.sub } : { label: it.label, sub: it.sub, group: Number(it.key.slice(1)) };
      setResult(r); setPhase("result"); setHistory((h) => [r, ...h].slice(0, 30)); fanfare();
      if (t === "class") setDrawn((d) => new Set(d).add(it.key)); else setDrawnGroups((d) => new Set(d).add(Number(it.key.slice(1))));
    }, DUR[view]);
  };

  /** 抽到一組之後，再從這組抽一個人 */
  const drawFromGroup = (g: number) => {
    const pool = drawPool(data.pool, noRepeat ? drawn : none, leaveSet, g);
    const s = pickRandom<PoolStudent>(pool);
    if (!s) return;
    drum(); later(drum, 180); later(drum, 360);
    later(() => {
      const r = { label: pad2(s.student_no), sub: `${GROUP_LABEL(g)}・${s.name_zh}` };
      setResult(r); setHistory((h) => [r, ...h].slice(0, 30)); fanfare();
      setDrawn((d) => new Set(d).add(s.id));
    }, 600);
  };

  const resetDrawn = () => {
    pending.current.forEach(clearTimeout); pending.current = [];
    setDrawn(new Set()); setDrawnGroups(new Set()); setHistory([]); setResult(null); setPhase("idle"); setWinnerIdx(-1);
  };
  const toggleLeave = (id: string) => setLeave(() => { const n = new Set(leaveSet); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <ToolFrame title="抽籤" icon={<LotteryIcon size={34} />}
      actions={<>
        <button type="button" className="chip px-3! py-2!" disabled={!drawn.size && !drawnGroups.size && !history.length} onClick={resetDrawn}>重新開始</button>
        <button type="button" className={`${showSettings ? "chip-on" : "chip"} px-3! py-2!`} onClick={() => setShowSettings(!showSettings)}>名單設定</button>
      </>}>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented label="畫面" value={view} onChange={(v) => { setView(v); setPhase("idle"); setResult(null); }}
          options={[{ value: "wheel", label: "🎡 轉盤" }, { value: "tube", label: "🎋 抽籤筒" }, { value: "gift", label: "🎁 禮物盒" }]} />
        {view !== "gift" && (hasGroups
          ? <Segmented label="抽誰" value={target} onChange={(v) => { setTarget(v); setPhase("idle"); setResult(null); }} options={[{ value: "class", label: "全班抽一人" }, { value: "group", label: "抽一組" }]} />
          : <span className="text-sm text-muted">座位表還沒有排，暫時只能全班抽</span>)}
        <Segmented label="重複" value={noRepeat ? "no" : "yes"} onChange={(v) => setNoRepeat(v === "no")} options={[{ value: "no", label: "不重複抽" }, { value: "yes", label: "可重複抽" }]} />
        <span className="text-sm font-bold text-muted">{noRepeat ? `還有 ${items.length} ${t === "class" ? "人" : "組"}可以抽` : `${items.length} ${t === "class" ? "人" : "組"}都可以抽`}</span>
      </div>

      {showSettings && (
        <div className="card mt-3 space-y-3 p-4">
          <div>
            <h3 className="font-black">請假（不抽）<span className="ml-2 text-sm font-normal text-muted">今天早上打卡台登記請假的會自動帶入；轉出的學生不在名單</span></h3>
            <div className="mt-2 flex flex-wrap gap-1">
              {data.pool.map((s) => (
                <button key={s.id} type="button" className={`${leaveSet.has(s.id) ? "chip-on" : "chip"} tabular-nums`} onClick={() => toggleLeave(s.id)}>{pad2(s.student_no)} {s.name_zh}</button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-black">已抽過：</h3>
            <span className="text-sm">{[...drawn].map((id) => data.pool.find((s) => s.id === id)).filter(Boolean).map((s) => pad2(s!.student_no)).join("、") || "（還沒有）"}</span>
            {drawnGroups.size > 0 && <span className="text-sm">組：{[...drawnGroups].sort().map(GROUP_LABEL).join("、")}</span>}
            <button type="button" className="btn ml-auto" onClick={resetDrawn}>重新開始（抽過的全部放回）</button>
          </div>
        </div>
      )}

      <div className="relative mt-3 grid flex-1 place-items-center">
        <div className="aspect-square w-full max-w-[min(60vh,580px)]">
          {view === "wheel" && <Wheel items={items} winner={winnerIdx} phase={phase} />}
          {view === "tube" && <Tube phase={phase} label={result?.label} />}
          {view === "gift" && <Gift phase={phase} />}
        </div>
        {result && phase === "result" && (
          <div className="absolute inset-0 grid place-items-center bg-paper/70 backdrop-blur-[2px]" role="status" style={view === "gift" ? { animation: "tool-pop .45s .7s both" } : undefined}>
            <div className="card tool-pop flex flex-col items-center gap-2 border-4 border-gold-soft px-12 py-8 shadow-xl">
              <div className="font-black leading-none tabular-nums text-ink" style={{ fontSize: "clamp(80px, 19.2cqi, 200px)" }}>{result.label}</div>
              <div className="text-4xl font-black text-muted">{result.sub}</div>
              <div className="mt-4 flex flex-wrap justify-center gap-3">
                {result.group !== undefined && <button type="button" className="btn-primary px-6! py-3! text-xl" onClick={() => drawFromGroup(result.group!)}>從{GROUP_LABEL(result.group)}抽一人</button>}
                <button type="button" className="btn px-6! py-3! text-xl" onClick={() => { setPhase("idle"); setResult(null); }}>關閉</button>
              </div>
            </div>
          </div>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
        <button type="button" className="btn-primary px-14! py-5! text-3xl" disabled={phase === "rolling" || !items.length} onClick={draw}>
          {!items.length ? "都抽完了" : view === "gift" ? "打開禮物盒" : view === "tube" ? "搖一搖" : "轉！"}
        </button>
      </div>
      {history.length > 0 && <p className="mt-2 text-center text-base text-muted">剛剛抽到：{history.slice(0, 10).map((h) => h.label).join("、")}</p>}
    </ToolFrame>
  );
}

/** 轉盤：抽中的那一格停在上方的指針 */
function Wheel({ items, winner, phase }: { items: Item[]; winner: number; phase: string }) {
  const [rot, setRot] = useState(0);
  const shown = useRef<Item[]>(items);
  if (phase !== "rolling" && phase !== "result") shown.current = items;
  const list = shown.current;
  const n = Math.max(1, list.length);
  const seg = 360 / n;
  useEffect(() => {
    if (phase !== "rolling" || winner < 0) return;
    const c = (winner + 0.5) * seg;
    setRot((r) => r + 360 * 6 + ((360 - c - (r % 360)) % 360 + 360) % 360);
    // 滴答聲：一開始快、慢慢變慢
    const timers: number[] = [];
    let t = 0, gap = 50;
    while (t < DUR.wheel - 300) { timers.push(window.setTimeout(() => tick(), t)); t += gap; gap *= 1.09; }
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, winner]);
  if (!list.length) return <Empty />;
  const R = 92;
  const font = n <= 8 ? 15 : n <= 16 ? 11 : n <= 24 ? 9 : 7.5;
  return (
    <svg viewBox="0 0 200 200" className="h-full w-full" role="img" aria-label="轉盤">
      <g style={{ transform: `rotate(${rot}deg)`, transformOrigin: "100px 104px", transition: phase === "rolling" ? `transform ${DUR.wheel}ms cubic-bezier(.15,.7,.15,1)` : "none" }}>
        {list.map((it, i) => {
          const a0 = (i * seg - 90) * Math.PI / 180, a1 = ((i + 1) * seg - 90) * Math.PI / 180;
          const mid = ((i + 0.5) * seg);
          const d = n === 1 ? `M100 104 m-${R} 0 a${R} ${R} 0 1 0 ${2 * R} 0 a${R} ${R} 0 1 0 -${2 * R} 0`
            : `M100 104 L${100 + R * Math.cos(a0)} ${104 + R * Math.sin(a0)} A${R} ${R} 0 ${seg > 180 ? 1 : 0} 1 ${100 + R * Math.cos(a1)} ${104 + R * Math.sin(a1)} Z`;
          return (
            <g key={it.key}>
              <path d={d} fill={COLORS[i % COLORS.length]} stroke={INK} strokeWidth={1.2} />
              <text x={100} y={104 - R * 0.78} textAnchor="middle" dominantBaseline="middle" fontSize={font} fontWeight={900} fill={INK}
                transform={`rotate(${mid} 100 104)`}>{it.label.replace("第", "").replace("組", n <= 10 ? "組" : "")}</text>
            </g>
          );
        })}
      </g>
      <circle cx={100} cy={104} r={13} fill={C.cream} stroke={INK} strokeWidth={2.5} />
      <g transform="translate(100 104)"><circle cx={-4} cy={-1} r={1.4} fill={INK} /><circle cx={4} cy={-1} r={1.4} fill={INK} /><path d="M-3 3 Q0 5.5 3 3" stroke={INK} strokeWidth={1.4} fill="none" strokeLinecap="round" /></g>
      <path d="M100 18 L92 2 H108 Z" fill={C.rose} stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
    </svg>
  );
}

/** 抽籤筒：搖一搖，抽中的籤跳出來 */
function Tube({ phase, label }: { phase: string; label?: string }) {
  useEffect(() => {
    if (phase !== "rolling") return;
    const ids = Array.from({ length: 8 }, (_, i) => window.setTimeout(drum, i * 230));
    return () => ids.forEach(clearTimeout);
  }, [phase]);
  const sticks = [-26, -16, -6, 4, 14, 24];
  return (
    <svg viewBox="0 0 200 200" className="h-full w-full" role="img" aria-label="抽籤筒">
      <g className={phase === "rolling" ? "tool-shake-big" : ""} style={{ transformOrigin: "100px 170px" }}>
        {sticks.map((x, i) => <rect key={i} x={96 + x} y={34 + (i % 3) * 8} width={9} height={90} rx={3} fill={i % 2 ? C.goldSoft : C.cream} stroke={INK} strokeWidth={2} transform={`rotate(${x / 3} ${100 + x} 150)`} />)}
        {phase === "result" && <g className="tool-rise"><rect x={88} y={6} width={24} height={110} rx={5} fill={C.rose} stroke={INK} strokeWidth={2.5} /><text x={100} y={36} textAnchor="middle" fontSize={label && label.length > 2 ? 9 : 14} fontWeight={900} fill={INK}>{label}</text></g>}
        <path d="M58 90 H142 L134 186 Q100 194 66 186 Z" fill={C.sage} stroke={INK} strokeWidth={3.5} strokeLinejoin="round" />
        <ellipse cx={100} cy={90} rx={42} ry={9} fill={C.sageSoft} stroke={INK} strokeWidth={3} />
        <g transform="translate(100 140)"><circle cx={-10} cy={0} r={3.2} fill={INK} /><circle cx={10} cy={0} r={3.2} fill={INK} /><path d="M-7 8 Q0 14 7 8" stroke={INK} strokeWidth={2.6} fill="none" strokeLinecap="round" /></g>
        <circle cx={78} cy={150} r={5} fill={C.rose} opacity={0.8} /><circle cx={122} cy={150} r={5} fill={C.rose} opacity={0.8} />
      </g>
    </svg>
  );
}

/** 禮物盒：搖一搖、蓋子打開 */
function Gift({ phase }: { phase: string }) {
  useEffect(() => {
    if (phase !== "rolling") return;
    const ids = Array.from({ length: 5 }, (_, i) => window.setTimeout(drum, i * 260));
    return () => ids.forEach(clearTimeout);
  }, [phase]);
  const open = phase === "result";
  return (
    <svg viewBox="0 0 200 200" className="h-full w-full" role="img" aria-label="禮物盒">
      {open && Array.from({ length: 14 }, (_, i) => <circle key={i} className="tool-confetti" cx={100} cy={100} r={4} fill={COLORS[i % 4]} style={{ ["--dx" as string]: `${Math.cos(i) * 80}px`, ["--dy" as string]: `${-40 - (i % 5) * 18}px` }} />)}
      <g className={phase === "rolling" ? "tool-shake-big" : ""} style={{ transformOrigin: "100px 180px" }}>
        <rect x={44} y={92} width={112} height={90} rx={8} fill={C.rose} stroke={INK} strokeWidth={3.5} />
        <rect x={91} y={92} width={18} height={90} fill={C.gold} stroke={INK} strokeWidth={3} />
        <g transform="translate(100 140)"><circle cx={-24} cy={2} r={3.2} fill={INK} /><circle cx={24} cy={2} r={3.2} fill={INK} /><path d="M-30 12 Q-24 16 -18 12 M18 12 Q24 16 30 12" stroke={INK} strokeWidth={2.4} fill="none" strokeLinecap="round" /></g>
        <g style={{ transform: open ? "translate(60px,-70px) rotate(28deg)" : "none", transformOrigin: "100px 80px", transition: "transform .6s cubic-bezier(.2,1.4,.4,1)" }}>
          <rect x={36} y={70} width={128} height={26} rx={7} fill={C.roseSoft} stroke={INK} strokeWidth={3.5} />
          <rect x={91} y={70} width={18} height={26} fill={C.gold} stroke={INK} strokeWidth={3} />
          <path d="M100 70 Q78 40 70 58 Q66 70 100 70 Q122 40 130 58 Q134 70 100 70 Z" fill={C.gold} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
        </g>
      </g>
    </svg>
  );
}

const Empty = () => <div className="grid h-full place-items-center text-2xl font-bold text-muted">都抽完了，按「重新開始」全部放回</div>;
