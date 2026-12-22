import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { supabase } from "../../lib/supabase";

/**
 * 抽籤的名單狀態（老師需求 2026-12-21）：存在資料庫，所有裝置同步（每 3 秒重讀）。
 * - 請假：三種畫面共用，只算當天（date 不是今天就當作沒有，隔天自動清空）
 * - 已抽過、不抽、剛剛抽到、最後一次結果：轉盤／抽籤筒／禮物盒各自一份，保留到按「重新開始」
 * 讀不到資料庫時（例如網路斷了），照樣可以抽，只是不同步。
 */
export type LotteryView = "wheel" | "tube" | "gift";
export type LotteryResult = { label: string; sub: string; group?: number };
export type ViewState = { drawn: string[]; groups: number[]; skip: string[]; history: LotteryResult[]; result: LotteryResult | null };
export type LotteryState = { leave: { date: string; ids: string[] } | null; views: Partial<Record<LotteryView, ViewState>> };

export const EMPTY_VIEW: ViewState = { drawn: [], groups: [], skip: [], history: [], result: null };
const EMPTY: LotteryState = { leave: null, views: {} };

export function viewOf(s: LotteryState, v: LotteryView): ViewState {
  return { ...EMPTY_VIEW, ...(s.views[v] ?? {}) };
}

/** 讀進來的資料可能不完整（舊版或手動改過），整理成固定的樣子 */
export function normalize(raw: unknown): LotteryState {
  if (!raw || typeof raw !== "object") return EMPTY;
  const r = raw as Partial<LotteryState>;
  const views: LotteryState["views"] = {};
  for (const v of ["wheel", "tube", "gift"] as const) {
    const x = r.views?.[v];
    if (x && typeof x === "object") {
      views[v] = {
        drawn: Array.isArray(x.drawn) ? x.drawn.filter((i) => typeof i === "string") : [],
        groups: Array.isArray(x.groups) ? x.groups.filter((i) => typeof i === "number") : [],
        skip: Array.isArray(x.skip) ? x.skip.filter((i) => typeof i === "string") : [],
        history: Array.isArray(x.history) ? x.history.slice(0, 30) : [],
        result: x.result && typeof x.result === "object" ? x.result : null,
      };
    }
  }
  const leave = r.leave && typeof r.leave.date === "string" && Array.isArray(r.leave.ids) ? { date: r.leave.date, ids: r.leave.ids } : null;
  return { leave, views };
}

/** 今天的請假（不是今天登記的就當作沒有） */
export function leaveToday(s: LotteryState, today: string): string[] | null {
  return s.leave && s.leave.date === today ? s.leave.ids : null;
}

const key = (classId: string) => ["lottery-state", classId];

export function useLotteryState(classId: string) {
  const qc = useQueryClient();
  const k = key(classId);
  // 寫入還沒完成時，不讓定時重讀把畫面蓋回舊的
  const writing = useRef(0);
  const q = useQuery({
    queryKey: k,
    refetchInterval: 3000,
    queryFn: async (): Promise<LotteryState> => {
      if (writing.current > 0) return qc.getQueryData<LotteryState>(k) ?? EMPTY;
      const { data, error } = await supabase.from("lottery_states").select("state").eq("class_id", classId).maybeSingle();
      if (error) throw error;
      return normalize(data?.state);
    },
  });
  const save = useMutation({
    mutationFn: async (state: LotteryState) => {
      const { error } = await supabase.from("lottery_states").upsert({ class_id: classId, state }, { onConflict: "class_id" });
      if (error) throw error;
    },
    onMutate: () => { writing.current += 1; },
    onSettled: () => { writing.current = Math.max(0, writing.current - 1); if (!writing.current) void qc.invalidateQueries({ queryKey: k }); },
  });
  const state = q.data ?? EMPTY;
  /** 用最新的狀態算出新狀態（畫面先變，再寫進資料庫） */
  const update = (f: (s: LotteryState) => LotteryState) => {
    const next = f(qc.getQueryData<LotteryState>(k) ?? state);
    qc.setQueryData(k, next);
    save.mutate(next);
  };
  return { state, update, loaded: q.isSuccess || q.isError };
}
