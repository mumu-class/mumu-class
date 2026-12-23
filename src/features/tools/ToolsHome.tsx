import { useState } from "react";
import { Link } from "react-router-dom";
import { useDragSort } from "../../shared/useDragSort";
import { useClassData } from "../../lib/classData";
import { usePersisted } from "./usePersisted";
import { useToolOrder } from "./toolPrefsApi";
import { MiniPuzzle } from "./MiniIcons";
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

/** 排列順序；新加的工具排在最後 */
export function orderTools(saved: string[]): ToolKey[] {
  const keys = TOOLS.map((t) => t.key as ToolKey);
  const known = saved.filter((k): k is ToolKey => keys.includes(k as ToolKey));
  return [...new Set([...known, ...keys])];
}

/** 課堂工具箱首頁（2026-12-20 老師需求）：iPad 操作、鏡像投影到大螢幕。按「調整位置」後可以拖拉排列（12/23 起所有裝置同步） */
export function ToolsHome() {
  const { cls } = useClassData();
  const [local, setLocal] = usePersisted<string[]>("mumu.tools.order", [], "local");
  const cloud = useToolOrder(cls.id, local);
  const [arranging, setArranging] = useState(false);
  const order = orderTools(cloud.order);
  const sort = useDragSort(order, (ids) => { setLocal(ids); cloud.save(ids); }, "tools-home", true);
  const byKey = new Map(TOOLS.map((t) => [t.key as string, t]));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-black">課堂工具箱</h1>
        <button type="button" className={`${arranging ? "chip-on" : "chip"} ml-auto px-4! py-2!`} aria-pressed={arranging} onClick={() => setArranging(!arranging)}>
          {arranging ? "排好了" : "調整位置"}
        </button>
        <Link to="/tools/combo" className="btn-primary inline-flex items-center gap-2 px-5! py-3! text-lg"><MiniPuzzle size={26} />組合畫面：同時開好幾個工具</Link>
      </div>
      {arranging && <p className="text-sm font-bold text-muted">按住工具拖到想要的位置，放開就記住了（這台裝置）。排好了按「排好了」。</p>}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {(arranging ? sort.order : order).map((k) => {
          const t = byKey.get(k)!;
          const Ic = TOOL_ICONS[t.key];
          const inner = (
            <>
              <span className={`flex h-24 w-24 items-center justify-center rounded-3xl ${t.tone}`}><Ic size={64} /></span>
              <span className="text-xl font-black">{t.name}</span>
              <span className="text-sm font-bold text-muted">{t.desc}</span>
            </>
          );
          return arranging ? (
            <div key={t.key} {...sort.bind(t.key)}
              className={`card flex cursor-grab flex-col items-center gap-3 border-2 border-dashed border-sage p-5 text-center transition ${sort.dragging === t.key ? "z-10 scale-105 shadow-xl ring-2 ring-sage" : "tool-wiggle"}`}>
              {inner}
            </div>
          ) : (
            <Link key={t.key} to={`/tools/${t.key}`} className="card flex flex-col items-center gap-3 p-5 text-center transition hover:-translate-y-0.5 hover:shadow-md active:scale-[.98]">
              {inner}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
