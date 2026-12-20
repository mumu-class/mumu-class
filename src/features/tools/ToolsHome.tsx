import { Link } from "react-router-dom";
import { TOOL_ICONS } from "./ToolIcons";

export const TOOLS = [
  { key: "countdown", name: "倒數計時", desc: "炸彈・沙漏・開花", tone: "bg-gold-soft" },
  { key: "stopwatch", name: "碼表", desc: "可以多圈計時", tone: "bg-sage-soft" },
  { key: "lottery", name: "抽籤", desc: "轉盤・抽籤筒・禮物盒", tone: "bg-rose" },
  { key: "volume", name: "音量紅綠燈", desc: "太吵會亮紅燈", tone: "bg-sage-soft" },
  { key: "cards", name: "大風吹朗讀卡", desc: "吹到誰，誰就起來讀", tone: "bg-gold-soft" },
  { key: "bomb", name: "炸彈超人", desc: "座號＋圖形，最慢起立答題", tone: "bg-rose" },
  { key: "cloud", name: "討論雲", desc: "投票・答題・集思廣益", tone: "bg-[#e3ecec]" },
  { key: "score", name: "MUMU 撲滿", desc: "記下這節課要給的 MUMU 幣，笑臉可以加碼", tone: "bg-sage-soft" },
  { key: "buzzer", name: "搶答器", desc: "iPad・學生平板掃碼・老師記錄", tone: "bg-gold-soft" },
] as const;
export type ToolKey = typeof TOOLS[number]["key"];

/** 課堂工具箱首頁（2026-12-20 老師需求）：iPad 操作、鏡像投影到大螢幕 */
export function ToolsHome() {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-black">課堂工具箱</h1>
        <Link to="/tools/combo" className="btn-primary ml-auto px-5! py-3! text-lg">🧩 組合畫面：同時開好幾個工具</Link>
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {TOOLS.map((t) => {
          const Ic = TOOL_ICONS[t.key];
          return (
            <Link key={t.key} to={`/tools/${t.key}`} className="card flex flex-col items-center gap-3 p-5 text-center transition hover:-translate-y-0.5 hover:shadow-md active:scale-[.98]">
              <span className={`flex h-24 w-24 items-center justify-center rounded-3xl ${t.tone}`}><Ic size={64} /></span>
              <span className="text-xl font-black">{t.name}</span>
              <span className="text-sm font-bold text-muted">{t.desc}</span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
