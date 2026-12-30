import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { must, supabase } from "../../lib/supabase";

/**
 * 工具箱排列順序（12/23：所有裝置同步）。存在 tool_prefs，每班一份。
 * 雲端還沒有資料時，沿用這台裝置以前記住的順序（localOrder），並自動存上去一次。
 */
export function useToolOrder(classId: string, localOrder: string[]) {
  const qc = useQueryClient();
  const key = ["tools", "prefs", classId];
  const q = useQuery({
    queryKey: key,
    enabled: !!classId,
    refetchInterval: 30_000,
    queryFn: async (): Promise<string[] | null> => {
      const { data, error } = await supabase.from("tool_prefs").select("tool_order").eq("class_id", classId).maybeSingle();
      if (error) throw error;
      return data ? (data.tool_order as string[]) : null;
    },
  });
  const save = useMutation({
    mutationFn: async (order: string[]) => {
      await must(supabase.from("tool_prefs").upsert({ class_id: classId, tool_order: order }, { onConflict: "class_id" }));
    },
    onMutate: (order) => qc.setQueryData(key, order),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
  const seeded = useRef(false);
  useEffect(() => {
    // 雲端沒有排列（還沒有資料，或只存過大風吹的抽籤範圍）時，用這台裝置記住的順序
    if (seeded.current || !q.isSuccess || (q.data !== null && q.data.length > 0) || localOrder.length === 0) return;
    seeded.current = true;
    save.mutate(localOrder);
  }, [q.isSuccess, q.data, localOrder, save]);
  // 讀不到雲端（例如離線）時用這台裝置記住的順序
  return { order: q.data?.length ? q.data : localOrder, save: (order: string[]) => save.mutate(order) };
}

/**
 * 大風吹朗讀卡的抽籤範圍（12/31：所有裝置同步）。存「不抽的卡」，所以預設全部都抽、以後新增的卡也會自動加入。
 * 讀不到雲端時用這台裝置上一次的設定。
 */
export function useCardsExclude(classId: string) {
  const qc = useQueryClient();
  const key = ["tools", "cardsExclude", classId];
  const LOCAL = "mumu.tools.cards.exclude";
  const local = (): string[] => { try { const v = JSON.parse(localStorage.getItem(LOCAL) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []; } catch { return []; } };
  const q = useQuery({
    queryKey: key,
    enabled: !!classId,
    refetchInterval: 30_000,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase.from("tool_prefs").select("cards_exclude").eq("class_id", classId).maybeSingle();
      if (error) throw error;
      const v = data ? (data.cards_exclude as string[]) : [];
      try { localStorage.setItem(LOCAL, JSON.stringify(v)); } catch { /* */ }
      return v;
    },
  });
  const save = useMutation({
    mutationFn: async (ids: string[]) => {
      await must(supabase.from("tool_prefs").upsert({ class_id: classId, cards_exclude: ids }, { onConflict: "class_id" }));
    },
    onMutate: async (ids) => {
      await qc.cancelQueries({ queryKey: key });
      qc.setQueryData(key, ids);
      try { localStorage.setItem(LOCAL, JSON.stringify(ids)); } catch { /* */ }
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
  return { exclude: q.data ?? local(), save: (ids: string[]) => save.mutate(ids), saving: save.isPending, error: save.isError };
}
