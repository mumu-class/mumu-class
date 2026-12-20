import { useEffect, useRef, useState } from "react";
import type { CheckinMark, CheckinTask } from "../../lib/types";
import { visibleMarks } from "./logic/stats";

const pad2 = (n: number) => String(n).padStart(2, "0");

/** 任務打卡的座號模式（比照中午打卡台）：一位學生在每項任務的打卡 */
export type SeatStudent = { student_id: string; student_no: number; name_zh: string };

/** 所有任務裡出現的學生（依座號），移出班級的不列 */
export function seatStudents(tasks: CheckinTask[]): SeatStudent[] {
  const map = new Map<string, SeatStudent>();
  for (const t of tasks) for (const m of visibleMarks(t)) {
    if (!map.has(m.student_id)) map.set(m.student_id, { student_id: m.student_id, student_no: m.student_no, name_zh: m.name_zh });
  }
  return [...map.values()].sort((a, b) => a.student_no - b.student_no);
}

export function markOf(task: CheckinTask, studentId: string): CheckinMark | undefined {
  return visibleMarks(task).find((m) => m.student_id === studentId);
}

/** 座號格子：先點自己的座號，跳出只有自己任務的大按鈕（學生碰不到別人的名字） */
export function TaskSeatGrid({ students, tasks, onOpen }: {
  students: SeatStudent[]; tasks: CheckinTask[]; onOpen: (s: SeatStudent) => void;
}) {
  return (
    <div className="grid grid-cols-5 gap-3 sm:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10" role="group" aria-label="點自己的座號開始打卡">
      {students.map((s) => {
        const mine = tasks.map((t) => markOf(t, s.student_id)).filter((m): m is CheckinMark => !!m);
        const need = mine.filter((m) => m.state !== "exempt");
        const done = need.filter((m) => m.state === "done").length;
        const all = need.length > 0 && done === need.length;
        return (
          <button key={s.student_id} type="button" onClick={() => onOpen(s)}
            aria-label={`${s.student_no} ${s.name_zh}，完成 ${done} 項，共 ${need.length} 項`}
            className={`flex h-24 touch-manipulation flex-col items-center justify-center rounded-xl border-2 text-center font-black transition active:scale-95 ${
              all ? "border-sage-soft bg-sage-soft text-sage" : "border-line bg-sheet text-ink"}`}>
            <span className="text-3xl leading-none tabular-nums">{pad2(s.student_no)}</span>
            <span className="mt-1 max-w-full truncate px-1 text-sm font-bold">{s.name_zh}</span>
            <span className="text-[11px] font-bold text-muted tabular-nums">{need.length === 0 ? "免交" : all ? "全部完成" : `${done}/${need.length}`}</span>
          </button>
        );
      })}
    </div>
  );
}

/** 跳出的個人視窗：只有這位學生的任務。5 秒沒有操作自動關閉，避免下一位同學點到 */
export function TaskPersonalPanel({ student, tasks, onTap, onUndo, onClose }: {
  student: SeatStudent; tasks: CheckinTask[];
  /** 未完成→打卡（onEvent 給這次的事件，供「復原」）；已完成→取消（會先確認） */
  onTap: (task: CheckinTask, mark: CheckinMark, onEvent?: (eventId: number) => void) => void;
  onUndo: (task: CheckinTask, mark: CheckinMark, eventId: number, onDone: () => void) => void;
  onClose: () => void;
}) {
  const [session, setSession] = useState<Record<string, number>>({});
  const timer = useRef<number | undefined>(undefined);
  const touch = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(onClose, 5_000); };
  useEffect(() => { touch(); return () => window.clearTimeout(timer.current); });
  const rows = tasks.map((t) => ({ t, m: markOf(t, student.student_id) })).filter((r): r is { t: CheckinTask; m: CheckinMark } => !!r.m);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" role="dialog" aria-modal="true"
      aria-label={`${student.student_no} ${student.name_zh} 的打卡`} onPointerDown={touch}>
      <div className="card flex max-h-[92vh] w-full max-w-xl flex-col p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-2xl font-black"><span className="tabular-nums">{pad2(student.student_no)}</span> {student.name_zh}</h2>
          <button type="button" className="btn-primary px-5! py-3! text-lg" onClick={onClose}>完成</button>
        </div>
        <ul className="-mx-1 space-y-2 overflow-y-auto px-1" onScroll={touch}>
          {rows.map(({ t, m }) => {
            const eventId = session[t.id];
            return (
              <li key={t.id} className={`flex items-center gap-3 rounded-xl border-2 p-3 ${
                m.state === "done" ? "border-sage-soft bg-sage-soft" : m.state === "exempt" ? "border-line bg-paper" : "border-line bg-sheet"}`}>
                <div className="min-w-0 flex-1">
                  <div className="text-xl font-black break-words">{t.name}</div>
                  {t.note && <div className="text-sm font-bold text-muted">{t.note}</div>}
                </div>
                {m.state === "exempt" ? (
                  <span className="rounded-full bg-line px-4 py-2 text-lg font-black text-muted">免交</span>
                ) : m.state === "pending" ? (
                  <button type="button" className="btn-primary min-w-28 px-5! py-4! text-xl"
                    onClick={() => onTap(t, m, (id) => setSession((s) => ({ ...s, [t.id]: id })))}>打卡</button>
                ) : (
                  <div className="flex items-center gap-2">
                    <span aria-label="已完成" className="flex h-14 w-14 items-center justify-center rounded-full bg-sage text-3xl font-black text-white">✓</span>
                    {eventId ? (
                      <button type="button" className="btn px-4! py-3! text-base"
                        onClick={() => onUndo(t, m, eventId, () => setSession((s) => { const n = { ...s }; delete n[t.id]; return n; }))}>↶ 復原</button>
                    ) : (
                      <button type="button" className="btn px-4! py-3! text-base" onClick={() => onTap(t, m)}>取消</button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
          {rows.length === 0 && <li className="p-3 text-center text-muted">目前沒有任務</li>}
        </ul>
        <p className="mt-3 text-center text-xs text-muted">5 秒沒有操作會自動關閉</p>
      </div>
    </div>
  );
}

/** 取消打卡前的確認 */
export function TaskCancelConfirm({ student, task, busy, onConfirm, onCancel }: {
  student: SeatStudent; task: CheckinTask; busy: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 p-4" role="alertdialog" aria-modal="true" aria-label="確認取消打卡">
      <div className="card w-full max-w-md p-6 text-center">
        <p className="text-xl font-black">要取消 <span className="tabular-nums">{pad2(student.student_no)}</span> {student.name_zh}</p>
        <p className="mt-1 text-xl font-black">「{task.name}」的打卡嗎？</p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button type="button" className="btn py-4! text-lg" onClick={onCancel}>不要</button>
          <button type="button" className="btn-primary bg-rose-ink py-4! text-lg" disabled={busy} onClick={onConfirm}>確定取消</button>
        </div>
      </div>
    </div>
  );
}
