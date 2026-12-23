import { useEffect, useMemo, useRef, useState } from "react";
import { MiniGift, MiniTube, MiniWheel } from "./MiniIcons";
import { C, INK } from "../../shared/NavIcons";
import { GROUP_LABEL, drawGroups, drawPool, pad2, pickRandom, type PoolStudent } from "./logic/tools";
import { drum, fanfare, tick, unlock } from "./sound";
import { FullBox, HideInFull, Segmented, ToolFrame } from "./ToolFrame";
import { LotteryIcon } from "./ToolIcons";
import { useToolsClass } from "./useToolsClass";
import { morningToday } from "../checkin/morningApi";
import { usePersisted } from "./usePersisted";
import { EMPTY_VIEW, leaveToday, useLotteryState, viewOf, type ViewState } from "./lotteryApi";

type View = "wheel" | "tube" | "gift";
type Target = "class" | "group";
type Item = { key: string; label: string; sub: string };
type Result = { label: string; sub: string; group?: number };
const COLORS = [C.rose, C.gold, C.sage, C.blue, C.roseSoft, C.goldSoft, C.sageSoft, C.blueSoft];
/** 自動停的時間（老師回饋 2026-12-21：轉太久 → 3 秒內自動停，轉的時候可以按「停！」） */
const DUR = { wheel: 3000, tube: 2000, gift: 1500 } as const;
const COOLDOWN_MS = 1000;


/**
 * 抽籤（2026-12-20 老師需求）：直接從班級名單抽座號；可以排除已抽過、請假（轉出的學生本來就不在名單）。
 * 畫面：轉盤（全班／組別）、抽籤筒（全班／組別）、打開禮物盒（全班）。組別用座位表的組別。
 * 名單設定可以手動把學生設成：請假（今天）、已抽過、不抽（這兩種按「重新開始」都會放回）。
 * 轉盤、抽籤筒、禮物盒三種畫面各自記「已抽過」「不抽」「剛剛抽到」（老師回饋 2026-12-20，互不影響），
 * 存在資料庫、所有裝置同步，保留到按「重新開始」（只清空目前這一種畫面）；「請假」三種共用，只算今天，隔天自動清空。
 * 3 秒內自動停，轉的時候可以按「停！」立即揭曉；關掉結果後 1 秒內不能再抽（防誤觸）。
 * 抽到的結果：抽籤筒是一支籤、禮物盒是一個禮物，上面寫座號和名字；轉盤的結果放在轉盤旁邊，不蓋住轉盤。
 * 全螢幕時只留下抽籤的圖案與按鈕，設定列收起來。
 */
export function Lottery() {
  const data = useToolsClass();
  // 切到其他畫面再回來都會維持原狀（抽過的名單、設定、最後抽到的結果），只有按「重新開始」才清空
  const [view, setView] = usePersisted<View>("mumu.tools.lottery.view", "wheel");
  const [target, setTarget] = usePersisted<Target>("mumu.tools.lottery.target", "class");
  const [noRepeat, setNoRepeat] = usePersisted("mumu.tools.lottery.noRepeat", true);
  // 名單狀態存在資料庫、所有裝置同步（lotteryApi）：請假三種共用、只算今天；其他每種畫面各自一份，保留到「重新開始」
  const today = morningToday();
  const sync = useLotteryState(data.classId);
  const vs = viewOf(sync.state, view);
  const drawn = useMemo(() => new Set(vs.drawn), [vs.drawn]);
  const drawnGroups = useMemo(() => new Set(vs.groups), [vs.groups]);
  const skipList = vs.skip;
  const history = vs.history;
  const setVS = (f: (v: ViewState) => ViewState, v: View = view) =>
    sync.update((st) => ({ ...st, views: { ...st.views, [v]: f(viewOf(st, v)) } }));
  const setDrawn = (f: (d: Set<string>) => Set<string>) => setVS((x) => ({ ...x, drawn: [...f(new Set(x.drawn))] }));
  const setSkipList = (f: (l: string[]) => string[]) => setVS((x) => ({ ...x, skip: f(x.skip) }));
  const syncedLeave = leaveToday(sync.state, today);
  const leave = syncedLeave ? new Set(syncedLeave) : null;
  const setLeave = (f: () => Set<string>) => sync.update((st) => ({ ...st, leave: { date: today, ids: [...f()] } }));
  // 畫面上的結果：抽到時先在這台顯示，同時存進資料庫（換畫面、重新打開都還在）
  const [phase, setPhase] = useState<"idle" | "rolling" | "result">("idle");
  const [result, setResultState] = useState<Result | null>(null);
  const setResult = (r: Result | null) => { setResultState(r); setVS((x) => ({ ...x, result: r })); };
  const [winnerIdx, setWinnerIdx] = useState(-1);
  // 第一次讀到資料庫時，顯示這個畫面上次的結果
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || !sync.loaded) return;
    restored.current = true;
    if (vs.result) { setResultState(vs.result); setPhase("result"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sync.loaded]);
  const [showSettings, setShowSettings] = useState(false);
  const [mark, setMark] = useState<"leave" | "drawn" | "skip">("leave");
  const todayLeaveSet = leave ?? data.todayLeave;
  // 抽籤時排除：請假＋不抽
  const leaveSet = useMemo(() => new Set([...todayLeaveSet, ...skipList]), [todayLeaveSet, skipList]);
  const hasGroups = data.pool.some((s) => s.group !== null);
  const t: Target = view === "gift" || !hasGroups ? "class" : target;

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
  // 轉的時候按「停！」：馬上揭曉（自動也會在 DUR 後停）
  const finish = useRef<(() => void) | null>(null);
  const draw = () => {
    if (phase === "rolling" || !items.length || Date.now() < cooldownUntil) return;
    unlock();
    const idx = Math.floor(Math.random() * items.length);
    const it = items[idx];
    setWinnerIdx(idx); setPhase("rolling"); setResultState(null);
    const v = view;
    const done = () => {
      if (finish.current !== done) return;
      finish.current = null;
      pending.current.forEach(clearTimeout); pending.current = [];
      const r: Result = t === "class" ? { label: it.label, sub: it.sub } : { label: it.label, sub: it.sub, group: Number(it.key.slice(1)) };
      setResultState(r); setPhase("result"); fanfare();
      setVS((x) => ({
        ...x, result: r, history: [r, ...x.history].slice(0, 30),
        drawn: t === "class" ? [...new Set([...x.drawn, it.key])] : x.drawn,
        groups: t === "class" ? x.groups : [...new Set([...x.groups, Number(it.key.slice(1))])],
      }), v);
    };
    finish.current = done;
    later(done, DUR[view]);
  };
  const stopNow = () => finish.current?.();
  // 防誤觸：關掉結果後 1 秒內不能再抽（老師回饋 2026-12-22）
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [, setTick] = useState(0);
  const closeResult = () => {
    setPhase("idle"); setResult(null);
    const until = Date.now() + COOLDOWN_MS; setCooldownUntil(until);
    window.setTimeout(() => setTick((n) => n + 1), COOLDOWN_MS + 20);
  };
  const cooling = Date.now() < cooldownUntil;

  /** 抽到一組之後，再從這組抽一個人 */
  const drawFromGroup = (g: number) => {
    const pool = drawPool(data.pool, noRepeat ? drawn : none, leaveSet, g);
    const s = pickRandom<PoolStudent>(pool);
    if (!s) return;
    drum(); later(drum, 180); later(drum, 360);
    later(() => {
      const r = { label: pad2(s.student_no), sub: `${GROUP_LABEL(g)}・${s.name_zh}` };
      setResultState(r); fanfare();
      setVS((x) => ({ ...x, result: r, history: [r, ...x.history].slice(0, 30), drawn: [...new Set([...x.drawn, s.id])] }));
    }, 600);
  };

  // 重新開始：只清空目前這一種畫面的已抽過、不抽、剛剛抽到（請假不動）
  const resetDrawn = () => {
    pending.current.forEach(clearTimeout); pending.current = []; finish.current = null;
    setResultState(null); setPhase("idle"); setWinnerIdx(-1);
    setVS(() => ({ ...EMPTY_VIEW }));
  };
  const toggle = <T,>(set: Set<T>, v: T) => { const n = new Set(set); if (n.has(v)) n.delete(v); else n.add(v); return n; };
  /** 點名字：依上面選的「設定成」切換（同一個人只會有一種狀態） */
  const tapStudent = (id: string) => {
    const was = statusOf(id);
    if (todayLeaveSet.has(id)) setLeave(() => toggle(todayLeaveSet, id));
    if (drawn.has(id)) setDrawn((d) => toggle(d, id));
    if (skipList.includes(id)) setSkipList((l) => l.filter((x) => x !== id));
    if (was === mark) return;
    if (mark === "leave") setLeave(() => new Set(todayLeaveSet).add(id));
    if (mark === "drawn") setDrawn((d) => new Set(d).add(id));
    if (mark === "skip") setSkipList((l) => [...l.filter((x) => x !== id), id]);
  };
  const statusOf = (id: string): "leave" | "drawn" | "skip" | null =>
    skipList.includes(id) ? "skip" : todayLeaveSet.has(id) ? "leave" : drawn.has(id) ? "drawn" : null;
  const STATUS = { leave: { label: "請假", cls: "border-late-line bg-late-soft text-late-ink" }, drawn: { label: "已抽過", cls: "border-sage bg-sage text-white" }, skip: { label: "不抽", cls: "border-ink bg-ink text-white" } } as const;

  return (
    <ToolFrame title="抽籤" icon={<LotteryIcon size={34} />}
      actions={<>
        <button type="button" className="chip px-3! py-2!" disabled={!drawn.size && !drawnGroups.size && !history.length && !skipList.length} onClick={resetDrawn}>重新開始</button>
        <HideInFull><button type="button" className={`${showSettings ? "chip-on" : "chip"} px-3! py-2!`} onClick={() => setShowSettings(!showSettings)}>名單設定</button></HideInFull>
      </>}>
      <HideInFull><div className="flex flex-wrap items-center gap-3">
        <Segmented label="畫面" value={view} onChange={(v) => {
          // 換畫面：停掉還在轉的；新畫面顯示它自己上次抽到的結果
          pending.current.forEach(clearTimeout); pending.current = []; finish.current = null;
          const r = viewOf(sync.state, v).result;
          setView(v); setResultState(r); setPhase(r ? "result" : "idle"); setWinnerIdx(-1);
        }}
          options={[{ value: "wheel", label: "轉盤", icon: <MiniWheel /> }, { value: "tube", label: "抽籤筒", icon: <MiniTube /> }, { value: "gift", label: "禮物盒", icon: <MiniGift /> }]} />
        {view !== "gift" && (hasGroups
          ? <Segmented label="抽誰" value={target} onChange={(v) => { setTarget(v); setPhase("idle"); setResult(null); }} options={[{ value: "class", label: "全班抽一人" }, { value: "group", label: "抽一組" }]} />
          : <span className="text-sm text-muted">座位表還沒有排，暫時只能全班抽</span>)}
        <Segmented label="重複" value={noRepeat ? "no" : "yes"} onChange={(v) => setNoRepeat(v === "no")} options={[{ value: "no", label: "不重複抽" }, { value: "yes", label: "可重複抽" }]} />
        <span className="text-sm font-bold text-muted">{noRepeat ? `還有 ${items.length} ${t === "class" ? "人" : "組"}可以抽` : `${items.length} ${t === "class" ? "人" : "組"}都可以抽`}</span>
      </div></HideInFull>

      <HideInFull>{showSettings && (
        <div className="card mt-3 space-y-3 p-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-black">點名字設定成：</h3>
              <Segmented label="設定成" value={mark} onChange={setMark}
                options={[{ value: "leave", label: "請假" }, { value: "drawn", label: "已抽過" }, { value: "skip", label: "不抽" }]} />
            </div>
            <p className="mt-1 text-sm text-muted">
              {mark === "leave" ? "今天請假，不抽（三種畫面共用，隔天自動清空）；早上打卡台登記請假的會自動帶入"
                : mark === "drawn" ? "當作已經抽過（「不重複抽」時不會再抽到）；按「重新開始」會放回"
                : "不抽，換天也保留；按「重新開始」會放回"}。再點一次就取消。所有裝置同步；轉出的學生不在名單。
            </p>
            <div className="mt-2 flex flex-wrap gap-1">
              {data.pool.map((s) => {
                const st = statusOf(s.id);
                return (
                  <button key={s.id} type="button" aria-pressed={st !== null}
                    className={`rounded-full border px-3 py-1.5 text-sm font-bold whitespace-nowrap tabular-nums ${st ? STATUS[st].cls : "border-line bg-sheet"}`}
                    onClick={() => tapStudent(s.id)}>
                    {pad2(s.student_no)} {s.name_zh}{st && <span className="ml-1 text-xs">・{STATUS[st].label}</span>}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-black">已抽過：</h3>
            <span className="text-sm">{[...drawn].map((id) => data.pool.find((s) => s.id === id)).filter(Boolean).map((s) => pad2(s!.student_no)).join("、") || "（還沒有）"}</span>
            {drawnGroups.size > 0 && <span className="text-sm">組：{[...drawnGroups].sort().map(GROUP_LABEL).join("、")}</span>}
            <button type="button" className="btn ml-auto" onClick={resetDrawn}>重新開始（已抽過、不抽的全部放回）</button>
          </div>
        </div>
      )}</HideInFull>

      <div className={`relative mt-3 flex flex-1 flex-col items-center justify-center gap-6 ${view === "wheel" ? "@3xl:flex-row" : ""}`}>
        <FullBox full="aspect-square w-full max-w-[min(78vh,960px)]" normal="aspect-square w-full max-w-[min(60vh,580px)]">
          {view === "wheel" && <Wheel items={items} winner={winnerIdx} phase={phase} />}
          {view === "tube" && <Tube phase={phase} label={result?.label} />}
          {view === "gift" && <Gift phase={phase} />}
        </FullBox>
        {/* 轉盤：結果放在旁邊（窄的畫面放在下面），不蓋住轉盤；寬的畫面先留好位置，轉盤不會跳動 */}
        {view === "wheel" && (
          <div className="flex w-full max-w-sm flex-col items-center justify-center @3xl:w-72 @3xl:self-stretch" role="status">
            {result && phase === "result" ? (
              <div className="card tool-pop flex w-full flex-col items-center gap-2 border-4 border-gold-soft px-6 py-6 shadow-xl">
                <div className="text-lg font-black text-muted">抽到</div>
                <div className="font-black leading-none tabular-nums text-ink" style={{ fontSize: "clamp(72px, 12cqi, 150px)" }}>{result.label}</div>
                <div className="text-center text-3xl font-black text-muted">{result.sub}</div>
                <ResultButtons result={result} onGroup={drawFromGroup} onClose={closeResult} />
              </div>
            ) : <div className="hidden text-center text-lg font-bold text-muted @3xl:block">{phase === "rolling" ? "轉呀轉…" : "按「轉！」開始"}</div>}
          </div>
        )}
        {view !== "wheel" && result && phase === "result" && (
          <div className="absolute inset-0 z-10 grid place-items-center bg-paper/70 backdrop-blur-[2px]" role="status" style={view === "gift" ? { animation: "tool-pop .45s .7s both" } : undefined}>
            <div className="flex flex-col items-center gap-4">
              {view === "tube" ? <StickResult result={result} /> : <GiftResult result={result} />}
              <ResultButtons result={result} onGroup={drawFromGroup} onClose={closeResult} />
            </div>
          </div>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
        {phase === "rolling" ? (
          <button type="button" className="btn-primary bg-rose-ink px-14! py-5! text-3xl" onClick={stopNow}>停！</button>
        ) : (
          <button type="button" className="btn-primary px-14! py-5! text-3xl" disabled={!items.length || cooling} onClick={draw}>
            {!items.length ? "都抽完了" : cooling ? "準備中…" : view === "gift" ? "打開禮物盒" : view === "tube" ? "搖一搖" : "轉！"}
          </button>
        )}
      </div>
      {history.length > 0 && <p className="mt-2 text-center text-base text-muted">剛剛抽到：{history.slice(0, 10).map((h) => h.label).join("、")}</p>}
    </ToolFrame>
  );
}

function ResultButtons({ result, onGroup, onClose }: { result: Result; onGroup: (g: number) => void; onClose: () => void }) {
  return (
    <div className="mt-2 flex flex-wrap justify-center gap-3">
      {result.group !== undefined && <button type="button" className="btn-primary px-6! py-3! text-xl" onClick={() => onGroup(result.group!)}>從{GROUP_LABEL(result.group)}抽一人</button>}
      <button type="button" className="btn px-6! py-3! text-xl" onClick={onClose}>關閉</button>
    </div>
  );
}

/** 短的名字直寫在籤上；組員座號這種長的就橫寫 */
const vertical = (t: string) => t.length <= 6 && !/[\s・]/.test(t);

/** 抽籤筒抽到的：一支籤，上面寫座號和名字 */
function StickResult({ result }: { result: Result }) {
  const [group, name] = result.sub.includes("・") ? result.sub.split("・") : [null, result.sub];
  return (
    <div className="tool-pop relative flex flex-col items-center rounded-[999px_999px_28px_28px] border-[5px] px-5 pt-5 pb-8 shadow-xl"
      style={{ background: `linear-gradient(${C.rose}, ${C.roseSoft})`, borderColor: INK, width: "clamp(120px, 15cqi, 180px)", minHeight: "min(48vh, 40cqi, 460px)" }}
      aria-label={`抽到 ${result.label} ${result.sub}`}>
      <div className="mb-4 h-5 w-5 rounded-full border-4" style={{ borderColor: INK, background: C.gold }} />
      <div className="font-black leading-none tabular-nums" style={{ color: INK, fontSize: result.label.length > 2 ? "clamp(34px, 5cqi, 56px)" : "clamp(56px, 8.4cqi, 96px)" }}>{result.label}</div>
      {group && <div className="mt-2 text-xl font-black" style={{ color: INK }}>{group}</div>}
      <div className={`mt-4 text-center font-black ${vertical(name) ? "" : "text-2xl"}`}
        style={{ color: INK, ...(vertical(name) ? { writingMode: "vertical-rl", letterSpacing: ".12em", fontSize: "clamp(34px, 5.4cqi, 64px)" } : {}) }}>{name}</div>
    </div>
  );
}

/** 禮物盒抽到的：一個禮物，上面寫座號和名字 */
function GiftResult({ result }: { result: Result }) {
  return (
    <div className="tool-pop flex flex-col items-center" style={{ width: "min(clamp(240px, 32cqi, 420px), 56vh)" }} aria-label={`抽到 ${result.label} ${result.sub}`}>
      <svg viewBox="0 0 120 40" className="-mb-1 w-1/2" aria-hidden="true">
        <path d="M60 38 Q30 -6 18 18 Q12 34 60 38 Q90 -6 102 18 Q108 34 60 38 Z" fill={C.gold} stroke={INK} strokeWidth={4} strokeLinejoin="round" />
        <circle cx={60} cy={36} r={6} fill={C.gold} stroke={INK} strokeWidth={4} />
      </svg>
      <div className="relative h-14 w-full rounded-xl border-[5px]" style={{ background: C.roseSoft, borderColor: INK }}>
        <div className="absolute inset-y-0 left-1/2 w-[14%] -translate-x-1/2 border-x-[5px]" style={{ background: C.gold, borderColor: INK }} />
      </div>
      <div className="relative -mt-1 flex w-[92%] flex-col items-center rounded-b-2xl border-[5px] px-4 py-6 shadow-xl" style={{ background: C.rose, borderColor: INK }}>
        <div className="absolute inset-y-0 left-1/2 w-[15%] -translate-x-1/2 border-x-[5px]" style={{ background: C.gold, borderColor: INK }} />
        <div className="relative flex flex-col items-center rounded-2xl border-4 px-8 py-4" style={{ background: C.cream, borderColor: INK }}>
          <div className="font-black leading-none tabular-nums" style={{ color: INK, fontSize: "clamp(64px, 10cqi, 120px)" }}>{result.label}</div>
          <div className="mt-1 text-center text-4xl font-black" style={{ color: INK }}>{result.sub}</div>
        </div>
      </div>
    </div>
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
