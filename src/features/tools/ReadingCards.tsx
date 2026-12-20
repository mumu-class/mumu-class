import { useState } from "react";
import { READ_CARDS, cardsSentence, pickRandom, type ReadCard } from "./logic/tools";
import { chime, drum, fanfare } from "./sound";
import { Segmented, ToolFrame } from "./ToolFrame";
import { CardsIcon } from "./ToolIcons";
import { usePersisted } from "./usePersisted";

const TONE: Record<ReadCard["tone"], string> = {
  sage: "bg-sage-soft border-[#a9c0a4]", gold: "bg-gold-soft border-[#e8c47e]", rose: "bg-rose border-[#e6aea4]", blue: "bg-[#e3ecec] border-[#b4c8cc]",
};
const GROUPS = ["組別", "橫排", "性別", "衣服", "外套", "頭髮", "全班"];

/**
 * 大風吹朗讀卡（原名課文朗誦卡）：老師點卡片（可複選），被點到的卡片放大，符合的人起來讀。
 * 複選時可以切換「而且」（同時符合）或「或」（符合任一張）。
 */
export function ReadingCards() {
  // 切到其他畫面再回來，選好的卡片還在；按「全部收回」才清空
  const [picked, setPicked] = usePersisted<string[]>("mumu.tools.cards.picked", []);
  const [mode, setMode] = usePersisted<"and" | "or">("mumu.tools.cards.mode", "and");
  const [rolling, setRolling] = useState(false);
  const cards = picked.map((id) => READ_CARDS.find((c) => c.id === id)!).filter(Boolean);
  const toggle = (id: string) => { chime(); setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])); };
  const random = () => {
    setRolling(true);
    [0, 160, 320, 480].forEach((t) => window.setTimeout(drum, t));
    window.setTimeout(() => {
      const c = pickRandom(READ_CARDS.filter((x) => !picked.includes(x.id)));
      if (c) setPicked((p) => [...p, c.id]);
      setRolling(false); fanfare();
    }, 700);
  };

  return (
    <ToolFrame title="大風吹朗讀卡" icon={<CardsIcon size={34} />}>
      <section className={`card flex min-h-[38vh] flex-col items-center justify-center gap-4 p-6 ${cards.length ? "border-2 border-gold-soft" : ""}`} aria-live="polite">
        {cards.length === 0 ? (
          <p className="text-3xl font-black text-muted">{rolling ? "大風吹……" : "大風吹，吹什麼？點下面的卡片"}</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-center gap-4">
              {cards.map((c, i) => (
                <div key={c.id} className="flex items-center gap-4">
                  {i > 0 && <span className="text-4xl font-black text-muted">{mode === "and" ? "而且" : "或"}</span>}
                  <button type="button" onClick={() => toggle(c.id)} className={`tool-pop rounded-3xl border-4 px-8 py-6 font-black shadow-md ${TONE[c.tone]}`}
                    style={{ fontSize: cards.length === 1 ? "clamp(56px, 10vw, 140px)" : cards.length === 2 ? "clamp(44px, 7vw, 100px)" : "clamp(32px, 5vw, 72px)" }}>
                    {c.text}
                  </button>
                </div>
              ))}
            </div>
            <p className="text-3xl font-black">請 <span className="text-rose-ink">{cardsSentence(cards, mode)}</span> 起來朗讀！</p>
          </>
        )}
      </section>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Segmented label="複選時" value={mode} onChange={setMode} options={[{ value: "and", label: "而且（同時符合）" }, { value: "or", label: "或（符合任一張）" }]} />
        <button type="button" className="btn-primary px-6! py-3! text-xl" disabled={rolling} onClick={random}>隨機吹一張</button>
        <button type="button" className="btn px-6! py-3! text-xl" disabled={!picked.length} onClick={() => setPicked([])}>全部收回</button>
      </div>

      <div className="mt-4 space-y-3">
        {GROUPS.map((g) => (
          <div key={g} className="flex flex-wrap items-center gap-2">
            <span className="w-14 shrink-0 text-base font-black text-muted">{g}</span>
            {READ_CARDS.filter((c) => c.group === g).map((c) => {
              const on = picked.includes(c.id);
              return (
                <button key={c.id} type="button" aria-pressed={on} onClick={() => toggle(c.id)}
                  className={`rounded-2xl border-2 px-5 py-3 text-xl font-black transition active:scale-95 ${on ? `${TONE[c.tone]} -translate-y-0.5 shadow-md ring-4 ring-[#5f7a5e]/30` : "border-line bg-sheet"}`}>
                  {c.text}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </ToolFrame>
  );
}
