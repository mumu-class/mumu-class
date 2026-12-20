import { useEffect, useMemo, useRef, useState } from "react";
import qrcode from "qrcode-generator";
import { GROUP_LABEL, pad2 } from "./logic/tools";
import { buzz, chime, fanfare, tick, unlock } from "./sound";
import { Segmented, ToolFrame } from "./ToolFrame";
import { BuzzerIcon } from "./ToolIcons";
import { useToolsClass } from "./useToolsClass";
import { joinUrl, keyOf, makeCode, useBuzzHost, type BuzzHello, type BuzzPress, type BuzzState } from "./buzzRoom";

type Mode = "ipad" | "devices" | "teacher";
type Who = "group" | "class";
type Contestant = { key: string; label: string; sub: string };
const GROUP_TONES = ["bg-rose", "bg-gold-soft", "bg-sage-soft", "bg-[#e3ecec]", "bg-late-soft", "bg-[#efe6f2]", "bg-rose", "bg-gold-soft", "bg-sage-soft", "bg-[#e3ecec]"];

/**
 * 搶答器（老師需求）：只排出先後順序，不加分。三種玩法：
 * - 學生到 iPad 搶按：分組搶（每組一個大按鈕）或全班搶（每人一個座號鈕）。
 * - 學生用自己的平板：老師開房間、學生掃 QR code 加入選座號，在自己的平板上搶（一生一平板）。
 * - 老師按順序記錄：學生舉手，老師依先後點組別或座號。
 * 「準備」時先按算犯規（這題不能搶）；「搶！」之後依序排名。
 */
export function Buzzer() {
  const data = useToolsClass();
  const [mode, setMode] = useState<Mode>("ipad");
  const [who, setWho] = useState<Who>("group");
  const [phase, setPhase] = useState<"idle" | "ready" | "go">("idle");
  const [round, setRound] = useState(0);
  const [order, setOrder] = useState<string[]>([]);
  const [fouls, setFouls] = useState<string[]>([]);
  const [code, setCode] = useState<string | null>(null);
  const [joined, setJoined] = useState<Record<string, { seat: number | null; at: number }>>({});
  const [, setClock] = useState(0);
  const timer = useRef<number | undefined>(undefined);
  const live = useRef({ phase, round, order, fouls });
  live.current = { phase, round, order, fouls };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => { if (mode !== "devices") return; const id = window.setInterval(() => setClock((c) => c + 1), 3000); return () => window.clearInterval(id); }, [mode]);

  const groupOf = useMemo(() => {
    const m: Record<number, number> = {};
    for (const s of data.pool) if (s.group !== null) m[s.student_no] = s.group;
    return m;
  }, [data.pool]);
  const groupNos = [...new Set(Object.values(groupOf))].sort((a, b) => a - b);
  const present = data.pool.filter((s) => !data.todayLeave.has(s.id));
  const contestants: Contestant[] = who === "group"
    ? (groupNos.length ? groupNos : [1, 2, 3, 4, 5, 6]).map((g) => ({ key: `g${g}`, label: GROUP_LABEL(g), sub: data.pool.filter((s) => s.group === g).map((s) => pad2(s.student_no)).join(" ") }))
    : present.map((s) => ({ key: `n${s.student_no}`, label: pad2(s.student_no), sub: s.name_zh }));
  const byKey = new Map(contestants.map((c) => [c.key, c]));

  const newRound = () => { window.clearTimeout(timer.current); setOrder([]); setFouls([]); setPhase("idle"); };
  const start = () => {
    unlock(); newRound(); setRound((r) => r + 1);
    if (mode === "teacher") { chime(); setPhase("go"); return; }
    setPhase("ready"); tick();
    timer.current = window.setTimeout(() => { setPhase("go"); fanfare(); }, 1500 + Math.random() * 2000);
  };
  const press = (key: string) => {
    const { phase: ph, order: o, fouls: f } = live.current;
    if (mode !== "teacher" && ph === "ready") {
      if (!f.includes(key)) { const nf = [...f, key]; live.current.fouls = nf; setFouls(nf); buzz(); }
      return;
    }
    if (ph !== "go" || f.includes(key) || o.includes(key)) return;
    const no = [...o, key]; live.current.order = no; setOrder(no);
    if (no.length === 1) fanfare(); else tick(true);
  };

  // 學生平板：收到按鈕（舊題目的按鈕不算；不在名單上的座號不算）
  const seatsOpen = present.map((s) => s.student_no);
  const onRemotePress = (p: BuzzPress) => {
    if (p.round !== live.current.round || !seatsOpen.includes(p.seat)) return;
    const k = keyOf(who, p.seat, groupOf);
    if (k) press(k);
  };
  const onHello = (h: BuzzHello) => setJoined((j) => ({ ...j, [h.device]: { seat: h.seat, at: Date.now() } }));
  const roomState: BuzzState = { v: 1, round, phase, who, seats: seatsOpen, groupOf, order, fouls };
  const link = useBuzzHost(mode === "devices" ? code : null, roomState, onRemotePress, onHello);
  const online = Object.values(joined).filter((j) => Date.now() - j.at < 12000);
  const onlineSeats = online.map((j) => j.seat).filter((n): n is number => n !== null);
  const dupSeats = [...new Set(onlineSeats.filter((n, i) => onlineSeats.indexOf(n) !== i))];

  const switchMode = (m: Mode) => {
    setMode(m); newRound();
    if (m === "devices" && !code) setCode(makeCode());
  };
  const winner = order[0] ? byKey.get(order[0]) : undefined;
  const showButtons = mode !== "devices";

  return (
    <ToolFrame title="搶答器" icon={<BuzzerIcon size={34} />}>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented label="玩法" value={mode} onChange={switchMode} options={[{ value: "ipad", label: "學生到 iPad 搶按" }, { value: "devices", label: "學生用自己的平板" }, { value: "teacher", label: "老師按順序記錄" }]} />
        <Segmented label="誰來搶" value={who} onChange={(w) => { setWho(w); newRound(); }} options={[{ value: "group", label: "分組搶" }, { value: "class", label: mode === "teacher" ? "個人（座號）" : "全班搶" }]} />
        <div className="ml-auto flex gap-2">
          {phase === "idle" ? <button type="button" className="btn-primary px-10! py-3! text-2xl" onClick={start}>開始</button>
            : <button type="button" className="btn px-8! py-3! text-2xl" onClick={newRound}>下一題</button>}
        </div>
      </div>

      {mode === "devices" && code && (
        <div className="card mt-3 flex flex-wrap items-center gap-5 p-4">
          <QrCode text={joinUrl(code)} size={170} />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-xl font-black">學生用平板掃 QR code 加入，選自己的座號</p>
            <p className="text-lg">或打開 <b className="break-all">{joinUrl(code).replace(/^https?:\/\//, "")}</b></p>
            <p className="text-lg font-bold">房間代碼 <span className="font-black tracking-widest">{code}</span>
              <span className={`ml-3 text-base ${link === "online" ? "text-sage" : link === "error" ? "text-rose-ink" : "text-muted"}`}>{link === "online" ? "● 已開放" : link === "error" ? "● 連線失敗，請重新整理" : "● 連線中…"}</span></p>
            <p className="text-lg font-bold">已加入 {new Set(onlineSeats).size} 人{onlineSeats.length ? `：${[...new Set(onlineSeats)].sort((a, b) => a - b).map(pad2).join(" ")}` : ""}</p>
            {dupSeats.length > 0 && <p className="font-bold text-rose-ink">有兩台平板選了同一個座號：{dupSeats.map(pad2).join("、")}，請請學生重新選</p>}
            <button type="button" className="text-sm font-bold text-muted underline" onClick={() => { setCode(makeCode()); setJoined({}); newRound(); }}>換一個新房間（舊的 QR code 失效）</button>
          </div>
        </div>
      )}

      <div className={`mt-3 rounded-2xl p-3 text-center font-black ${phase === "ready" ? "bg-gold-soft" : phase === "go" ? (winner ? "bg-sage-soft" : "bg-rose") : "bg-paper"}`} aria-live="assertive"
        style={{ fontSize: "clamp(32px, 5vw, 64px)" }}>
        {phase === "idle" ? (mode === "teacher" ? "按「開始」，學生舉手，老師依先後點選" : "按「開始」，聽到聲音再搶！")
          : phase === "ready" ? "準備……（先按算犯規）"
          : winner ? <span className="tool-pop inline-block">🎉 {winner.label}{who === "class" ? ` ${winner.sub}` : ""} 搶到了！</span>
          : mode === "teacher" ? "誰先舉手？" : "搶！"}
      </div>

      {order.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xl font-black">
          {order.map((k, i) => { const c = byKey.get(k); return c ? <span key={k} className={`rounded-xl px-3 py-1 ${i === 0 ? "bg-sage text-white" : "border border-line bg-sheet"}`}>第{i + 1}：{c.label}{who === "class" ? ` ${c.sub}` : ""}</span> : null; })}
          {mode === "teacher" && <button type="button" className="btn ml-auto px-4! py-2! text-lg" onClick={() => setOrder((o) => o.slice(0, -1))}>復原上一個</button>}
        </div>
      )}
      {fouls.length > 0 && <p className="mt-1 text-lg font-bold text-rose-ink">犯規（這題不能搶）：{fouls.map((k) => byKey.get(k)?.label).join("、")}</p>}

      <div className={`mt-3 grid flex-1 gap-3 ${who === "group" ? "grid-cols-2 md:grid-cols-3" : "grid-cols-5 sm:grid-cols-6 lg:grid-cols-8"}`}>
        {contestants.map((c, i) => {
          const rank = order.indexOf(c.key);
          const foul = fouls.includes(c.key);
          const inner = (
            <>
              <span className={who === "group" ? "text-5xl" : "text-3xl tabular-nums"}>{c.label}</span>
              <span className={`${who === "group" ? "text-xl" : "text-sm"} max-w-full truncate px-1 font-bold opacity-80`}>{foul ? "犯規" : rank >= 0 ? `第 ${rank + 1}` : c.sub}</span>
            </>
          );
          const cls = `relative flex touch-manipulation select-none flex-col items-center justify-center rounded-2xl border-4 font-black transition ${who === "group" ? (showButtons ? "min-h-[18vh]" : "min-h-[12vh]") : "min-h-20"} ${
            rank === 0 ? "tool-pop border-sage bg-sage text-white" : rank > 0 ? "border-sage/50 bg-sage-soft" : foul ? "border-dashed border-rose-ink/60 bg-paper opacity-60" : `border-transparent ${who === "group" ? GROUP_TONES[i % GROUP_TONES.length] : "border-line bg-sheet"}`}`;
          return showButtons
            ? <button key={c.key} type="button" onPointerDown={(e) => { e.preventDefault(); press(c.key); }} className={`${cls} active:scale-95`}>{inner}</button>
            : <div key={c.key} className={cls}>{inner}</div>;
        })}
      </div>
    </ToolFrame>
  );
}

function QrCode({ text, size }: { text: string; size: number }) {
  const path = useMemo(() => {
    const q = qrcode(0, "M"); q.addData(text); q.make();
    const n = q.getModuleCount();
    let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    return { d, n };
  }, [text]);
  return (
    <svg viewBox={`-2 -2 ${path.n + 4} ${path.n + 4}`} width={size} height={size} className="shrink-0 rounded-xl bg-white" role="img" aria-label="加入搶答的 QR code" shapeRendering="crispEdges">
      <path d={path.d} fill="#2f332f" />
    </svg>
  );
}
