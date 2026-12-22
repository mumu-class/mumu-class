import { useEffect, useState } from "react";
import { MiniBell, MiniBellOff } from "./MiniIcons";
import { Link } from "react-router-dom";
import { ErrorBoundary } from "../../shared/ErrorBoundary";
import { TOOLS } from "./ToolsHome";
import { TOOL_ICONS } from "./ToolIcons";
import { TOOL_PAGES, type ToolPageKey } from "./toolRegistry";
import { EmbeddedContext, Segmented } from "./ToolFrame";
import { unlock, useSoundOn } from "./sound";
import { usePersisted } from "./usePersisted";

type Layout2 = "lr" | "tb";
type Ratio = "1:1" | "2:1" | "1:2";
const MAX = 4;

/**
 * 組合畫面（老師需求：同時開好幾個小工具，例如一邊搶答、一邊加分）。
 * 選 2～4 個工具並排在同一個畫面；每個工具的狀態和單獨打開時是同一份（在這裡加的分，單獨打開計分器也看得到）。
 */
export function ToolCombo() {
  const [picked, setPicked] = usePersisted<ToolPageKey[]>("mumu.tools.combo.picked", ["buzzer", "score"], "local");
  const [layout2, setLayout2] = usePersisted<Layout2>("mumu.tools.combo.layout2", "lr", "local");
  const [ratio, setRatio] = usePersisted<Ratio>("mumu.tools.combo.ratio", "1:1", "local");
  const [choosing, setChoosing] = useState(picked.length < 2);
  const [sound, setSound] = useSoundOn();
  const [full, setFull] = useState(false);
  useEffect(() => {
    const f = () => { if (!document.fullscreenElement) setFull(false); };
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);
  const toggleFull = () => {
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    if (full) { setFull(false); if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); return; }
    setFull(true);
    try { if (el.requestFullscreen) void el.requestFullscreen().catch(() => {}); else el.webkitRequestFullscreen?.(); } catch { /* */ }
  };
  const toggle = (k: ToolPageKey) => setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : p.length >= MAX ? p : [...p, k]));
  const list = picked.filter((k) => k in TOOL_PAGES);
  const n = list.length;
  const [a, b] = ratio.split(":").map(Number);
  const grid: React.CSSProperties = n <= 1 ? {} : n === 2
    ? (layout2 === "lr" ? { gridTemplateColumns: `${a}fr ${b}fr` } : { gridTemplateRows: `${a}fr ${b}fr` })
    : n === 3 ? { gridTemplateColumns: "repeat(3, minmax(0, 1fr))" } : { gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gridTemplateRows: "repeat(2, minmax(0, 1fr))" };

  return (
    <div className={`flex flex-col gap-3 ${full ? "fixed inset-0 z-50 bg-paper p-3" : "h-[calc(100dvh-7rem)]"}`} onPointerDown={unlock}>
      <div className="flex flex-wrap items-center gap-2">
        {!full && <Link to="/tools" className="btn px-3! py-2!">← 工具箱</Link>}
        <h1 className="text-2xl font-black">組合畫面</h1>
        <button type="button" className={`${choosing ? "chip-on" : "chip"} px-3! py-2!`} onClick={() => setChoosing(!choosing)}>{choosing ? "選好了" : "換工具"}</button>
        {n === 2 && <>
          <Segmented label="排列" value={layout2} onChange={setLayout2} options={[{ value: "lr", label: "左右" }, { value: "tb", label: "上下" }]} />
          <Segmented label="大小" value={ratio} onChange={setRatio} options={[{ value: "2:1", label: layout2 === "lr" ? "左大" : "上大" }, { value: "1:1", label: "一樣大" }, { value: "1:2", label: layout2 === "lr" ? "右大" : "下大" }]} />
        </>}
        <div className="ml-auto flex gap-2">
          <button type="button" className={`${sound ? "chip-on" : "chip"} px-3! py-2!`} aria-pressed={sound} onClick={() => setSound(!sound)}>{sound ? <span className="inline-flex items-center gap-1"><MiniBell size={20} />音效開</span> : <span className="inline-flex items-center gap-1"><MiniBellOff size={20} />音效關</span>}</button>
          <button type="button" className="chip px-3! py-2!" onClick={toggleFull}>{full ? "結束全螢幕" : "全螢幕"}</button>
        </div>
      </div>
      {choosing && (
        <div className="card flex flex-wrap items-center gap-2 p-3">
          <span className="font-black">選 2～{MAX} 個工具：</span>
          {TOOLS.map((t) => {
            const Ic = TOOL_ICONS[t.key];
            const on = picked.includes(t.key);
            return (
              <button key={t.key} type="button" aria-pressed={on} disabled={!on && picked.length >= MAX} onClick={() => toggle(t.key)}
                className={`flex items-center gap-1.5 rounded-xl border-2 px-3 py-2 text-base font-bold disabled:opacity-40 ${on ? "border-sage bg-sage-soft" : "border-line bg-sheet"}`}>
                <Ic size={24} />{t.name}{on ? ` ${picked.indexOf(t.key) + 1}` : ""}
              </button>
            );
          })}
        </div>
      )}
      {n === 0 ? <p className="card p-8 text-center text-xl font-bold text-muted">按「換工具」選要一起用的工具。</p> : (
        <div className="grid min-h-0 flex-1 gap-3" style={grid}>
          {list.map((k) => {
            const Page = TOOL_PAGES[k];
            return (
              <section key={k} className="card min-h-0 overflow-auto p-3">
                <EmbeddedContext.Provider value={true}>
                  <ErrorBoundary label={TOOLS.find((t) => t.key === k)?.name} resetKey={k}><Page /></ErrorBoundary>
                </EmbeddedContext.Provider>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
