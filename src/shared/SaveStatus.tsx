import { useIsMutating, useQueryClient, type Mutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";

/** 網路等暫時性錯誤才需要重試；業務規則的拒絕（error.rule）已由頁面提示，重試也不會成功 */
const retryable = (m: Mutation<unknown, Error, unknown, unknown>) =>
  m.state.status === "error" && !(m.state.error as { rule?: boolean } | null)?.rule;

/** 右上角儲存狀態：已儲存／儲存中／有 N 筆未儲存（點擊重試） */
export function SaveStatus() {
  const qc = useQueryClient();
  const pending = useIsMutating();
  const [failed, setFailed] = useState(0);

  useEffect(() => {
    const cache = qc.getMutationCache();
    let alive = true;
    const count = () => { if (alive) setFailed(cache.getAll().filter(retryable).length); };
    count();
    // useMutation 在別的元件 render 時就會通知 cache；延到 render 之後再更新，避免 React 的 setState-in-render 警告
    const unsubscribe = cache.subscribe(() => queueMicrotask(count));
    return () => { alive = false; unsubscribe(); };
  }, [qc]);

  const retry = () => {
    qc.getMutationCache().getAll()
      .filter(retryable)
      .forEach((m) => { m.execute(m.state.variables).catch(() => {}); });
  };

  if (failed) {
    return (
      <button onClick={retry} className="rounded-full bg-rose px-3 py-1 text-sm font-bold text-rose-ink">
        ⚠ 有 {failed} 筆未儲存，點此重試
      </button>
    );
  }
  if (pending) return <span className="text-sm text-muted">◌ 儲存中…</span>;
  return <span className="text-sm text-muted"><span className="text-sage">●</span> 已儲存</span>;
}
