import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { NoonTimelineEntry } from "../../lib/types";
import { supabase } from "../../lib/supabase";
import { initialState, scheduleLayout, upgradeState, validState, type BoardState } from "./logic/board";

/**
 * 看板資料同步（移植自看板 V2 use-board.ts，改成讀寫 Supabase 的 board_states）。
 * - 雲端是正式資料；這台裝置還沒送出的修改另存在 localStorage，斷線或關頁後下次打開可恢復。
 * - 每 2.5 秒讀一次最新版本，投影畫面因此會跟著老師的修改更新。
 * - 儲存時比對 version：另一台裝置先存過，就停下來讓老師選擇要保留哪一份，不會靜默覆蓋。
 * - 班級還沒有看板資料時，先顯示預設內容；老師第一次修改才寫入雲端。
 */
const recoveryKey = (classId: string) => `mumu.board.recovery.${classId}`;

async function load(classId: string, headcount: number): Promise<{ state: BoardState; version: number }> {
  const { data, error } = await supabase.from("board_states").select("state,version").eq("class_id", classId).maybeSingle();
  if (error) throw new Error("暫時無法載入看板");
  if (!data) return { state: initialState(headcount), version: 0 };
  return { state: upgradeState(data.state), version: data.version as number };
}

/** headcount：班級在籍人數，第一次建立看板時當作期考應到人數的預設值 */
export function useBoard(classId: string, readonly: boolean, headcount: number) {
  const [state, setState] = useState<BoardState | null>(null);
  const [status, setStatus] = useState("正在載入");
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState("");
  const live = useRef<BoardState | null>(null), version = useRef(0), dirty = useRef(false), saving = useRef(false),
    blocked = useRef(false), counter = useRef(0), alive = useRef(false), started = useRef(false);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const key = recoveryKey(classId);
  const remember = useCallback(() => {
    try { localStorage.setItem(key, JSON.stringify({ state: live.current, version: version.current })); } catch { /* 無痕模式寫不進去，只少了離線暫存 */ }
  }, [key]);
  const forget = useCallback(() => { try { localStorage.removeItem(key); } catch { /* 同上 */ } }, [key]);

  const save = useCallback(async () => {
    if (!live.current || !dirty.current || saving.current || blocked.current || readonly) return;
    if (!validState(live.current)) { setStatus("請檢查行程時間"); return; }
    saving.current = true;
    const seq = counter.current;
    setStatus("儲存中");
    try {
      const { data, error } = await supabase.rpc("board_save", { p_class_id: classId, p_state: live.current, p_version: version.current });
      if (error) throw new Error("暫時無法儲存");
      if (data === -1) { blocked.current = true; setConflict(true); setStatus("需要選擇版本"); return; }
      version.current = data as number;
      setError("");
      if (seq === counter.current) { dirty.current = false; forget(); setStatus("已同步"); }
      else { remember(); setStatus("儲存中"); }
    } catch (e) {
      setStatus("等待連線"); setError(e instanceof Error ? e.message : "暫時無法儲存"); remember();
    } finally { saving.current = false; }
  }, [classId, readonly, remember, forget]);

  const refresh = useCallback(async () => {
    if (saving.current) return;
    if (dirty.current) { await save(); return; }
    try {
      const data = await load(classId, headcount);
      if (!alive.current || dirty.current || saving.current) return;
      setError(""); setStatus("已同步");
      let next = data.state;
      if (!validState(next)) throw new Error("看板內容格式不正確，請重新載入。");
      if (!started.current && !readonly) {
        started.current = true;
        try {
          const raw = localStorage.getItem(key);
          const recover = raw ? JSON.parse(raw) as { state: unknown; version: number } : null;
          const recovered = recover ? upgradeState(recover.state) : null;
          if (recover && recovered && validState(recovered)) {
            next = recovered; dirty.current = true; counter.current++;
            if (recover.version !== data.version) { blocked.current = true; setConflict(true); setStatus("需要選擇版本"); }
            else setStatus("恢復未儲存內容");
          }
        } catch { /* 暫存內容壞掉就忽略，以雲端為準 */ }
      }
      if (version.current !== data.version || !live.current || dirty.current) {
        version.current = data.version; live.current = next; setState(next);
      }
    } catch (e) {
      if (alive.current) { setStatus("等待連線"); setError(e instanceof Error ? e.message : "暫時無法連線"); }
    }
  }, [classId, headcount, key, readonly, save]);

  useEffect(() => {
    alive.current = true;
    void refresh();
    const poll = setInterval(() => void refresh(), 2500);
    const focus = () => void refresh();
    const before = (e: BeforeUnloadEvent) => { if (dirty.current) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("online", focus); window.addEventListener("focus", focus); window.addEventListener("beforeunload", before);
    return () => {
      alive.current = false; clearInterval(poll);
      if (pending.current) clearTimeout(pending.current);
      window.removeEventListener("online", focus); window.removeEventListener("focus", focus); window.removeEventListener("beforeunload", before);
    };
  }, [refresh]);

  const update = useCallback((fn: (s: BoardState) => BoardState) => {
    if (!live.current || readonly) return;
    const next = fn(structuredClone(live.current));
    live.current = next; setState(next); dirty.current = true; counter.current++; remember(); setStatus("儲存中");
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(() => void save(), 650);
  }, [readonly, remember, save]);

  const resolve = async (keepLocal: boolean) => {
    try {
      const data = await load(classId, headcount);
      version.current = data.version; blocked.current = false; setConflict(false);
      if (keepLocal) { remember(); await save(); }
      else { dirty.current = false; forget(); live.current = data.state; setState(data.state); setStatus("已同步"); setError(""); }
    } catch { setError("目前無法取得另一個裝置的內容，請稍後重試。"); }
  };

  return { state, status, error, conflict, update, refresh, resolve };
}

/**
 * 午間打卡台的「午餐時序」改為跟著班級看板「午間」的時間行程（老師需求：兩邊只設定一次）。
 * 看板沒有午間行程時回傳 null，打卡台沿用原本在設定頁輸入的時序。
 */
export function useBoardNoonTimeline(classId: string) {
  return useQuery({
    queryKey: ["board-noon-timeline", classId],
    queryFn: async (): Promise<NoonTimelineEntry[] | null> => {
      const { data, error } = await supabase.from("board_states").select("state").eq("class_id", classId).maybeSingle();
      if (error) throw new Error("暫時無法讀取班級看板");
      if (!data) return null;
      const noon = upgradeState(data.state).boards.find((b) => b.kind === "noon");
      if (!noon?.schedule.length) return null;
      return scheduleLayout(noon.schedule).map(({ row }) => ({ time: `${row.start}–${row.end}`, label: row.text || "未命名行程" }));
    },
    refetchInterval: 60_000,
  });
}
