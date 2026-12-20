import { useEffect, useRef, useState } from "react";
import { GROUP_LABEL, pad2 } from "./logic/tools";
import { buzz, chime, fanfare, tick, unlock } from "./sound";
import { Segmented, ToolFrame } from "./ToolFrame";
import { BuzzerIcon } from "./ToolIcons";
import { useToolsClass } from "./useToolsClass";

type Mode = "ipad" | "teacher";
type Who = "group" | "class";
type Contestant = { key: string; label: string; sub: string };
const GROUP_TONES = ["bg-rose", "bg-gold-soft", "bg-sage-soft", "bg-[#e3ecec]", "bg-late-soft", "bg-[#efe6f2]", "bg-rose", "bg-gold-soft", "bg-sage-soft", "bg-[#e3ecec]"];

/**
 * 搶答器（2026-12-20 老師需求，兩種都要）：
 * - 學生到 iPad 上搶按：分組搶（每組一個大按鈕）或全班搶（每人一個座號鈕）。老師按開始，「準備」時先按算犯規；
 *   「搶！」之後最先按到的亮起來並有音效，後面的依序列出。
 * - 老師記錄：學生舉手，老師依先後點組別或座號，畫面顯示順位。
 */
export function Buzzer() {
  const data = useToolsClass();
  const [mode, setMode] = useState<Mode>("ipad");
  const [who, setWho] = useState<Who>("group");
  const [phase, setPhase] = useState<"idle" | "ready" | "go">("idle");
  const [order, setOrder] = useState<string[]>([]);
  const [fouls, setFouls] = useState<string[]>([]);
  const [scores, setScores] = useState<Record<string, number>>({});
  const timer = useRef<number | undefined>(undefined);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const groupNos = [...new Set(data.pool.map((s) => s.group).filter((g): g is number => g !== null))].sort((a, b) => a - b);
  const contestants: Contestant[] = who === "group"
    ? (groupNos.length ? groupNos : [1, 2, 3, 4, 5, 6]).map((g) => ({ key: `g${g}`, label: GROUP_LABEL(g), sub: data.pool.filter((s) => s.group === g).map((s) => pad2(s.student_no)).join(" ") }))
    : data.pool.filter((s) => !data.todayLeave.has(s.id)).map((s) => ({ key: s.id, label: pad2(s.student_no), sub: s.name_zh }));
  const byKey = new Map(contestants.map((c) => [c.key, c]));

  const newRound = () => { window.clearTimeout(timer.current); setOrder([]); setFouls([]); setPhase("idle"); };
  const start = () => {
    unlock(); newRound();
    if (mode === "teacher") { chime(); setPhase("go"); return; }
    setPhase("ready"); tick();
    timer.current = window.setTimeout(() => { setPhase("go"); fanfare(); }, 1500 + Math.random() * 2000);
  };
  const press = (key: string) => {
    const ph = phaseRef.current;
    if (mode === "ipad" && ph === "ready") {
      if (!fouls.includes(key)) { setFouls((f) => [...f, key]); buzz(); }
      return;
    }
    if (ph !== "go" || fouls.includes(key)) return;
    setOrder((o) => {
      if (o.includes(key)) return o;
      if (o.length === 0) fanfare(); else tick(true);
      return [...o, key];
    });
  };
  const addScore = (key: string, d: number) => setScores((s) => ({ ...s, [key]: Math.max(0, (s[key] ?? 0) + d) }));
  const winner = order[0] ? byKey.get(order[0]) : undefined;

  return (
    <ToolFrame title="搶答器" icon={<BuzzerIcon size={34} />}>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented label="玩法" value={mode} onChange={(m) => { setMode(m); newRound(); }} options={[{ value: "ipad", label: "學生到 iPad 搶按" }, { value: "teacher", label: "老師按順序記錄" }]} />
        <Segmented label="誰來搶" value={who} onChange={(w) => { setWho(w); newRound(); }} options={[{ value: "group", label: "分組搶" }, { value: "class", label: mode === "ipad" ? "全班搶" : "個人（座號）" }]} />
        <div className="ml-auto flex gap-2">
          {phase === "idle" ? <button type="button" className="btn-primary px-10! py-3! text-2xl" onClick={start}>開始</button>
            : <button type="button" className="btn px-8! py-3! text-2xl" onClick={newRound}>下一題</button>}
        </div>
      </div>

      <div className={`mt-3 rounded-2xl p-3 text-center font-black ${phase === "ready" ? "bg-gold-soft" : phase === "go" ? (winner ? "bg-sage-soft" : "bg-rose") : "bg-paper"}`} aria-live="assertive"
        style={{ fontSize: "clamp(32px, 5vw, 64px)" }}>
        {phase === "idle" ? (mode === "ipad" ? "按「開始」，聽到聲音再搶！" : "按「開始」，學生舉手，老師依先後點選")
          : phase === "ready" ? "準備……（先按算犯規）"
          : winner ? <span className="tool-pop inline-block">🎉 {winner.label}{who === "class" ? ` ${winner.sub}` : ""} 搶到了！</span>
          : mode === "ipad" ? "搶！" : "誰先舉手？"}
      </div>

      {order.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xl font-black">
          {order.map((k, i) => { const c = byKey.get(k); return c ? <span key={k} className={`rounded-xl px-3 py-1 ${i === 0 ? "bg-sage text-white" : "bg-sheet border border-line"}`}>第{i + 1}：{c.label}{who === "class" ? ` ${c.sub}` : ""}</span> : null; })}
          {winner && <button type="button" className="btn ml-auto px-4! py-2! text-lg" onClick={() => addScore(winner.key, 1)}>{winner.label} 加 1 分</button>}
          {mode === "teacher" && <button type="button" className="btn px-4! py-2! text-lg" onClick={() => setOrder((o) => o.slice(0, -1))}>復原上一個</button>}
        </div>
      )}
      {fouls.length > 0 && <p className="mt-1 text-lg font-bold text-rose-ink">犯規（這題不能搶）：{fouls.map((k) => byKey.get(k)?.label).join("、")}</p>}

      <div className={`mt-3 grid flex-1 gap-3 ${who === "group" ? "grid-cols-2 md:grid-cols-3" : "grid-cols-5 sm:grid-cols-6 lg:grid-cols-8"}`}>
        {contestants.map((c, i) => {
          const rank = order.indexOf(c.key);
          const foul = fouls.includes(c.key);
          return (
            <button key={c.key} type="button" onPointerDown={(e) => { e.preventDefault(); press(c.key); }}
              className={`relative flex touch-manipulation select-none flex-col items-center justify-center rounded-2xl border-4 font-black transition active:scale-95 ${who === "group" ? "min-h-[18vh]" : "min-h-20"} ${
                rank === 0 ? "tool-pop border-sage bg-sage text-white" : rank > 0 ? "border-sage/50 bg-sage-soft" : foul ? "border-dashed border-rose-ink/60 bg-paper opacity-60" : `border-transparent ${who === "group" ? GROUP_TONES[i % GROUP_TONES.length] : "bg-sheet border-line"}`}`}>
              <span className={who === "group" ? "text-5xl" : "text-3xl tabular-nums"}>{c.label}</span>
              <span className={`${who === "group" ? "text-xl" : "text-sm"} max-w-full truncate px-1 font-bold opacity-80`}>{foul ? "犯規" : rank >= 0 ? `第 ${rank + 1}` : c.sub}</span>
              {(scores[c.key] ?? 0) > 0 && <span className="absolute right-2 top-2 rounded-full bg-gold-soft px-2 text-base text-gold-ink">{scores[c.key]} 分</span>}
            </button>
          );
        })}
      </div>
      {Object.keys(scores).length > 0 && <div className="mt-2 text-right"><button type="button" className="text-sm font-bold text-muted underline" onClick={() => setScores({})}>分數歸零</button></div>}
    </ToolFrame>
  );
}
