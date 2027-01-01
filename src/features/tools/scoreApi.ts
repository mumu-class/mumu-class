import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../../lib/supabase";
import { lastManual, type ScoreLog } from "./logic/tools";

/**
 * 課堂計分器的紀錄（存在資料庫，換裝置也看得到）。只讀「目前這一輪」的有效紀錄（還沒重置、沒有復原）。
 * 畫面開著時每 6 秒重讀一次（另一台裝置加的分也會出現），切到別的分頁時暫停。
 */
const key = (classId: string) => ["scores", classId];

export function useScores(classId: string) {
  return useQuery({
    queryKey: key(classId),
    refetchInterval: 6000,
    queryFn: async (): Promise<ScoreLog[]> => {
      const { data, error } = await supabase.from("score_events").select("id,student_id,delta,created_at,reason,ref_id")
        .eq("class_id", classId).is("cleared_at", null).is("undone_at", null).order("created_at").limit(5000);
      if (error) throw error;
      return (data ?? []).map((r) => ({ id: r.id as string, studentId: r.student_id as string, delta: r.delta as number, at: Date.parse(r.created_at as string), reason: (r.reason as string | null) ?? null, auto: r.ref_id != null }));
    },
  });
}

export function useScoreMutations(classId: string) {
  const qc = useQueryClient();
  const k = key(classId);
  const refresh = () => qc.invalidateQueries({ queryKey: k });
  const add = useMutation({
    mutationFn: async (v: { studentId: string; delta: number; reason?: string | null }) => {
      const { error } = await supabase.rpc("score_add", { p_class_id: classId, p_student_id: v.studentId, p_delta: v.delta, p_reason: v.reason ?? null });
      if (error) throw error;
    },
    // 先顯示在畫面上，存好後再以資料庫為準
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: k });
      const prev = qc.getQueryData<ScoreLog[]>(k);
      qc.setQueryData<ScoreLog[]>(k, (l) => [...(l ?? []), { id: `tmp-${Date.now()}-${Math.random()}`, studentId: v.studentId, delta: v.delta, at: Date.now(), reason: v.reason ?? null }]);
      return { prev };
    },
    onError: (_e, _v, c) => { if (c?.prev) qc.setQueryData(k, c.prev); },
    onSettled: refresh,
  });
  const undo = useMutation({
    mutationFn: async () => { const { error } = await supabase.rpc("score_undo", { p_class_id: classId }); if (error) throw error; },
    onMutate: async () => { await qc.cancelQueries({ queryKey: k }); qc.setQueryData<ScoreLog[]>(k, (l) => { const x = lastManual(l ?? []); return (l ?? []).filter((e) => e !== x); }); },
    onSettled: refresh,
  });
  const reset = useMutation({
    mutationFn: async () => { const { error } = await supabase.rpc("score_reset", { p_class_id: classId }); if (error) throw error; },
    onSettled: refresh,
  });
  return { add, undo, reset };
}

/** 笑臉、加或扣、每次幾分：存在資料庫，所有裝置同步（每 3 秒重讀；讀不到時用預設值） */
/** reason：目前選的加分原因（null＝不記原因），所有裝置同步 */
export type ScoreSettings = { smiles: number; step: number; sign: "plus" | "minus"; reason: string | null };
const DEFAULT_SETTINGS: ScoreSettings = { smiles: 0, step: 1, sign: "plus", reason: null };
const skey = (classId: string) => ["score-settings", classId];

export function useScoreSettings(classId: string) {
  const qc = useQueryClient();
  const k = skey(classId);
  const q = useQuery({
    queryKey: k,
    refetchInterval: 3000,
    queryFn: async (): Promise<ScoreSettings> => {
      const { data, error } = await supabase.from("score_settings").select("smiles,step,sign,reason").eq("class_id", classId).maybeSingle();
      if (error) throw error;
      return data ? { smiles: data.smiles as number, step: data.step as number, sign: data.sign as "plus" | "minus", reason: (data.reason as string | null) ?? null } : DEFAULT_SETTINGS;
    },
  });
  const save = useMutation({
    mutationFn: async (v: ScoreSettings) => {
      const { error } = await supabase.from("score_settings").upsert({ class_id: classId, ...v }, { onConflict: "class_id" });
      if (error) throw error;
    },
    onMutate: async (v) => { await qc.cancelQueries({ queryKey: k }); const prev = qc.getQueryData<ScoreSettings>(k); qc.setQueryData(k, v); return { prev }; },
    onError: (_e, _v, c) => { if (c?.prev) qc.setQueryData(k, c.prev); },
    onSettled: () => qc.invalidateQueries({ queryKey: k }),
  });
  const cur = q.data ?? DEFAULT_SETTINGS;
  const set = (patch: Partial<ScoreSettings>) => save.mutate({ ...cur, ...patch });
  return { settings: cur, set, error: save.error };
}
