import { useEffect, useRef, useState } from "react";
import { MiniPhone, MiniScreen } from "./MiniIcons";
import { useClassData } from "../../lib/classData";
import { READ_CARDS, cardsSentence, pickRandom, type ReadCard } from "./logic/tools";
import { chime, drum, fanfare } from "./sound";
import { Segmented, ToolFrame } from "./ToolFrame";
import { CardsIcon } from "./ToolIcons";
import { usePersisted } from "./usePersisted";
import { useCardsRemote, useCardsScreen } from "./cardsRemote";
import type { CardsRoomState } from "./roomTypes";
import { useCardsExclude } from "./toolPrefsApi";
import { useToast } from "../../shared/Toast";

const TONE: Record<ReadCard["tone"], string> = {
  sage: "bg-sage-soft border-[#a9c0a4]", gold: "bg-gold-soft border-[#e8c47e]", rose: "bg-rose border-[#e6aea4]", blue: "bg-[#e3ecec] border-[#b4c8cc]",
};
const GROUPS = ["組別", "橫排", "性別", "衣服", "外套", "頭髮", "全班"];
type Role = "normal" | "screen" | "remote";
const EMPTY: CardsRoomState = { picked: [], mode: "and", covered: false, revealed: false };

/**
 * 大風吹朗讀卡（大風吹的概念）：老師點卡片（可複選），符合的人起來讀。
 * iPad 鏡像投影會投出整個畫面，所以有兩種方式讓學生看不到老師在點什麼（老師需求，兩種都要）：
 * - 先蓋住再揭曉：點選時大畫面先蓋住，按「揭曉」才出現（下方的卡片按鈕學生看得到）
 * - 手機當遙控器：iPad 選「投影畫面」只顯示卡片，老師用手機選「遙控器」點選，iPad 約 1 秒內跟著換
 */
export function ReadingCards() {
  const { cls } = useClassData();
  const [role, setRole] = usePersisted<Role>("mumu.tools.cards.role", "normal", "local");
  const [local, setLocal] = usePersisted<CardsRoomState>("mumu.tools.cards.state", EMPTY);
  const remote = useCardsRemote(cls.id, role === "remote");
  const screen = useCardsScreen(cls.id, role === "screen");

  if (role === "screen") return <ScreenView row={screen.row} offline={screen.offline} onExit={() => setRole("normal")} />;

  const st = role === "remote" ? remote.state ?? EMPTY : { ...EMPTY, ...local };
  const set = (next: CardsRoomState) => (role === "remote" ? void remote.send(next) : setLocal(next));

  return (
    <ToolFrame title="大風吹朗讀卡" icon={<CardsIcon size={34} />}>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented label="這台裝置" value={role} onChange={setRole}
          options={[{ value: "normal", label: "在這台點選" }, { value: "screen", label: "投影畫面", icon: <MiniScreen /> }, { value: "remote", label: "遙控器", icon: <MiniPhone /> }]} />
        {role === "remote" && <span className={`text-sm font-bold ${remote.status === "error" ? "text-rose-ink" : "text-muted"}`}>
          {remote.status === "error" ? "連線不穩，請再點一次" : "投影的 iPad 選「投影畫面」，這裡點的卡片會出現在 iPad 上"}</span>}
      </div>
      <Picker st={st} set={set} preview={role === "remote"} classId={cls.id} />
    </ToolFrame>
  );
}

/** 卡片舞台：學生看得到的部分 */
function Stage({ st, big }: { st: CardsRoomState; big?: boolean }) {
  const cards = st.picked.map((id) => READ_CARDS.find((c) => c.id === id)!).filter(Boolean);
  const hidden = st.covered && !st.revealed;
  const k = big ? 1.5 : 1;
  if (!cards.length || hidden) {
    return <p className="font-black text-muted" style={{ fontSize: `clamp(${28 * k}px, ${3.6 * k}cqi, ${56 * k}px)` }}>{hidden && cards.length ? "大風吹，吹……？" : "大風吹，吹什麼？"}</p>;
  }
  const size = cards.length === 1 ? [56, 12, 140] : cards.length === 2 ? [44, 8.4, 100] : [32, 6, 72];
  return (
    <>
      <div className="flex flex-wrap items-center justify-center gap-4">
        {cards.map((c, i) => (
          <div key={c.id} className="flex items-center gap-4">
            {i > 0 && <span className="font-black text-muted" style={{ fontSize: `${2.2 * k}rem` }}>{st.mode === "and" ? "而且" : "或"}</span>}
            <span className={`tool-pop rounded-3xl border-4 px-8 py-6 font-black shadow-md ${TONE[c.tone]}`}
              style={{ fontSize: `clamp(${size[0] * k}px, ${size[1] * k}cqi, ${size[2] * k}px)` }}>{c.text}</span>
          </div>
        ))}
      </div>
      <p className="font-black" style={{ fontSize: `${1.9 * k}rem` }}>請 <span className="text-rose-ink">{cardsSentence(cards, st.mode)}</span> 起來朗讀！</p>
    </>
  );
}

function Picker({ st, set, preview, classId }: { st: CardsRoomState; set: (s: CardsRoomState) => void; preview: boolean; classId: string }) {
  const [rolling, setRolling] = useState(false);
  // 抽籤範圍（12/29 老師需求）：沒勾的卡不會被「隨機吹一張」抽到，手動點選照常可以
  const scope = useCardsExclude(classId);
  const ex = new Set(scope.exclude);
  const [editScope, setEditScope] = useState(false);
  const toast = useToast();
  const inScope = READ_CARDS.filter((c) => !ex.has(c.id));
  const toggleScope = (ids: string[], on: boolean) => {
    const next = new Set(ex);
    for (const id of ids) if (on) next.delete(id); else next.add(id);
    scope.save([...next].filter((id) => READ_CARDS.some((c) => c.id === id)));
  };
  const toggle = (id: string) => {
    chime();
    const picked = st.picked.includes(id) ? st.picked.filter((x) => x !== id) : [...st.picked, id];
    set({ ...st, picked, revealed: st.covered ? false : st.revealed });
  };
  const random = () => {
    setRolling(true);
    [0, 160, 320, 480].forEach((t) => window.setTimeout(drum, t));
    window.setTimeout(() => {
      const c = pickRandom(READ_CARDS.filter((x) => !st.picked.includes(x.id) && !ex.has(x.id)));
      if (c) set({ ...st, picked: [...st.picked, c.id], revealed: st.covered ? false : st.revealed });
      else toast(inScope.length ? "抽籤範圍裡的卡都已經吹出來了" : "抽籤範圍裡沒有卡，請按「抽籤範圍」勾選");
      setRolling(false); if (!st.covered) fanfare();
    }, 700);
  };
  return (
    <>
      <section className={`card mt-3 flex flex-col items-center justify-center gap-4 p-6 text-center ${preview ? "min-h-[20vh]" : "min-h-[34vh]"} ${st.picked.length ? "border-2 border-gold-soft" : ""}`} aria-live="polite">
        {preview && <span className="self-start text-sm font-bold text-muted">iPad 投影畫面會顯示：</span>}
        <Stage st={st} />
      </section>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Segmented label="複選時" value={st.mode} onChange={(mode) => set({ ...st, mode })} options={[{ value: "and", label: "而且（同時符合）" }, { value: "or", label: "或（符合任一張）" }]} />
        <label className="flex items-center gap-2 text-lg font-bold">
          <input type="checkbox" className="h-6 w-6 accent-[#5f7a5e]" checked={st.covered} onChange={(e) => set({ ...st, covered: e.target.checked, revealed: false })} />先蓋住再揭曉
        </label>
        {st.covered && <button type="button" className="btn-primary px-6! py-3! text-xl" disabled={!st.picked.length || st.revealed} onClick={() => { fanfare(); set({ ...st, revealed: true }); }}>{st.revealed ? "已揭曉" : "揭曉！"}</button>}
        <button type="button" className="btn px-5! py-3! text-lg" disabled={rolling || editScope} onClick={random}>隨機吹一張</button>
        <button type="button" aria-pressed={editScope} className={`${editScope ? "btn-primary" : "btn"} px-5! py-3! text-lg`} onClick={() => setEditScope((v) => !v)}>
          {editScope ? "設好了" : `抽籤範圍${ex.size ? `（${inScope.length} 張）` : ""}`}
        </button>
        <button type="button" className="btn px-5! py-3! text-lg" disabled={!st.picked.length} onClick={() => set({ ...st, picked: [], revealed: false })}>全部收回</button>
      </div>

      {editScope && (
        <p className="mt-3 rounded-xl bg-gold-soft px-4 py-2 text-lg font-bold text-gold-ink" role="status">
          點卡片＝勾選／取消，點左邊的類別＝整類一起。「隨機吹一張」只會從打勾的 {inScope.length} 張裡抽；所有裝置同步。
          {scope.error && <span className="ml-2 text-rose-ink">沒有存到，請再點一次</span>}
        </p>
      )}
      <div className="mt-4 space-y-3">
        {GROUPS.map((g) => {
          const ids = READ_CARDS.filter((c) => c.group === g).map((c) => c.id);
          const allOn = ids.every((id) => !ex.has(id));
          return (
          <div key={g} className="flex flex-wrap items-center gap-2">
            {editScope ? (
              <button type="button" aria-pressed={allOn} onClick={() => toggleScope(ids, !allOn)}
                className={`flex w-20 shrink-0 items-center gap-1 rounded-lg border-2 px-1.5 py-1 text-base font-black ${allOn ? "border-sage bg-sage-soft text-sage" : "border-line text-muted"}`}>
                <span aria-hidden>{allOn ? "☑" : "☐"}</span>{g}
              </button>
            ) : <span className="w-14 shrink-0 text-base font-black text-muted">{g}</span>}
            {READ_CARDS.filter((c) => c.group === g).map((c) => {
              const on = st.picked.includes(c.id);
              const out = ex.has(c.id);
              if (editScope) return (
                <button key={c.id} type="button" aria-pressed={!out} aria-label={`${c.text}：${out ? "不抽" : "會抽"}`} onClick={() => toggleScope([c.id], out)}
                  className={`rounded-2xl border-2 px-5 py-3 text-xl font-black transition active:scale-95 ${out ? "border-dashed border-line bg-paper text-muted/60 line-through" : `${TONE[c.tone]}`}`}>
                  <span aria-hidden className="mr-1">{out ? "☐" : "☑"}</span>{c.text}
                </button>
              );
              return (
                <button key={c.id} type="button" aria-pressed={on} onClick={() => toggle(c.id)}
                  className={`rounded-2xl border-2 px-5 py-3 text-xl font-black transition active:scale-95 ${on ? `${TONE[c.tone]} -translate-y-0.5 shadow-md ring-4 ring-[#5f7a5e]/30` : out ? "border-dashed border-line bg-sheet text-muted/70" : "border-line bg-sheet"}`}
                  title={out ? "不在抽籤範圍（手動點選照常可以）" : undefined}>
                  {c.text}
                </button>
              );
            })}
          </div>
          );
        })}
      </div>
    </>
  );
}

/** 投影畫面：整個畫面只有卡片（學生看得到的），由遙控器控制 */
function ScreenView({ row, offline, onExit }: { row: { state: CardsRoomState; version: number } | null | undefined; offline: boolean; onExit: () => void }) {
  const st = { ...EMPTY, ...(row?.state ?? {}) };
  const sig = `${st.picked.join(",")}|${st.revealed}|${st.covered}|${st.mode}`;
  const last = useRef(sig);
  useEffect(() => {
    if (sig === last.current) return;
    if (st.picked.length && (!st.covered || st.revealed)) fanfare();
    last.current = sig;
  }, [sig, st.picked.length, st.covered, st.revealed]);
  return (
    <div className="@container fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-paper p-8 text-center">
      <Stage st={st} big />
      {row === null && <p className="text-xl font-bold text-muted">請用手機打開 MuMu → 課堂工具箱 → 大風吹朗讀卡 → 選「遙控器」</p>}
      {offline && <p className="text-base font-bold text-rose-ink">連線不穩，正在重新連線…</p>}
      <button type="button" className="absolute right-3 top-3 rounded-full px-3 py-1 text-sm font-bold text-muted/60 hover:text-ink" onClick={onExit}>離開投影畫面</button>
    </div>
  );
}
