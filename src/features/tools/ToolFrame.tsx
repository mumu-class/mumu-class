import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { MiniBell, MiniBellOff } from "./MiniIcons";
import { Link } from "react-router-dom";
import { unlock, useSoundOn } from "./sound";

/** 在「組合畫面」裡：工具放在面板中，外框變精簡（沒有返回、音效與全螢幕由組合畫面統一控制） */
export const EmbeddedContext = createContext(false);
export const useEmbedded = () => useContext(EmbeddedContext);
/** 工具是否在全螢幕（工具可以藉此只留下主畫面，例如抽籤只放大圖案） */
const FullContext = createContext(false);
export const useToolFull = () => useContext(FullContext);
/** 全螢幕時收起來的部分（設定列、名單…） */
export function HideInFull({ children }: { children: ReactNode }) {
  return useToolFull() ? null : <>{children}</>;
}
/** 依全螢幕與否換 className（例如全螢幕時放大圖案） */
export function FullBox({ full, normal, children }: { full: string; normal: string; children: ReactNode }) {
  return <div className={useToolFull() ? full : normal}>{children}</div>;
}

/** 每個小工具共用的外框：返回工具箱、音效開關、全螢幕。內容區盡量大，方便 iPad 鏡像投影 */
export function ToolFrame({ title, icon, children, actions }: { title: string; icon: ReactNode; children: ReactNode; actions?: ReactNode }) {
  const embedded = useEmbedded();
  const [sound, setSound] = useSoundOn();
  // 全螢幕：一律切成「只顯示這個工具」的畫面（蓋住選單）；瀏覽器支援時順便進入系統全螢幕。
  // iPad 的 Safari 不一定支援系統全螢幕，所以不能只靠它。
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
    try { if (el.requestFullscreen) void el.requestFullscreen().catch(() => {}); else el.webkitRequestFullscreen?.(); } catch { /* 不支援就只用畫面上的全螢幕 */ }
  };
  if (embedded) {
    return (
      <div className="tool-frame @container flex h-full min-h-0 flex-col gap-2" onPointerDown={unlock}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex items-center gap-1.5 text-lg font-black">{icon}{title}</h2>
          {actions && <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      </div>
    );
  }
  return (
    <div className={`tool-frame @container flex min-h-[calc(100dvh-8rem)] flex-col gap-4 ${full ? "fixed inset-0 z-50 overflow-auto bg-paper p-6" : ""}`} onPointerDown={unlock}>
      <div className="flex flex-wrap items-center gap-2">
        {!full && <Link to="/tools" className="btn px-3! py-2!">← 工具箱</Link>}
        <h1 className="flex items-center gap-2 text-2xl font-black">{icon}{title}</h1>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <FullContext.Provider value={full}>{actions}</FullContext.Provider>
          <button type="button" className={`${sound ? "chip-on" : "chip"} px-3! py-2!`} aria-pressed={sound} onClick={() => setSound(!sound)}>{sound ? <span className="inline-flex items-center gap-1"><MiniBell size={20} />音效開</span> : <span className="inline-flex items-center gap-1"><MiniBellOff size={20} />音效關</span>}</button>
          <button type="button" className="chip px-3! py-2!" onClick={toggleFull}>{full ? "結束全螢幕" : "全螢幕"}</button>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col"><FullContext.Provider value={full}>{children}</FullContext.Provider></div>
    </div>
  );
}

/** 大的切換鈕列（模式、畫面選擇） */
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string; icon?: ReactNode }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="inline-flex flex-wrap gap-1 rounded-xl bg-sage-soft/60 p-1" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-base font-bold transition ${value === o.value ? "bg-sheet text-sage shadow-sm" : "text-muted hover:text-ink"}`}>{o.icon}{o.label}</button>
      ))}
    </div>
  );
}
