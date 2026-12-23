import { useEffect, useMemo, useRef, useState } from "react";
import { MiniParty } from "./MiniIcons";
import { useClassData } from "../../lib/classData";
import { GROUP_LABEL, buzzResult, pad2 } from "./logic/tools";
import { BEEP_MS, beep, buzz, chime, fanfare, tick, unlock } from "./sound";
import { Segmented, ToolFrame } from "./ToolFrame";
import { BuzzerIcon } from "./ToolIcons";
import { useToolsClass } from "./useToolsClass";
import { joinUrl, onlineSeats, useRoomHost } from "./roomApi";
import type { BuzzRoomState } from "./roomTypes";
import { QrCode } from "./QrCode";
import { usePersisted } from "./usePersisted";

type Mode = "ipad" | "devices" | "teacher";
type Who = "group" | "class";
type Contestant = { key: string; label: string; sub: string };
/** 3、2、1 三聲「逼」，第三聲結束的瞬間開放搶（老師需求） */
const GO_DELAY = 2000 + BEEP_MS;
type LogEntry = { round: number; at: number; mode: Mode; who: Who; order: string[]; fouls: string[] };
const GROUP_TONES = ["bg-rose", "bg-gold-soft", "bg-sage-soft", "bg-[#e3ecec]", "bg-late-soft", "bg-[#efe6f2]", "bg-rose", "bg-gold-soft", "bg-sage-soft", "bg-[#e3ecec]"];

/**
 * 搶答器（老師需求）：只排出先後順序，不加分。三種玩法：
 * - 學生到 iPad 搶按：分組搶（每組一個大按鈕）或全班搶（每人一個座號鈕）。
 * - 學生用自己的平板：學生掃 QR code 加入、選座號，在自己的平板上搶（一生一平板）。順序以伺服器收到的時間為準。
 * - 老師按順序記錄：學生舉手，老師依先後點組別或座號。
 * 「準備」時先按算犯規（這題不能搶）；開始之後依序排名。
 */
export function Buzzer() {
  const { cls } = useClassData();
  const data = useToolsClass();
  // 全部記住（老師切到電子書等其他畫面再回來、iPad 重新載入頁面都不會重來），只有按「開始／下一題」才換題
  type Saved = { mode: Mode; who: Who; phase: "idle" | "ready" | "go"; round: number; goAt: number | null; order: string[]; fouls: string[] };
  const [saved, setSaved] = usePersisted<Saved>(`mumu.tools.buzzer.${cls.id}`, { mode: "ipad", who: "group", phase: "idle", round: 0, goAt: null, order: [], fouls: [] }, "local");
  // 搶答紀錄：每一題的先後順序（老師需求：依次序記錄下來），按「清除紀錄」才清空
  const [log, setLog] = usePersisted<LogEntry[]>(`mumu.tools.buzzer.log.${cls.id}`, [], "local");
  const [showLog, setShowLog] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const { mode, who, round, goAt } = saved;
  const localOrder = saved.order, localFouls = saved.fouls;
  const patch = (x: Partial<Saved>) => setSaved((v) => ({ ...v, ...x }));
  const [, setClock] = useState(0);
  const host = useRoomHost<BuzzRoomState>(cls.id, "buzz", mode === "devices", saved.phase !== "idle");
  // 「準備」到時間就變成「搶！」（學生平板用伺服器時間；iPad 搶按用這台的時間）
  const clockNow = () => (mode === "devices" ? host.serverNow() : Date.now());
  const phase: Saved["phase"] = saved.phase === "ready" && goAt !== null && clockNow() >= goAt ? "go" : saved.phase;
  // 倒數數字：3 → 2 → 1，每換一個數字「逼」一聲；第三聲結束就開放搶
  const left = saved.phase === "ready" && goAt !== null ? goAt - clockNow() : null;
  const digit = left === null || left <= 0 ? null : left > 1000 + BEEP_MS ? 3 : left > BEEP_MS ? 2 : 1;
  useEffect(() => {
    if (saved.phase !== "ready" && mode !== "devices") return;
    const id = window.setInterval(() => setClock((c) => c + 1), saved.phase === "ready" ? 40 : 2000);
    return () => window.clearInterval(id);
  }, [saved.phase, mode]);
  const prevDigit = useRef(digit);
  useEffect(() => { if (digit !== null && digit !== prevDigit.current) beep(digit === 1); prevDigit.current = digit; }, [digit]);
  const prevPhase = useRef(phase);
  useEffect(() => {
    if (prevPhase.current === "ready" && phase === "go") fanfare();
    prevPhase.current = phase;
  }, [phase, mode]);
  const live = useRef({ phase, order: localOrder, fouls: localFouls });
  live.current = { phase, order: localOrder, fouls: localFouls };

  const groupOf = useMemo(() => {
    const m: Record<number, number> = {};
    for (const s of data.pool) if (s.group !== null) m[s.student_no] = s.group;
    return m;
  }, [data.pool]);
  const groupNos = [...new Set(Object.values(groupOf))].sort((a, b) => a - b);
  const present = data.pool.filter((s) => !data.todayLeave.has(s.id));
  const seats = present.map((s) => s.student_no);
  const contestants: Contestant[] = who === "group"
    ? (groupNos.length ? groupNos : [1, 2, 3, 4, 5, 6]).map((g) => ({ key: `g${g}`, label: GROUP_LABEL(g), sub: data.pool.filter((s) => s.group === g).map((s) => pad2(s.student_no)).join(" ") }))
    : present.map((s) => ({ key: `n${s.student_no}`, label: pad2(s.student_no), sub: s.name_zh }));
  const byKey = new Map(contestants.map((c) => [c.key, c]));
  const keyOfSeat = (seat: number) => (who === "group" ? (groupOf[seat] ? `g${groupOf[seat]}` : null) : seats.includes(seat) ? `n${seat}` : null);

  // 學生平板：順序由伺服器時間算出
  const remote = mode === "devices" && saved.phase !== "idle" ? buzzResult(host.events, round, goAt, keyOfSeat) : { order: [], fouls: [] };
  const order = mode === "devices" ? remote.order : localOrder;
  const fouls = mode === "devices" ? remote.fouls : localFouls;
  // 這一題有人搶（或犯規）就寫進紀錄；同一題後面再搶的人會補上
  const logKey = `${round}|${order.join(",")}|${fouls.join(",")}`;
  useEffect(() => {
    if (round === 0 || (!order.length && !fouls.length)) return;
    setLog((l) => {
      const i = l.findIndex((e) => e.round === round);
      const entry: LogEntry = { round, at: i >= 0 ? l[i].at : Date.now(), mode, who, order, fouls };
      return i >= 0 ? l.map((e, j) => (j === i ? entry : e)) : [...l, entry].slice(-200);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logKey]);

  // 學生平板：自動開房間；狀態有變就更新給學生看
  const seatNames = Object.fromEntries(seats.filter((n) => data.seatNames[n]).map((n) => [n, data.seatNames[n]]));
  const roomState: BuzzRoomState = { who, phase: saved.phase === "idle" ? "idle" : "ready", round, seats, groupOf, go_at: goAt ?? undefined, order, fouls, names: seatNames };
  const roomJson = JSON.stringify(roomState);
  useEffect(() => { if (mode === "devices" && host.canOpen) void host.open(roomState); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [mode, host.canOpen]);
  // 接上已經開著的房間時（例如頁面被重新載入、換了一台 iPad），以房間裡的題目為準，不會把學生平板重設
  const adoptedRoom = useRef<string | null>(null);
  useEffect(() => {
    const r = host.room;
    if (mode !== "devices" || !r || adoptedRoom.current === r.id) return;
    adoptedRoom.current = r.id;
    const rs = r.state;
    if (rs && typeof rs.round === "number" && rs.round > round) {
      patch({ round: rs.round, who: rs.who ?? who, phase: rs.phase === "ready" ? "ready" : "idle", goAt: rs.go_at ?? null, order: [], fouls: [] });
      lastSent.current = JSON.stringify(rs);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, host.room?.id]);
  const lastSent = useRef("");
  useEffect(() => {
    if (mode !== "devices" || !host.room || adoptedRoom.current !== host.room.id || roomJson === lastSent.current) return;
    lastSent.current = roomJson;
    // 開始那一刻由 start() 送出（要伺服器決定開始時間），這裡只送其他變動
    if (saved.phase !== "ready" || goAt !== null) void host.setState(roomState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomJson, mode, host.room]);
  // 學生平板：第一個搶到時放音效（重新載入頁面時不重播）
  const firstRemote = remote.order[0];
  const heardFirst = useRef(firstRemote);
  useEffect(() => { if (firstRemote && firstRemote !== heardFirst.current) fanfare(); heardFirst.current = firstRemote; }, [firstRemote]);

  const newRound = () => patch({ order: [], fouls: [], phase: "idle", goAt: null });
  const start = async () => {
    unlock();
    const next = round + 1;
    if (mode === "teacher") { chime(); patch({ round: next, phase: "go", goAt: null, order: [], fouls: [] }); return; }
    const delay = GO_DELAY;
    if (mode === "devices") {
      patch({ round: next, phase: "ready", goAt: null, order: [], fouls: [] });
      const at = await host.setState({ ...roomState, phase: "ready", round: next, order: [], fouls: [], go_at: undefined }, delay);
      if (at === null) { patch({ phase: "idle" }); return; }
      patch({ goAt: at });
    } else {
      patch({ round: next, phase: "ready", goAt: Date.now() + delay, order: [], fouls: [] });
    }
  };
  const press = (key: string) => {
    const { phase: ph, order: o, fouls: f } = live.current;
    if (mode !== "teacher" && ph === "ready") {
      if (!f.includes(key)) { const nf = [...f, key]; live.current.fouls = nf; patch({ fouls: nf }); buzz(); }
      return;
    }
    if (ph !== "go" || f.includes(key) || o.includes(key)) return;
    const no = [...o, key]; live.current.order = no; patch({ order: no });
    if (no.length === 1) fanfare(); else tick(true);
  };

  const switchMode = (m: Mode) => patch({ mode: m, order: [], fouls: [], phase: "idle", goAt: null });
  const winner = order[0] ? byKey.get(order[0]) : undefined;
  const online = onlineSeats(host.events, host.serverNow());

  return (
    <ToolFrame title="搶答器" icon={<BuzzerIcon size={34} />}
      actions={<button type="button" className={`${showLog ? "chip-on" : "chip"} px-3! py-2!`} onClick={() => setShowLog(!showLog)}>搶答紀錄{log.length ? `（${log.length}）` : ""}</button>}>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented label="玩法" value={mode} onChange={switchMode} options={[{ value: "ipad", label: "學生到 iPad 搶按" }, { value: "devices", label: "學生用自己的平板" }, { value: "teacher", label: "老師按順序記錄" }]} />
        <Segmented label="誰來搶" value={who} onChange={(w) => patch({ who: w, order: [], fouls: [], phase: "idle", goAt: null })} options={[{ value: "group", label: "分組搶" }, { value: "class", label: mode === "teacher" ? "個人（座號）" : "全班搶" }]} />
        <div className="ml-auto flex gap-2">
          {phase === "idle" ? <button type="button" className="btn-primary px-10! py-3! text-2xl" disabled={mode === "devices" && !host.room} onClick={() => void start()}>開始</button>
            : <button type="button" className="btn px-8! py-3! text-2xl" onClick={newRound}>下一題</button>}
        </div>
      </div>

      {mode === "devices" && (
        <JoinPanel code={host.room?.code} status={host.status} online={online} onRenew={async () => { await host.close(); newRound(); }} />
      )}

      <div className={`mt-3 rounded-2xl p-3 text-center font-black ${phase === "ready" ? "bg-gold-soft" : phase === "go" ? (winner ? "bg-sage-soft" : "bg-rose") : "bg-paper"}`} aria-live="assertive"
        style={{ fontSize: "clamp(32px, 6.0cqi, 64px)" }}>
        {phase === "idle" ? (mode === "teacher" ? "按「開始」，學生舉手，老師依先後點選" : "按「開始」，聽到聲音再搶！")
          : winner ? <span className="tool-pop inline-flex items-center gap-2"><MiniParty size={40} />{winner.label}{who === "class" ? ` ${winner.sub}` : ""} 搶到了！</span>
          : phase === "ready" ? (digit !== null ? <span key={digit} className="tool-pop inline-block">{digit}<span className="ml-3 text-[0.45em] text-muted">（先按算犯規）</span></span> : "準備……")
          : mode === "teacher" ? "誰先舉手？" : "搶！"}
      </div>

      {order.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xl font-black">
          {order.map((k, i) => { const c = byKey.get(k); return c ? <span key={k} className={`rounded-xl px-3 py-1 ${i === 0 ? "bg-sage text-white" : "border border-line bg-sheet"}`}>第{i + 1}：{c.label}{who === "class" ? ` ${c.sub}` : ""}</span> : null; })}
          {mode === "teacher" && <button type="button" className="btn ml-auto px-4! py-2! text-lg" onClick={() => patch({ order: localOrder.slice(0, -1) })}>復原上一個</button>}
        </div>
      )}
      {fouls.length > 0 && <p className="mt-1 text-lg font-bold text-rose-ink">犯規（這題不能搶）：{fouls.map((k) => byKey.get(k)?.label).join("、")}</p>}

      {showLog && <BuzzLog log={log} byKey={byKey} onClear={() => setConfirmClear(true)} confirming={confirmClear}
        onConfirm={() => { setLog([]); setConfirmClear(false); }} onCancel={() => setConfirmClear(false)} />}

      {/* 分組：六組排成同一列、放在畫面下方，學生都按得到（老師需求）；全班：依座號排 */}
      {who === "group" && <div className="flex-1" />}
      <div className={`mt-3 grid gap-3 ${who === "group" ? "" : "flex-1 grid-cols-5 @xl:grid-cols-6 @4xl:grid-cols-8"}`}
        style={who === "group" ? { gridTemplateColumns: `repeat(${contestants.length}, minmax(0, 1fr))` } : undefined}>
        {contestants.map((c, i) => {
          const rank = order.indexOf(c.key);
          const foul = fouls.includes(c.key);
          const inner = (
            <>
              <span className={who === "group" ? "whitespace-nowrap text-[clamp(17px,3.6cqi,48px)] leading-tight" : "text-3xl tabular-nums"}>{c.label}</span>
              <span className={`${who === "group" ? "text-[clamp(12px,1.8cqi,20px)]" : "text-sm"} max-w-full truncate px-1 font-bold opacity-80`}>{foul ? "犯規" : rank >= 0 ? `第 ${rank + 1}` : c.sub}</span>
            </>
          );
          const cls2 = `relative flex touch-manipulation select-none flex-col items-center justify-center rounded-2xl border-4 font-black transition ${who === "group" ? (mode === "devices" ? "min-h-[12vh]" : "min-h-[min(30vh,260px)]") : "min-h-20"} ${
            rank === 0 ? "tool-pop border-sage bg-sage text-white" : rank > 0 ? "border-sage/50 bg-sage-soft" : foul ? "border-dashed border-rose-ink/60 bg-paper opacity-60" : `border-transparent ${who === "group" ? GROUP_TONES[i % GROUP_TONES.length] : "border-line bg-sheet"}`}`;
          return mode !== "devices"
            ? <button key={c.key} type="button" onPointerDown={(e) => { e.preventDefault(); press(c.key); }} className={`${cls2} active:scale-95`}>{inner}</button>
            : <div key={c.key} className={cls2}>{inner}</div>;
        })}
      </div>
    </ToolFrame>
  );
}

/** 學生平板加入用的 QR code 與上線名單（搶答器、討論雲共用） */
export function JoinPanel({ code, status, online, onRenew }: { code?: string; status: string; online: { seats: number[]; dup: number[]; count: number }; onRenew: () => void }) {
  if (!code) return <div className="card mt-3 p-4 text-lg font-bold text-muted">{status === "error" ? "開不了房間，請確認網路後重新整理" : "正在開房間……"}</div>;
  const url = joinUrl(code);
  return (
    <div className="card mt-3 flex flex-wrap items-center gap-5 p-4">
      <QrCode text={url} size={170} />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-xl font-black">學生用平板掃 QR code 加入，選自己的座號</p>
        <p className="text-lg">或打開 <b className="break-all">{url.replace(/^https?:\/\//, "")}</b></p>
        <p className="text-lg font-bold">房間代碼 <span className="font-black tracking-widest">{code}</span>
          <span className={`ml-3 text-base ${status === "online" ? "text-sage" : status === "error" ? "text-rose-ink" : "text-muted"}`}>{status === "online" ? "● 已開放" : status === "error" ? "● 連線不穩" : "● 連線中…"}</span></p>
        <p className="text-lg font-bold">已加入 {online.seats.length} 人{online.seats.length ? `：${online.seats.map(pad2).join(" ")}` : ""}</p>
        {online.dup.length > 0 && <p className="font-bold text-rose-ink">有兩台平板選了同一個座號：{online.dup.map(pad2).join("、")}，請學生重新選</p>}
        <button type="button" className="text-sm font-bold text-muted underline" onClick={onRenew}>關閉這個房間、換新的（舊的 QR code 失效）</button>
      </div>
    </div>
  );
}

/** 搶答紀錄：每一題的先後順序，新的在上面 */
function BuzzLog({ log, byKey, onClear, confirming, onConfirm, onCancel }: {
  log: LogEntry[]; byKey: Map<string, Contestant>; onClear: () => void; confirming: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  const label = (k: string) => { const c = byKey.get(k); if (!c) return k.startsWith("g") ? GROUP_LABEL(Number(k.slice(1))) : pad2(Number(k.slice(1))); return k.startsWith("n") ? `${c.label} ${c.sub}` : c.label; };
  const time = (t: number) => new Date(t).toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit", hour12: false });
  return (
    <div className="card mt-3 max-h-[40vh] overflow-auto p-3" role="region" aria-label="搶答紀錄">
      <div className="mb-2 flex items-center gap-2">
        <h3 className="text-lg font-black">搶答紀錄（{log.length} 題）</h3>
        {log.length > 0 && (confirming ? <span className="ml-auto flex items-center gap-2 text-sm font-bold">要清除全部紀錄嗎？<button type="button" className="btn px-3! py-1!" onClick={onCancel}>不要</button><button type="button" className="btn-primary bg-rose-ink px-3! py-1!" onClick={onConfirm}>確定清除</button></span>
          : <button type="button" className="ml-auto text-sm font-bold text-muted underline" onClick={onClear}>清除紀錄</button>)}
      </div>
      {log.length === 0 ? <p className="text-muted">還沒有紀錄。每一題有人搶答後，會自動依順序記在這裡。</p> : (
        <ol className="space-y-1.5">
          {[...log].reverse().map((e) => (
            <li key={e.round} className="rounded-lg bg-paper px-3 py-2">
              <span className="mr-2 font-black">第 {e.round} 題</span>
              <span className="mr-2 text-sm text-muted">{time(e.at)}・{e.who === "group" ? "分組" : "個人"}{e.mode === "devices" ? "・平板" : e.mode === "teacher" ? "・老師記錄" : ""}</span>
              <span className="font-bold">{e.order.map((k, i) => `${i + 1}. ${label(k)}`).join("　")}</span>
              {e.fouls.length > 0 && <span className="ml-2 text-sm font-bold text-rose-ink">犯規：{e.fouls.map(label).join("、")}</span>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
