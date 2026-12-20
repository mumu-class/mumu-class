import { useEffect, useState } from "react";

/**
 * 會記住的狀態（老師需求：切到電子書等其他畫面再回來，iPad 就算把頁面重新載入，工具也要維持原狀，
 * 只有老師手動按重設、下一題、停止才會重來）。
 * session：只在這個分頁記住（關掉分頁就清空）；local：這台裝置一直記住。key 改變時會讀回那個 key 的值。
 */
export function usePersisted<T>(key: string, initial: T | (() => T), where: "session" | "local" = "session"): [T, (v: T | ((p: T) => T)) => void] {
  const read = (k: string): T => {
    try { const raw = (where === "local" ? localStorage : sessionStorage).getItem(k); if (raw !== null) return JSON.parse(raw) as T; } catch { /* 私密瀏覽或格式不對 */ }
    return typeof initial === "function" ? (initial as () => T)() : initial;
  };
  const [box, setBox] = useState<{ k: string; v: T }>(() => ({ k: key, v: read(key) }));
  const cur = box.k === key ? box : { k: key, v: read(key) };
  if (cur !== box) setBox(cur);
  useEffect(() => { try { (where === "local" ? localStorage : sessionStorage).setItem(cur.k, JSON.stringify(cur.v)); } catch { /* */ } }, [cur.k, cur.v, where]);
  const set = (v: T | ((p: T) => T)) => setBox((b) => {
    const base = b.k === key ? b.v : read(key);
    return { k: key, v: typeof v === "function" ? (v as (p: T) => T)(base) : v };
  });
  return [cur.v, set];
}
