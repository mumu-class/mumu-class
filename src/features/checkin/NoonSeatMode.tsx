import { useEffect, useRef, useState } from "react";
import { awayLabel, type NoonMarkState, type NoonViewItem, type NoonViewStudent } from "./logic/noon";

const pad2 = (n: number) => String(n).padStart(2, "0");

/**
 * 座號打卡（老師回饋：學生常按到別人的名字）：先點自己的座號，跳出只有自己任務的大按鈕。
 * 學生從頭到尾碰不到別人的名字；打勾圖案只出現在跳出的視窗裡，旁邊有「復原」。
 */
export function NoonSeatGrid({ students, items, mark, locked, onOpen }: {
  students: NoonViewStudent[];
  items: NoonViewItem[];
  mark: (templateId: string, studentId: string) => NoonMarkState;
  locked: boolean;
  onOpen: (s: NoonViewStudent) => void;
}) {
  return (
    <div className="grid grid-cols-5 gap-3 sm:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10" role="group" aria-label="點自己的座號開始打卡">
      {students.map((s) => {
        const done = items.filter((it) => mark(it.template_id, s.student_id).result !== "pending").length;
        const all = items.length > 0 && done === items.length;
        return (
          <button key={s.student_id} type="button" disabled={s.on_leave} onClick={() => onOpen(s)}
            aria-label={`${s.student_no} ${s.name_zh}${s.on_leave ? `，${awayLabel(s)}` : `，完成 ${done} 項，共 ${items.length} 項`}`}
            className={`flex h-24 touch-manipulation flex-col items-center justify-center rounded-xl border-2 text-center font-black transition active:scale-95 disabled:opacity-50 ${
              s.on_leave ? "border-line bg-paper text-muted" : all ? "border-sage-soft bg-sage-soft text-sage" : "border-line bg-sheet text-ink"}`}>
            <span className="text-3xl leading-none tabular-nums">{pad2(s.student_no)}</span>
            <span className="mt-1 max-w-full truncate px-1 text-sm font-bold">{s.name_zh}</span>
            <span className="text-[11px] font-bold text-muted tabular-nums">{s.on_leave ? awayLabel(s) : locked ? `${done}/${items.length}` : all ? "全部完成" : `${done}/${items.length}`}</span>
          </button>
        );
      })}
    </div>
  );
}

/** 跳出的個人打卡視窗：只顯示這位學生的任務。5 秒沒有操作自動關閉，避免下一位同學點到 */
export function NoonPersonalPanel({ student, items, mark, locked, onTap, onUndo, onClose }: {
  student: NoonViewStudent;
  items: NoonViewItem[];
  mark: (templateId: string, studentId: string) => NoonMarkState;
  locked: boolean;
  /** 點任務：未完成→打卡；已完成→取消（會先跳出確認）。onEvent 回傳這次打卡的事件，供「復原」使用 */
  onTap: (item: NoonViewItem, onEvent: (eventId: number) => void) => void;
  onUndo: (item: NoonViewItem, eventId: number, onDone: () => void) => void;
  onClose: () => void;
}) {
  // 這次在視窗裡打的卡：任務 → 事件編號，「復原」用；之前就打過的卡只能「取消」（要確認）
  const [session, setSession] = useState<Record<string, number>>({});
  const timer = useRef<number | undefined>(undefined);
  const touch = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(onClose, 5_000); };
  useEffect(() => { touch(); return () => window.clearTimeout(timer.current); }); // 每次畫面更新（打卡後）重新計時

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" role="dialog" aria-modal="true"
      aria-label={`${student.student_no} ${student.name_zh} 的打卡`} onPointerDown={touch}>
      <div className="card w-full max-w-xl p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-2xl font-black"><span className="tabular-nums">{pad2(student.student_no)}</span> {student.name_zh}</h2>
          <button type="button" className="btn-primary px-5! py-3! text-lg" onClick={onClose}>完成</button>
        </div>
        {locked && <p className="mb-3 text-sm font-bold text-late-ink">已過 17:00，只能查看，不能打卡。</p>}
        <ul className="space-y-2">
          {items.map((it) => {
            const m = mark(it.template_id, student.student_id);
            const done = m.result !== "pending";
            const eventId = session[it.template_id];
            return (
              <li key={it.template_id} className={`flex items-center gap-3 rounded-xl border-2 p-3 ${
                m.result === "ontime" ? "border-sage-soft bg-sage-soft" : m.result === "late" ? "border-late-line bg-late-soft" : "border-line bg-sheet"}`}>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xl font-black">{it.name}</div>
                  <div className="text-sm font-bold text-muted">{it.deadline} 前完成</div>
                </div>
                {!done ? (
                  <button type="button" disabled={locked} className="btn-primary min-w-28 px-5! py-4! text-xl"
                    onClick={() => onTap(it, (id) => setSession((s) => ({ ...s, [it.template_id]: id })))}>打卡</button>
                ) : (
                  <div className="flex items-center gap-2">
                    <span aria-label={m.result === "late" ? "已完成（逾時）" : "已完成"}
                      className={`flex h-14 w-14 items-center justify-center rounded-full text-3xl font-black text-white ${m.result === "late" ? "bg-late" : "bg-sage"}`}>✓</span>
                    {!locked && (eventId ? (
                      <button type="button" className="btn px-4! py-3! text-base"
                        onClick={() => onUndo(it, eventId, () => setSession((s) => { const n = { ...s }; delete n[it.template_id]; return n; }))}>↶ 復原</button>
                    ) : (
                      <button type="button" className="btn px-4! py-3! text-base" onClick={() => onTap(it, () => {})}>取消</button>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-center text-xs text-muted">5 秒沒有操作會自動關閉</p>
      </div>
    </div>
  );
}

/** 取消打卡前的確認（老師需求 B）：兩種打卡畫面都會先問 */
export function NoonCancelConfirm({ student, item, busy, onConfirm, onCancel }: {
  student: NoonViewStudent; item: NoonViewItem; busy: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 p-4" role="alertdialog" aria-modal="true" aria-label="確認取消打卡">
      <div className="card w-full max-w-md p-6 text-center">
        <p className="text-xl font-black">要取消 <span className="tabular-nums">{pad2(student.student_no)}</span> {student.name_zh}</p>
        <p className="mt-1 text-xl font-black">「{item.name}」的打卡嗎？</p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button type="button" className="btn py-4! text-lg" onClick={onCancel}>不要</button>
          <button type="button" className="btn-primary bg-rose-ink py-4! text-lg" disabled={busy} onClick={onConfirm}>確定取消</button>
        </div>
      </div>
    </div>
  );
}
