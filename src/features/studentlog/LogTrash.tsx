import { useState } from "react";
import { ConfirmByTyping } from "../../shared/ConfirmByTyping";
import { useToast } from "../../shared/Toast";
import { Empty } from "../../shared/ui";
import { fmtDateTime } from "../checkin/logic/time";
import { RuleError, usePurgeLogs, useRestoreLog } from "./api";
import { useLogData } from "./LogData";
import { CategoryTag, ConfirmDialog, Panel } from "./parts";

/** 回收桶（PRD F08-03）：永久保留，直到手動清除。不納入統計與匯出 */
export function LogTrash() {
  const { logs, label } = useLogData();
  const toast = useToast();
  const restore = useRestoreLog();
  const purge = usePurgeLogs();
  const [purging, setPurging] = useState<string | null>(null);
  const [purgeAll, setPurgeAll] = useState(false);
  const rows = logs.filter((r) => r.deleted_at).sort((a, b) => b.deleted_at!.localeCompare(a.deleted_at!));
  const fail = (e: unknown) => toast(e instanceof RuleError ? e.message : "操作失敗，請再試一次");
  const target = rows.find((r) => r.id === purging);

  return (
    <Panel title={`回收桶（${rows.length} 筆）`} right={
      <button type="button" className="btn-danger" disabled={!rows.length} onClick={() => setPurgeAll(true)}>清空回收桶</button>
    }>
      <p className="mb-2 text-sm text-muted">回收桶的紀錄會一直保留，直到手動永久刪除；不列入統計與一般匯出。還原後立即重新計入。</p>
      {!rows.length ? <Empty>回收桶目前沒有紀錄</Empty> : rows.map((r) => (
        <div key={r.id} className="border-b border-line py-3 last:border-b-0">
          <div className="flex flex-wrap items-center gap-2">
            <b>{label(r)}</b><CategoryTag c={r.category} /><span className="text-xs text-muted">{r.event_date}</span>
          </div>
          <p className="my-1.5 whitespace-pre-wrap break-words">{r.content}</p>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted">{fmtDateTime(r.deleted_at!)} 移到回收桶</span>
            <div className="flex gap-2">
              <button type="button" className="btn px-2.5 py-1 text-sm" disabled={restore.isPending}
                onClick={() => restore.mutate(r.id, { onSuccess: () => toast("已還原，重新計入統計"), onError: fail })}>還原</button>
              <button type="button" className="btn-danger px-2.5 py-1 text-sm" onClick={() => setPurging(r.id)}>永久刪除</button>
            </div>
          </div>
        </div>
      ))}
      {target && (
        <ConfirmDialog title="永久刪除這筆紀錄？" danger confirmLabel="永久刪除" busy={purge.isPending} onCancel={() => setPurging(null)}
          onConfirm={() => purge.mutate([target.id], { onSuccess: () => { setPurging(null); toast("已永久刪除"); }, onError: fail })}>
          <p>{label(target)}・{target.event_date}</p>
          <p className="font-bold text-rose-ink">此動作無法復原，刪除後不能再從回收桶還原。</p>
        </ConfirmDialog>
      )}
      {purgeAll && (
        <ConfirmByTyping title={`永久刪除回收桶全部 ${rows.length} 筆？此動作無法復原`} phrase="清空回收桶" onCancel={() => setPurgeAll(false)}
          onConfirm={() => purge.mutate(rows.map((r) => r.id), {
            onSuccess: (n) => { setPurgeAll(false); toast(`已永久刪除 ${n as number} 筆`); },
            onError: (e) => { setPurgeAll(false); fail(e); },
          })} />
      )}
    </Panel>
  );
}
