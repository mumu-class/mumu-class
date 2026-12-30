import { useState } from "react";
import { useClassData } from "../../lib/classData";
import type { CheckinTask } from "../../lib/types";
import { Dialog } from "../../shared/Dialog";
import { useToast } from "../../shared/Toast";
import { isRejected, useArchiveTasks, useCreateTask, useDiscardTask, useSetExempt, useUpdateTask } from "./api";
import { visibleMarks } from "./logic/stats";
import { taipeiToday } from "./logic/time";
import { parseNums } from "../homework/logic/parseNums";

/** 新增或編輯一格任務、標免交、單項封存（設計 §7.3、第 24 題）。只有老師能開 */
export function TaskEditor({ slot, task, onClose }: { slot: number; task?: CheckinTask; onClose: () => void }) {
  const { cls } = useClassData();
  const toast = useToast();
  const create = useCreateTask(cls.id);
  const update = useUpdateTask(cls.id);
  const setExempt = useSetExempt(cls.id);
  const archive = useArchiveTasks();
  const discard = useDiscardTask();
  const [name, setName] = useState(task?.name ?? "");
  const [taskDate, setTaskDate] = useState(task?.task_date ?? taipeiToday());
  const [dueDate, setDueDate] = useState(task?.due_date ?? "");
  const [note, setNote] = useState(task?.note ?? "");
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [batch, setBatch] = useState("");

  /** 打一串座號設成免交（12/28 老師需求，比照作業小管家批次勾選）；已完成、已免交的不動 */
  async function batchExempt() {
    if (!task) return;
    const marks = visibleMarks(task);
    const nos = parseNums(batch, marks.map((m) => m.student_no));
    const hit = marks.filter((m) => nos.includes(m.student_no));
    if (!hit.length) { toast("沒有符合的座號"); return; }
    const todo = hit.filter((m) => m.state === "pending");
    const skipped = hit.length - todo.length;
    let fail = 0;
    for (const m of todo) {
      try {
        const r = await setExempt.mutateAsync({ taskId: task.id, studentId: m.student_id, exempt: true });
        if (isRejected(r)) fail++;
      } catch { fail++; }
    }
    setBatch("");
    toast(`已設免交 ${todo.length - fail} 位${skipped ? `（已完成或已免交的 ${skipped} 位不變）` : ""}${fail ? `，${fail} 位沒有存到，請再試一次` : ""}`);
  }

  function save() {
    const fields = { name: name.trim(), task_date: taskDate, due_date: dueDate || null, note: note.trim() };
    if (!fields.name) { toast("請輸入任務名稱"); return; }
    if (!task) {
      create.mutate({ slot, name: fields.name, taskDate: fields.task_date, dueDate: fields.due_date, note: fields.note }, {
        onSuccess: (r) => { if (isRejected(r)) toast(r.rejected); else onClose(); },
      });
    } else {
      update.mutate({ id: task.id, patch: fields }, { onSuccess: onClose });
    }
  }

  function archiveOne() {
    if (!task) return;
    archive.mutate({ taskIds: [task.id], kind: "single" }, {
      onSuccess: (r) => {
        if (isRejected(r)) { toast(r.rejected); return; }
        toast(`已封存「${task.name}」，可在「封存紀錄」查看`);
        onClose();
      },
    });
  }

  function discardOne() {
    if (!task) return;
    discard.mutate(task.id, {
      onSuccess: (r) => { if (isRejected(r)) { toast(r.rejected); return; } toast(`已清除「${task.name}」（沒有封存）`); onClose(); },
      onError: () => toast("清除失敗，請再試一次"),
    });
  }

  return (
    <Dialog title={task ? `編輯任務 ${slot}` : `新增任務 ${slot}`} onClose={onClose} wide>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label" htmlFor="task-name">任務名稱</label>
          <input id="task-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="例：閱讀認證" />
        </div>
        <div>
          <label className="label" htmlFor="task-date">日期</label>
          <input id="task-date" type="date" className="input" value={taskDate} onChange={(e) => setTaskDate(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="task-due">截止日（選填，只顯示）</label>
          <input id="task-due" type="date" className="input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="task-note">說明（選填）</label>
          <input id="task-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      </div>
      <button type="button" className="btn-primary mt-3 w-full py-3" disabled={create.isPending || update.isPending} onClick={save}>
        {task ? "儲存" : "建立任務"}
      </button>

      {task && (
        <>
          <h3 className="mt-5 font-black">免交</h3>
          <p className="mb-2 text-sm text-muted">點名字切換，或一次打一串座號。免交的同學不算進應完成數，也不會出現在缺交總覽。</p>
          <div className="mb-2 flex gap-2">
            <input className="input" inputMode="text" placeholder="批次免交座號，例：1-10,12,15" value={batch} aria-label="批次免交座號"
              onChange={(e) => setBatch(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) void batchExempt(); }} />
            <button type="button" className="btn-primary shrink-0" disabled={!batch.trim() || setExempt.isPending} onClick={() => void batchExempt()}>批次免交</button>
          </div>
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
            {visibleMarks(task).map((m) => (
              <button key={m.student_id} type="button" aria-pressed={m.state === "exempt"}
                className={m.state === "exempt" ? "chip-on" : "chip"}
                onClick={() => setExempt.mutate(
                  { taskId: task.id, studentId: m.student_id, exempt: m.state !== "exempt" },
                  { onSuccess: (r) => { if (isRejected(r)) toast(r.rejected); } },
                )}>
                {m.student_no} {m.name_zh}{m.state === "exempt" ? "・免" : ""}
              </button>
            ))}
          </div>
          <div className="mt-5 border-t border-line pt-4">
            {confirmArchive ? (
              <div className="space-y-2">
                <p className="text-sm">封存「{task.name}」後不能再修改，這一格會清空；紀錄可以在「封存紀錄」查看。</p>
                <div className="flex justify-end gap-2">
                  <button type="button" className="btn" onClick={() => setConfirmArchive(false)}>取消</button>
                  <button type="button" className="btn-primary" disabled={archive.isPending} onClick={archiveOne}>確定封存這一項</button>
                </div>
              </div>
            ) : (
              <button type="button" className="btn w-full" onClick={() => { setConfirmArchive(true); setConfirmDiscard(false); }}>封存這一項</button>
            )}
            {/* 打錯的任務直接清除：不會出現在封存紀錄，所有學生在這一項的打卡一起清掉 */}
            <div className="mt-3">
              {confirmDiscard ? (
                <div className="space-y-2 rounded-lg bg-rose p-3">
                  <p className="text-sm text-rose-ink">確定要清除「{task.name}」嗎？這一項不會封存，全班在這一項的打卡紀錄都會一起刪除，這一格會清空。</p>
                  <div className="flex justify-end gap-2">
                    <button type="button" className="btn" onClick={() => setConfirmDiscard(false)}>取消</button>
                    <button type="button" className="btn-primary bg-rose-ink" disabled={discard.isPending} onClick={discardOne}>確定清除</button>
                  </div>
                </div>
              ) : (
                <button type="button" className="w-full py-2 text-sm font-bold text-rose-ink underline-offset-2 hover:underline" onClick={() => { setConfirmDiscard(true); setConfirmArchive(false); }}>
                  輸入錯了？直接清除這一項（不封存）
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </Dialog>
  );
}
