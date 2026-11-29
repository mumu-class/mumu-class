import { useState } from "react";
import { useClassData } from "../../lib/classData";
import type { LogCategory, LogShortcut } from "../../lib/types";
import { useToast } from "../../shared/Toast";
import { RuleError, useShortcutMutations } from "./api";
import { useLogData } from "./LogData";
import { AddShortcutDialog } from "./LogNew";
import { CATEGORIES } from "./logic/categories";
import { CategoryTag, ConfirmDialog, Panel } from "./parts";

/** 快捷事件管理（PRD F05-01）：依分類新增、修改、刪除、排序、移至最前。只影響之後的登記 */
export function LogShortcuts() {
  const { cls } = useClassData();
  const { shortcuts } = useLogData();
  const m = useShortcutMutations(cls.id);
  const toast = useToast();
  const [dialog, setDialog] = useState<{ category: LogCategory; edit?: LogShortcut } | null>(null);
  const [removing, setRemoving] = useState<LogShortcut | null>(null);
  const fail = (e: unknown) => toast(e instanceof RuleError ? e.message : "儲存失敗，請再試一次");

  const move = (list: LogShortcut[], from: number, to: number) => {
    const ids = list.map((s) => s.id);
    const [x] = ids.splice(from, 1);
    ids.splice(to, 0, x);
    m.reorder.mutate(ids, { onError: fail });
  };

  return (
    <Panel title="常用事件快捷管理">
      <p className="mb-3 text-sm text-muted">修改、刪除或排序只影響之後的快捷選項，已儲存的紀錄文字完全不變。</p>
      {CATEGORIES.map((c) => {
        const list = shortcuts.filter((s) => s.category === c.key);
        return (
          <div key={c.key} className="border-b border-line py-3 last:border-b-0">
            <div className="mb-2 flex items-center justify-between">
              <CategoryTag c={c.key} />
              <button type="button" className="btn px-2.5 py-1 text-sm" onClick={() => setDialog({ category: c.key })}>＋ 新增</button>
            </div>
            {!list.length && <p className="text-sm text-muted">尚無快捷事件</p>}
            {list.map((s, i) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-1">
                <span>{s.label}</span>
                <div className="flex flex-wrap gap-1">
                  <button type="button" className="btn px-2 py-1 text-sm" disabled={i === 0 || m.reorder.isPending} onClick={() => move(list, i, 0)} aria-label={`把 ${s.label} 移至最前`}>置頂</button>
                  <button type="button" className="btn px-2 py-1 text-sm" disabled={i === 0 || m.reorder.isPending} onClick={() => move(list, i, i - 1)} aria-label={`把 ${s.label} 上移`}>↑</button>
                  <button type="button" className="btn px-2 py-1 text-sm" disabled={i === list.length - 1 || m.reorder.isPending} onClick={() => move(list, i, i + 1)} aria-label={`把 ${s.label} 下移`}>↓</button>
                  <button type="button" className="btn px-2 py-1 text-sm" onClick={() => setDialog({ category: c.key, edit: s })}>修改</button>
                  <button type="button" className="btn-danger px-2 py-1 text-sm" onClick={() => setRemoving(s)}>刪除</button>
                </div>
              </div>
            ))}
          </div>
        );
      })}
      {dialog && <AddShortcutDialog category={dialog.category} editId={dialog.edit?.id} initial={dialog.edit?.label} onClose={() => setDialog(null)} />}
      {removing && (
        <ConfirmDialog title="刪除這個快捷事件？" danger confirmLabel="刪除" busy={m.remove.isPending} onCancel={() => setRemoving(null)}
          onConfirm={() => m.remove.mutate(removing.id, { onSuccess: () => { setRemoving(null); toast("已刪除快捷事件"); }, onError: fail })}>
          <p>「{removing.label}」</p>
          <p className="text-muted">不影響已用這個快捷儲存的紀錄。</p>
        </ConfirmDialog>
      )}
    </Panel>
  );
}
