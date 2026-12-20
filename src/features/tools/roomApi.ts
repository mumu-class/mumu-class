import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";

/**
 * 課堂互動房間（搶答器「學生用自己的平板」、討論雲）。學生平板不用登入：
 * 只透過 room_peek（看房間狀態）與 room_submit（送出）兩個資料庫函式，看不到任何姓名或班級資料。
 * 省流量：正在搶答／收集答案時，老師 iPad 每 0.8 秒、學生平板每 0.7 秒讀一次；其他時候放慢到 3 秒；
 * 畫面關掉或切到別的分頁時暫停。時間一律用伺服器時間。
 */
export type RoomKind = "buzz" | "cloud";
export type RoomEvent = { id: number; device: string; seat: number | null; kind: "hello" | "press" | "vote" | "answer" | "idea"; round: number; body: string; at: number };
type RawEvent = { id: number; device: string; seat: number | null; kind: RoomEvent["kind"]; round: number; body: string; created_at: string };

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const validCode = (c: string) => /^[A-HJ-NP-Z2-9]{6}$/.test(c);
export const joinUrl = (code: string) => `${window.location.origin}/join/${code}`;

export function deviceId(): string {
  const make = () => Array.from({ length: 12 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join("");
  try {
    const k = "mumu.room.device";
    let v = localStorage.getItem(k);
    if (!v || !/^[A-Za-z0-9]{4,40}$/.test(v)) { v = make(); localStorage.setItem(k, v); }
    return v;
  } catch { return make(); }
}

/** 老師端：沿用這個班級目前開著的房間（換 iPad 也接得上），沒有就在需要時開新的 */
export function useRoomHost<S extends object>(classId: string, kind: RoomKind, enabled: boolean, fast = true) {
  const [room, setRoom] = useState<{ id: string; code: string; state: S; expires: string } | null>(null);
  const [events, setEvents] = useState<RoomEvent[]>([]);
  const [status, setStatus] = useState<"idle" | "loading" | "online" | "error">("idle");
  // 查過「這個班級有沒有開著的房間」之後才可以開新房間（頁面重新載入時要接回原本的房間，不能另開一間）
  const [looked, setLooked] = useState(false);
  const offset = useRef(0); // 伺服器時間 − 本機時間
  const lastId = useRef(0);
  const opening = useRef<Promise<unknown> | null>(null);

  // 找目前開著的房間
  useEffect(() => {
    if (!enabled || room) return;
    let alive = true;
    setStatus("loading");
    supabase.from("class_rooms").select("id,code,state,expires_at").eq("class_id", classId).eq("kind", kind).is("closed_at", null)
      .gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(1).maybeSingle()
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) { setStatus("error"); return; }
        if (data) { lastId.current = 0; setEvents([]); setRoom({ id: data.id, code: data.code, state: data.state as S, expires: data.expires_at }); setStatus("online"); }
        else setStatus("idle");
        setLooked(true);
      });
    return () => { alive = false; };
  }, [enabled, room, classId, kind]);

  // 讀新事件
  useEffect(() => {
    if (!enabled || !room) return;
    let alive = true, busy = false;
    const pull = async () => {
      if (busy || document.hidden) return; busy = true;
      const { data, error } = await supabase.from("room_events").select("id,device,seat,kind,round,body,created_at")
        .eq("room_id", room.id).gt("id", lastId.current).order("id").limit(1000);
      busy = false;
      if (!alive) return;
      if (error) { setStatus("error"); return; }
      setStatus("online");
      const rows = (data ?? []) as RawEvent[];
      if (rows.length) {
        lastId.current = rows[rows.length - 1].id;
        setEvents((e) => [...e, ...rows.map((r) => ({ id: r.id, device: r.device, seat: r.seat, kind: r.kind, round: r.round, body: r.body, at: Date.parse(r.created_at) }))]);
      }
    };
    void pull();
    const id = window.setInterval(pull, fast ? 800 : 3000);
    return () => { alive = false; window.clearInterval(id); };
  }, [enabled, room, fast]);

  const open = useCallback(async (state: S) => {
    if (opening.current) return opening.current;
    const p = (async () => {
      const { data, error } = await supabase.rpc("room_open", { p_class_id: classId, p_kind: kind, p_state: state });
      if (error || !data) { setStatus("error"); return; }
      const d = data as { id: string; code: string; server_now: number };
      offset.current = d.server_now - Date.now();
      lastId.current = 0; setEvents([]);
      setRoom({ id: d.id, code: d.code, state, expires: "" }); setStatus("online");
    })();
    opening.current = p;
    try { await p; } finally { opening.current = null; }
  }, [classId, kind]);

  /** 更新房間狀態；goInMs 有給時，伺服器決定幾毫秒後開始（回傳伺服器時間的 go_at） */
  const setState = useCallback(async (state: S, goInMs?: number): Promise<number | null> => {
    if (!room) return null;
    setRoom((r) => (r ? { ...r, state } : r));
    const { data, error } = await supabase.rpc("room_set_state", { p_room_id: room.id, p_state: state, p_go_in_ms: goInMs ?? null });
    if (error || !data) { setStatus("error"); return null; }
    const d = data as { go_at: number | null; server_now: number };
    offset.current = d.server_now - Date.now();
    return d.go_at ?? null;
  }, [room]);

  const close = useCallback(async () => {
    if (!room) return;
    await supabase.rpc("room_close", { p_room_id: room.id });
    setRoom(null); setEvents([]); lastId.current = 0; setStatus("idle");
  }, [room]);

  return { room, events, status, open, setState, close, serverNow: () => Date.now() + offset.current, offset, canOpen: enabled && looked && !room && status === "idle" };
}

export type PeekState<S> = { kind: RoomKind; version: number; state: S } | null;

/** 學生端：每 0.7 秒看一次房間狀態（版本沒變不重傳） */
export function useRoomGuest<S>(code: string, isFast: (state: S) => boolean = () => true) {
  const [room, setRoom] = useState<PeekState<S> | undefined>(undefined); // undefined＝還在讀；null＝房間不存在或已關閉
  const [offline, setOffline] = useState(false);
  const offset = useRef(0);
  const version = useRef(0);
  const fastFn = useRef(isFast);
  fastFn.current = isFast;
  const fast = !!room && fastFn.current(room.state);
  useEffect(() => {
    if (!validCode(code)) { setRoom(null); return; }
    let alive = true, busy = false, fails = 0;
    const peek = async () => {
      if (busy || document.hidden) return; busy = true;
      const { data, error } = await supabase.rpc("room_peek", { p_code: code, p_since: version.current });
      busy = false;
      if (!alive) return;
      if (error) { fails++; if (fails >= 3) setOffline(true); return; }
      fails = 0; setOffline(false);
      if (!data) { version.current = 0; setRoom(null); return; }
      const d = data as { kind: RoomKind; version: number; server_now: number; state: S | null };
      offset.current = d.server_now - Date.now();
      if (d.state !== null && d.state !== undefined) { version.current = d.version; setRoom({ kind: d.kind, version: d.version, state: d.state }); }
    };
    void peek();
    const id = window.setInterval(peek, fast ? 700 : 3000);
    const wake = () => { if (!document.hidden) void peek(); };
    document.addEventListener("visibilitychange", wake);
    return () => { alive = false; window.clearInterval(id); document.removeEventListener("visibilitychange", wake); };
  }, [code, fast]);
  const submit = useCallback(async (p: { device: string; seat: number | null; kind: RoomEvent["kind"]; round: number; body?: string }) => {
    const { data, error } = await supabase.rpc("room_submit", { p_code: code, p_device: p.device, p_seat: p.seat, p_kind: p.kind, p_round: p.round, p_body: p.body ?? "" });
    if (error) return { ok: false, reason: "offline" } as const;
    return data as { ok: boolean; reason?: string; at?: number };
  }, [code]);
  return { room, offline, submit, serverNow: () => Date.now() + offset.current };
}

/** 學生平板的報到（每 30 秒），老師才知道誰在線上 */
export function useHello(submit: ReturnType<typeof useRoomGuest>["submit"], device: string, seat: number | null, on: boolean) {
  useEffect(() => {
    if (!on) return;
    void submit({ device, seat, kind: "hello", round: 0 });
    const id = window.setInterval(() => { if (!document.hidden) void submit({ device, seat, kind: "hello", round: 0 }); }, 30_000);
    return () => window.clearInterval(id);
  }, [submit, device, seat, on]);
}

/** 老師端：最近 75 秒有報到或有送出的平板（同一台以最後一次為準） */
export function onlineSeats(events: RoomEvent[], now: number): { seats: number[]; dup: number[]; count: number } {
  const last = new Map<string, { seat: number | null; at: number }>();
  for (const e of events) if (e.kind === "hello" || e.seat !== null) last.set(e.device, { seat: e.seat, at: e.at });
  const live = [...last.values()].filter((v) => now - v.at < 75_000);
  const seats = live.map((v) => v.seat).filter((n): n is number => n !== null);
  return { seats: [...new Set(seats)].sort((a, b) => a - b), dup: [...new Set(seats.filter((n, i) => seats.indexOf(n) !== i))], count: live.length };
}
