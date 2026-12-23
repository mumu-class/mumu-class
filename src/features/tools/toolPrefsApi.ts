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
    if (seeded.current || !q.isSuccess || q.data !== null || localOrder.length === 0) return;
    seeded.current = true;
    save.mutate(localOrder);
  }, [q.isSuccess, q.data, localOrder, save]);
  // 讀不到雲端（例如離線）時用這台裝置記住的順序
  return { order: q.data ?? localOrder, save: (order: string[]) => save.mutate(order) };
}
