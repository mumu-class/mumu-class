import { useState } from "react";
import { Link } from "react-router-dom";
import { useClassData } from "../../lib/classData";
import type { CheckinMark, CheckinTask } from "../../lib/types";
import { Dialog } from "../../shared/Dialog";
import { useToast } from "../../shared/Toast";
import { ErrorBox, Loading } from "../../shared/ui";
import { isRejected, useArchiveTasks, useOpenTasks, useSetDone, useUndo } from "./api";
import { useClassroom } from "./classroom";
import { useMorningTransferCatchup } from "./morningApi";
import { countTask, withLiveNames } from "./logic/stats";
import { createTapGuard } from "./logic/tapGuard";
import { TaskCard } from "./TaskCard";
import { TaskEditor } from "./TaskEditor";
import { seatStudents, TaskCancelConfirm, TaskPersonalPanel, TaskSeatGrid, type SeatStudent } from "./TaskSeatMode";

const SLOTS = Array.from({ length: 12 }, (_, i) => i + 1);
type LastAction = { eventId: number; taskId: string; studentId: string; label: string };
const pad2 = (n: number) => String(n).padStart(2, "0");

/** 打卡畫面：座號打卡（先點座號再點自己的任務，比照中午打卡台，預設）或全班名單（原本的畫面）。每台裝置各自記住 */
type Layout = "seat" | "grid";
const LAYOUT_KEY = "mumu.tasks.layout";
function readLayout(): Layout { try { return localStorage.getItem(LAYOUT_KEY) === "grid" ? "grid" : "seat"; } catch { return "seat"; } }
function writeLayout(v: Layout) { try { localStorage.setItem(LAYOUT_KEY, v); } catch { /* 記不住就每次用預設 */ } }

/**
 * 一般任務打卡台（M01）：最多 6 項任務，點名字打卡，再點一次取消。
 * 學生改用今日打卡台打卡，這裡是老師看的細節；每個上課日 17:10 還沒完成的轉到作業小管家並自動封存
 */
export function CheckinBoard() {
  const { cls, allStudents } = useClassData();
  useMorningTransferCatchup(cls.id);
  const q = useOpenTasks(cls.id, true);
  const setDone = useSetDone(cls.id);
  const undo = useUndo(cls.id);
  const archive = useArchiveTasks();
  const { canTeach } = useClassroom();
  const toast = useToast();
  const [guard] = useState(() => createTapGuard());
  // 復原只針對這台裝置最近一次的打卡或取消，下一次操作後就換掉（設計 §6.3）
  const [last, setLast] = useState<LastAction | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [confirmRound, setConfirmRound] = useState(false);
  const [layout, setLayoutState] = useState<Layout>(readLayout);
  const setLayout = (v: Layout) => { setLayoutState(v); writeLayout(v); };
  const [openStudent, setOpenStudent] = useState<string | null>(null);
  const [pendingCancel, setPendingCancel] = useState<{ task: CheckinTask; mark: CheckinMark; s: SeatStudent } | null>(null);

  if (q.error) return <ErrorBox error={q.error} />;
  if (q.isLoading) return <Loading />;
  const tasks = (q.data ?? []).map((t) => withLiveNames(t, allStudents));
  const bySlot = new Map(tasks.map((t) => [t.slot, t]));

  function tap(task: CheckinTask, mark: CheckinMark, onEvent?: (eventId: number) => void, confirmed = false) {
    if (!confirmed && !guard(`${task.id}:${mark.student_id}`)) return;
    setDone.mutate({ taskId: task.id, studentId: mark.student_id, done: mark.state !== "done" }, {
      onSuccess: (r) => {
        if (isRejected(r)) toast(r.rejected);
        else if (r.event_id) {
          setLast({ eventId: r.event_id, taskId: task.id, studentId: mark.student_id, label: `${mark.name_zh} ${task.name}` });
          onEvent?.(r.event_id);
        }
      },
    });
  }

  /** 個人視窗：打卡直接送；取消（之前打過的）要先確認 */
  function seatTap(task: CheckinTask, mark: CheckinMark, onEvent?: (eventId: number) => void) {
    if (mark.state === "done" && !onEvent) {
      setPendingCancel({ task, mark, s: { student_id: mark.student_id, student_no: mark.student_no, name_zh: mark.name_zh } });
      return;
    }
    tap(task, mark, onEvent);
  }

  function seatUndo(task: CheckinTask, mark: CheckinMark, eventId: number, onDone: () => void) {
    undo.mutate({ eventId, taskId: task.id, studentId: mark.student_id }, {
      onSuccess: (r) => { if (isRejected(r)) toast(r.rejected); else { onDone(); if (last?.eventId === eventId) setLast(null); } },
    });
  }

  function runUndo() {
    if (!last || !guard("undo")) return;
    undo.mutate(last, {
      onSuccess: (r) => {
        if (isRejected(r)) toast(r.rejected);
        setLast(null);
      },
    });
  }

  function archiveRound() {
    archive.mutate({ taskIds: tasks.map((t) => t.id), kind: "round" }, {
      onSuccess: (r) => {
        if (isRejected(r)) toast(r.rejected);
        else { toast("已封存本輪紀錄，可在「封存紀錄」查看"); setLast(null); }
        setConfirmRound(false);
      },
    });
  }

  return (
    <>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <button type="button" className="btn py-1" disabled={!last || undo.isPending} onClick={runUndo}>
          ↶ {last ? `復原：${last.label}` : "復原上一步"}
        </button>
        <div className="flex gap-1" role="group" aria-label="打卡畫面">
          <button type="button" className={`${layout === "seat" ? "chip-on" : "chip"} px-2.5! py-1!`} aria-pressed={layout === "seat"} onClick={() => setLayout("seat")}>座號打卡</button>
          <button type="button" className={`${layout === "grid" ? "chip-on" : "chip"} px-2.5! py-1!`} aria-pressed={layout === "grid"} onClick={() => setLayout("grid")}>全班名單</button>
        </div>
        <span className="text-xs text-muted">{layout === "seat" ? "點自己的座號打卡" : "綠色 ✓ 已完成・白色 未完成・灰色「免」免交・點名字打卡，再點一次取消"}・17:10 沒完成的轉到作業小管家</span>
        {canTeach && tasks.length > 0 && (
          <button type="button" className="btn-primary ml-auto py-1" onClick={() => setConfirmRound(true)}>封存本輪紀錄</button>
        )}
      </div>
      {layout === "seat" ? (
        <div className="space-y-3">
          {tasks.length === 0 ? <p className="card p-6 text-center text-muted">目前沒有任務</p>
            : <TaskSeatGrid students={seatStudents(tasks)} tasks={tasks} onOpen={(s) => setOpenStudent(s.student_id)} />}
          {/* 任務一覽（不顯示名字，學生碰不到別人的打卡）；老師可以編輯、新增 */}
          <ul className="grid gap-2 lg:grid-cols-2">
            {SLOTS.map((slot) => {
              const t = bySlot.get(slot);
              if (!t) return canTeach ? (
                <li key={slot}><button type="button" className="btn w-full justify-start text-muted" onClick={() => setEditing(slot)}>{pad2(slot)}・＋ 新增任務</button></li>
              ) : null;
              const { done, total } = countTask(t.checkin_task_marks);
              return (
                <li key={slot} className="card flex items-center gap-2 px-3 py-2">
                  <span className="text-xs text-muted tabular-nums">{pad2(slot)}</span>
                  <span className="min-w-0 flex-1 truncate font-black">{t.name}{t.note && <span className="ml-1 text-sm font-bold text-muted">{t.note}</span>}</span>
                  {t.morning_item_id && <span className="chip shrink-0 text-xs">早上移來</span>}
                  <span className="shrink-0 font-bold tabular-nums">{done}/{total}</span>
                  {done < total && <Link className="shrink-0 text-sm font-bold text-rose-ink" to={`/checkin/missing?task=${t.id}`}>未完成 →</Link>}
                  {canTeach && <button type="button" className="btn px-2 py-1 text-sm" onClick={() => setEditing(slot)}>編輯</button>}
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
      <div className="grid gap-2 lg:grid-cols-2">
        {SLOTS.map((slot) => (
          <TaskCard key={slot} slot={slot} task={bySlot.get(slot)} onTap={tap}
            onEdit={canTeach ? () => setEditing(slot) : undefined}
            onAdd={canTeach ? () => setEditing(slot) : undefined} />
        ))}
      </div>
      )}

      {layout === "seat" && openStudent && (() => {
        const s = seatStudents(tasks).find((x) => x.student_id === openStudent);
        return s ? <TaskPersonalPanel student={s} tasks={tasks} onTap={seatTap} onUndo={seatUndo} onClose={() => setOpenStudent(null)} /> : null;
      })()}
      {pendingCancel && (
        <TaskCancelConfirm student={pendingCancel.s} task={pendingCancel.task} busy={setDone.isPending}
          onCancel={() => setPendingCancel(null)}
          onConfirm={() => { const p = pendingCancel; tap(p.task, p.mark, undefined, true); setPendingCancel(null); }} />
      )}

      {/* 教室模式自動上鎖時，老師的對話框也一起關掉 */}
      {canTeach && editing !== null && (
        <TaskEditor key={editing} slot={editing} task={bySlot.get(editing)} onClose={() => setEditing(null)} />
      )}
      {canTeach && confirmRound && (
        <Dialog title="封存本輪紀錄" onClose={() => setConfirmRound(false)}>
          <p>要封存這 {tasks.length} 項任務嗎？</p>
          <p className="mt-1 font-bold">{tasks.map((t) => t.name).join("、")}</p>
          <p className="mt-2 text-sm text-muted">封存後不能再修改，打卡台會清空；紀錄可以在「封存紀錄」查看。</p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className="btn" onClick={() => setConfirmRound(false)}>取消</button>
            <button type="button" className="btn-primary" disabled={archive.isPending} onClick={archiveRound}>確定封存</button>
          </div>
        </Dialog>
      )}
    </>
  );
}
