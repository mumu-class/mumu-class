import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";
import type { CardsRoomState } from "./roomTypes";

/**
 * 大風吹朗讀卡的「遙控器」與「投影畫面」：兩台都是老師登入的裝置，透過這個班級開著的朗讀卡房間同步。
 * 投影畫面每秒讀一次最新的房間；遙控器沒有房間時才開一間（只有遙控器會開，避免兩邊各開一間對不上）。
 */
type Row = { id: string; state: CardsRoomState; version: number };
async function latest(classId: string): Promise<Row | null> {
  const { data, error } = await supabase.from("class_rooms").select("id,state,version").eq("class_id", classId).eq("kind", "cards")
    .is("closed_at", null).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return (data as Row | null) ?? null;
}

export function useCardsScreen(classId: string, on: boolean) {
  const [row, setRow] = useState<Row | null | undefined>(undefined);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    if (!on) return;
    let alive = true, busy = false;
    const pull = async () => {
      if (busy || document.hidden) return; busy = true;
      try { const r = await latest(classId); if (alive) { setRow((old) => (old && r && old.id === r.id && old.version === r.version ? old : r)); setOffline(false); } }
      catch { if (alive) setOffline(true); }
      finally { busy = false; }
    };
    void pull();
    const id = window.setInterval(pull, 1000);
    return () => { alive = false; window.clearInterval(id); };
  }, [classId, on]);
  return { row, offline };
}

export function useCardsRemote(classId: string, on: boolean) {
  const roomId = useRef<string | null>(null);
  const [state, setLocal] = useState<CardsRoomState | null>(null);
  const [status, setStatus] = useState<"loading" | "online" | "error">("loading");
  useEffect(() => {
    if (!on) return;
    let alive = true;
    latest(classId).then((r) => { if (!alive) return; roomId.current = r?.id ?? null; setLocal(r?.state ?? { picked: [], mode: "and", covered: false, revealed: false }); setStatus("online"); })
      .catch(() => alive && setStatus("error"));
    return () => { alive = false; };
  }, [classId, on]);
  const send = useCallback(async (next: CardsRoomState) => {
    setLocal(next);
    try {
      if (!roomId.current) {
        const { data, error } = await supabase.rpc("room_open", { p_class_id: classId, p_kind: "cards", p_state: next });
        if (error) throw error;
        roomId.current = (data as { id: string }).id;
      } else {
        const { error } = await supabase.rpc("room_set_state", { p_room_id: roomId.current, p_state: next, p_go_in_ms: null });
        if (error) throw error;
      }
      setStatus("online");
    } catch { setStatus("error"); }
  }, [classId]);
  return { state, send, status };
}
