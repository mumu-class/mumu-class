import { useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "../../lib/supabase";

/**
 * 搶答器「學生用自己的平板」（2026-12-20 老師需求：掃 QR code 加入，一生一平板）。
 * 用 Supabase Realtime 的 broadcast 即時傳訊：不用登入、不寫入資料庫。
 * 安全設計：房間代碼隨機 6 碼、每次開放都換新；傳給學生平板的只有座號與組別號碼，不含姓名。
 * 先後順序以老師 iPad 收到的順序為準。
 */
export type BuzzWho = "group" | "class";
export type BuzzPhase = "idle" | "ready" | "go";
export type BuzzState = {
  v: 1; round: number; phase: BuzzPhase; who: BuzzWho;
  seats: number[]; groupOf: Record<number, number>; order: string[]; fouls: string[];
};
export type BuzzPress = { round: number; seat: number; device: string };
export type BuzzHello = { seat: number | null; device: string };

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function makeCode(rand: () => number = Math.random): string {
  return Array.from({ length: 6 }, () => ALPHABET[Math.floor(rand() * ALPHABET.length)]).join("");
}
export const validCode = (c: string) => /^[A-HJ-NP-Z2-9]{6}$/.test(c);
export const joinUrl = (code: string) => `${window.location.origin}/join/${code}`;
const channelName = (code: string) => `mumu-buzz-${code}`;

/** 搶答的「誰」：分組搶＝組別、全班搶＝座號 */
export const keyOf = (who: BuzzWho, seat: number, groupOf: Record<number, number>): string | null =>
  who === "group" ? (groupOf[seat] ? `g${groupOf[seat]}` : null) : `n${seat}`;

export type LinkStatus = "connecting" | "online" | "error";

function useChannel(code: string | null, handlers: Record<string, (payload: unknown) => void>) {
  const [status, setStatus] = useState<LinkStatus>("connecting");
  const ch = useRef<RealtimeChannel | null>(null);
  const h = useRef(handlers);
  h.current = handlers;
  useEffect(() => {
    if (!code) return;
    setStatus("connecting");
    const c = supabase.channel(channelName(code), { config: { broadcast: { self: false, ack: false } } });
    for (const ev of Object.keys(h.current)) c.on("broadcast", { event: ev }, (m) => h.current[ev]?.(m.payload));
    c.subscribe((s) => setStatus(s === "SUBSCRIBED" ? "online" : s === "CLOSED" ? "connecting" : "error"));
    ch.current = c;
    return () => { ch.current = null; void supabase.removeChannel(c); };
    // 事件名稱固定，不需要重新訂閱
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);
  const send = (event: string, payload: unknown) => { void ch.current?.send({ type: "broadcast", event, payload }); };
  return { status, send };
}

/** 老師端：廣播目前狀態（變動時立即、平常每 2 秒一次讓晚加入的平板跟上），收學生的按鈕與報到 */
export function useBuzzHost(code: string | null, state: BuzzState, onPress: (p: BuzzPress) => void, onHello: (h: BuzzHello) => void) {
  const { status, send } = useChannel(code, {
    press: (p) => onPress(p as BuzzPress),
    hello: (p) => { onHello(p as BuzzHello); },
  });
  const json = JSON.stringify(state);
  useEffect(() => { if (code && status === "online") send("state", state); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [json, status, code]);
  useEffect(() => {
    if (!code || status !== "online") return;
    const id = window.setInterval(() => send("state", JSON.parse(json)), 2000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [json, status, code]);
  return status;
}

/** 學生端：收老師的狀態、送出按鈕與報到（每 4 秒報到一次，老師才知道誰在線上） */
export function useBuzzGuest(code: string, seat: number | null, device: string) {
  const [state, setState] = useState<BuzzState | null>(null);
  const [lastSeen, setLastSeen] = useState(0);
  const { status, send } = useChannel(code, { state: (p) => { const s = p as BuzzState; if (s && s.v === 1) { setState(s); setLastSeen(Date.now()); } } });
  useEffect(() => {
    if (status !== "online") return;
    send("hello", { seat, device } satisfies BuzzHello);
    const id = window.setInterval(() => send("hello", { seat, device } satisfies BuzzHello), 4000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, seat, device]);
  const press = (round: number) => { if (seat !== null) send("press", { round, seat, device } satisfies BuzzPress); };
  return { status, state, press, lastSeen };
}

export function deviceId(): string {
  try {
    const k = "mumu.buzz.device";
    let v = localStorage.getItem(k);
    if (!v) { v = makeCode() + makeCode(); localStorage.setItem(k, v); }
    return v;
  } catch { return makeCode() + makeCode(); }
}
