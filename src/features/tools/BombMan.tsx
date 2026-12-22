import { useRef, useState } from "react";
import { MiniBomb } from "./MiniIcons";
import { BOMB_PATTERNS, bombCells, pad2, pickRandom, type BombPattern, type PoolStudent } from "./logic/tools";
import { boom, tick, unlock } from "./sound";
import { ToolFrame } from "./ToolFrame";
import { BombIcon } from "./ToolIcons";
import { useToolsClass } from "./useToolsClass";
import { usePersisted } from "./usePersisted";

const PATTERN_TIP: Record<BombPattern, string> = {
  直排: "同一直排的人", 橫排: "同一橫排的人", 九宮格: "周圍九宮格的人", 小十字: "前後左右的人", 大十字: "同一直排＋同一橫排的人",
};

/**
 * 炸彈超人：一格隨機抽座號，一格抽圖形（直排、橫排、九宮格、小十字、大十字，可自選或隨機）。
 * 以抽到的座號為中心，座位表上亮起的人要起立，最慢起立的答題。座位用目前使用中的座位表。「重置」清掉抽到的座號和圖形。
 */
export function BombMan() {
  const data = useToolsClass();
  // 抽到的結果會記住，切到其他畫面再回來還在
  const [student, setStudent] = usePersisted<PoolStudent | null>("mumu.tools.bomb.student", null);
  const [pattern, setPattern] = usePersisted<BombPattern | null>("mumu.tools.bomb.pattern", null);
  const [fixed, setFixed] = usePersisted<BombPattern | "random">("mumu.tools.bomb.fixed", "random");
  const [rollNo, setRollNo] = useState<string | null>(null);
  const [rollPat, setRollPat] = useState<string | null>(null);
  const [flip, setFlip] = useState(false);
  const busy = useRef(false);
  const layout = data.layout;
  // 有座位表時只抽有座位的人（才能畫出範圍）；請假的不抽
  const pool = data.pool.filter((s) => !data.todayLeave.has(s.id) && (!layout || data.seatOf.has(s.id)));

  const roll = (doNo: boolean, doPat: boolean) => {
    if (busy.current) return;
    unlock(); busy.current = true;
    const finalNo = doNo ? pickRandom(pool) : student;
    const finalPat = doPat ? (fixed === "random" ? pickRandom([...BOMB_PATTERNS]) : fixed) : pattern;
    let n = 0;
    const id = window.setInterval(() => {
      n++; tick(n % 2 === 0);
      if (doNo) setRollNo(pad2(pickRandom(pool)?.student_no ?? 0));
      if (doPat) setRollPat(pickRandom([...BOMB_PATTERNS]));
      if (n >= 16) {
        window.clearInterval(id);
        setRollNo(null); setRollPat(null);
        setStudent(finalNo); setPattern(finalPat);
        busy.current = false; boom();
      }
    }, 75);
  };

  const center = student ? data.seatOf.get(student.id) : undefined;
  const cells = layout && center && pattern ? bombCells(center, pattern, layout.rows, layout.cols) : [];
  const lit = new Set(cells.map((c) => `${c.row},${c.col}`));
  const nameAt = new Map(data.seats.map((s) => [`${s.row},${s.col}`, data.pool.find((p) => p.id === s.student_id)]));
  const rows = layout ? Array.from({ length: layout.rows }, (_, i) => i) : [];
  const cols = layout ? Array.from({ length: layout.cols }, (_, i) => i) : [];
  const boardBar = <div className="rounded-lg bg-sage py-1 text-center text-lg font-black tracking-[.5em] text-white">黑板</div>;

  return (
    <ToolFrame title="炸彈超人" icon={<BombIcon size={34} />}>
      <div className="grid gap-4 @2xl:grid-cols-2">
        <Slot title="座號" value={rollNo ?? (student ? pad2(student.student_no) : "?")} sub={rollNo ? "" : student?.name_zh ?? ""} rolling={!!rollNo}
          button={<button type="button" className="btn px-5! py-3! text-xl" onClick={() => roll(true, false)}>抽座號</button>} />
        <Slot title="圖形" value={rollPat ?? pattern ?? "?"} sub={rollPat ? "" : pattern ? PATTERN_TIP[pattern] : ""} rolling={!!rollPat}
          button={<button type="button" className="btn px-5! py-3! text-xl" onClick={() => roll(false, true)}>抽圖形</button>} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="font-black text-muted">圖形：</span>
        {(["random", ...BOMB_PATTERNS] as const).map((p) => (
          <button key={p} type="button" className={`${fixed === p ? "chip-on" : "chip"} px-4! py-2! text-lg`} onClick={() => { setFixed(p); if (p !== "random") setPattern(p); }}>{p === "random" ? "隨機抽" : p}</button>
        ))}
        <button type="button" className="btn ml-auto px-5! py-3! text-xl" disabled={!student && !pattern}
          onClick={() => { if (busy.current) return; setStudent(null); setPattern(null); }}>重置</button>
        <button type="button" className="btn-primary px-8! py-3! text-2xl" disabled={!pool.length} onClick={() => roll(true, true)}><span className="inline-flex items-center gap-2"><MiniBomb size={30} />一起抽</span></button>
      </div>

      <div className="mt-4 flex-1">
        {!layout ? <p className="card p-6 text-center text-xl font-bold text-muted">座位表還沒有排，排好之後這裡會亮出要起立的同學。</p> : (
          <div className="card flex h-full flex-col gap-2 p-3">
            <div className="flex items-center justify-between">
              <span className="text-lg font-black">{student && pattern ? `以 ${pad2(student.student_no)} 號為中心的「${pattern}」：${cells.length} 人起立，最慢的答題！` : "抽出座號和圖形，座位表會亮起要起立的同學"}</span>
              <button type="button" className={`${flip ? "chip-on" : "chip"} px-3! py-1!`} onClick={() => setFlip(!flip)}>從講台看</button>
            </div>
            {!flip && boardBar}
            <div className="grid flex-1 gap-2" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(0, 1fr))` }}>
              {(flip ? [...rows].reverse() : rows).flatMap((r) => (flip ? [...cols].reverse() : cols).map((c) => {
                const s = nameAt.get(`${r},${c}`);
                const on = lit.has(`${r},${c}`);
                const isCenter = center && center.row === r && center.col === c;
                return (
                  <div key={`${r},${c}`} className={`flex min-h-16 flex-col items-center justify-center rounded-xl border-2 p-1 text-center transition ${
                    isCenter ? "tool-pop border-rose-ink bg-rose" : on ? "tool-pop border-[#c08a57] bg-gold-soft" : s ? "border-line bg-sheet" : "border-dashed border-line bg-paper"}`}>
                    {s && <><span className="text-2xl font-black tabular-nums leading-none">{isCenter && <span className="mr-0.5 inline-block align-middle"><MiniBomb size={24} /></span>}{pad2(s.student_no)}</span><span className="max-w-full truncate text-sm font-bold">{s.name_zh}</span></>}
                  </div>
                );
              }))}
            </div>
            {flip && boardBar}
          </div>
        )}
      </div>
    </ToolFrame>
  );
}

function Slot({ title, value, sub, rolling, button }: { title: string; value: string; sub: string; rolling: boolean; button: React.ReactNode }) {
  return (
    <div className={`card flex items-center gap-4 p-4 ${rolling ? "border-2 border-gold-soft" : ""}`}>
      <div className="flex-1 text-center">
        <div className="text-base font-black text-muted">{title}</div>
        <div className={`font-black leading-none tabular-nums ${rolling ? "text-muted" : "text-ink"}`} style={{ fontSize: "clamp(56px, 9.6cqi, 110px)" }}>{value}</div>
        <div className="h-8 text-2xl font-black text-muted">{sub}</div>
      </div>
      {button}
    </div>
  );
}
