import { useEffect, useMemo, useRef, useState } from "react";
import { SUBJECTS, useClassData } from "../../lib/classData";
import type { Student } from "../../lib/types";
import { ErrorBox, Loading } from "../../shared/ui";
import { useToast } from "../../shared/Toast";
import { isRejected } from "./api";
import { useClassroom } from "./classroom";
import {
  BAG_NAME, MORNING_DEADLINE, SUBMIT_GROUP, morningMissing, sortItems, type MorningDay, type MorningItem,
} from "./logic/morning";
import { morningToday, useMorningDay, useMorningDefaults, useMorningMutations, useMorningTransferCatchup } from "./morningApi";

const pad2 = (n: number) => String(n).padStart(2, "0");
const hhmm = (t: string) => t.slice(0, 5);

/**
 * 早上打卡台（老師需求 2026-12-19）：學生先點自己的座號，跳出自己的項目逐項打勾；
 * 09:55（可改）前算準時，之後算逾時；17:00 把當天加項沒完成的人記到作業小管家（缺交）。
 */
export function MorningBoard() {
  const { cls, students } = useClassData();
  const date = morningToday();
  const { classroom, unlocked } = useClassroom();
  const teacher = !classroom || unlocked;
  useMorningTransferCatchup(cls.id);
  const day = useMorningDay(cls.id, date, true);
  const defaults = useMorningDefaults(cls.id, date);
  const m = useMorningMutations(cls.id, date);
  const autoTried = useRef(false);

  // 上學日自動建立今天（已存在就不會動到）；不是上學日由老師按按鈕建立
  useEffect(() => {
    if (autoTried.current || day.isLoading || day.data !== null || !defaults.data || defaults.data.isSchoolDay !== true) return;
    autoTried.current = true;
    m.create.mutate(defaults.data.items);
  }, [day.isLoading, day.data, defaults.data, m.create]);

  if (day.error) return <ErrorBox error={day.error} />;
  if (day.isLoading) return <Loading />;
  if (!day.data) {
    return (
      <div className="card p-6 text-center">
        <p className="text-lg font-bold">今天（{date}）還沒有早上打卡台。</p>
        {defaults.error ? <p className="mt-2 text-sm text-muted">讀不到規劃表，會只放「{BAG_NAME}」與「聯絡簿」。</p>
          : defaults.data?.isSchoolDay === false ? <p className="mt-2 text-sm text-muted">規劃表上今天不是上學日。</p> : null}
        {teacher ? (
          <button type="button" className="btn-primary mt-4" disabled={m.create.isPending || (!defaults.data && !defaults.error)}
            onClick={() => m.create.mutate(defaults.data?.items ?? [{ kind: "bag", name: BAG_NAME }, { kind: "submit", name: "聯絡簿" }])}>
            {m.create.isPending ? "建立中…" : "建立今天的早上打卡台"}
          </button>
        ) : <p className="mt-2 text-sm text-muted">請老師解鎖後建立。</p>}
      </div>
    );
  }
  return <MorningToday day={day.data} students={students} teacher={teacher} m={m} freshBag={defaults.data?.items[0]?.detail} />;
}

type Mut = ReturnType<typeof useMorningMutations>;

function MorningToday({ day, students, teacher, m, freshBag }: { day: MorningDay; students: Student[]; teacher: boolean; m: Mut; freshBag?: string }) {
  const toast = useToast();
  const items = useMemo(() => sortItems(day.morning_items), [day.morning_items]);
  const done = useMemo(() => new Map(day.morning_marks.map((x) => [`${x.item_id}|${x.student_id}`, x])), [day.morning_marks]);
  const leave = useMemo(() => new Set(day.morning_leaves.map((l) => l.student_id)), [day.morning_leaves]);
  const [open, setOpen] = useState<Student | null>(null);
  const [pendingCancel, setPendingCancel] = useState<{ item: MorningItem; s: Student } | null>(null);
  const locked = day.status !== "open";
  const deadline = items[0]?.deadline ? hhmm(items[0].deadline) : MORNING_DEADLINE;
  const bag = items.find((i) => i.kind === "bag");

  const tap = async (item: MorningItem, s: Student, isDone: boolean, onOk?: () => void) => {
    const r = await m.setDone.mutateAsync({ itemId: item.id, studentId: s.id, done: !isDone }).catch(() => null);
    if (!r) { toast("沒有存到，請再按一次"); return; }
    if (isRejected(r)) { toast(r.rejected); return; }
    onOk?.();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 className="text-2xl font-black">早上打卡台</h2>
        <span className="font-bold text-muted">{day.date}・{deadline} 前完成算準時</span>
        {locked && <span className="chip">已過 17:00，已記到作業小管家</span>}
      </div>

      {bag && (
        <section className="card border-2 border-gold-soft p-4">
          <h3 className="text-lg font-black">🎒 {BAG_NAME}</h3>
          <p className="mt-1 whitespace-pre-line text-lg leading-relaxed">{bag.detail || "（規劃表今天沒有作業總覽）"}</p>
          {teacher && !locked && freshBag !== undefined && freshBag !== bag.detail && (
            <button type="button" className="btn mt-2 px-3! py-1! text-sm" disabled={m.update.isPending}
              onClick={() => m.update.mutateAsync({ itemId: bag.id, name: bag.name, detail: freshBag }).then((r) => { if (isRejected(r)) toast(r.rejected); else toast("已依規劃表更新"); }, () => toast("沒有存到，請再試一次"))}>
              規劃表有變動，重新帶入
            </button>
          )}
        </section>
      )}

      <MorningSeatGrid students={students} items={items} done={done} leave={leave} onOpen={setOpen} />

      {teacher && <MorningTeacher day={day} items={items} students={students} m={m} locked={locked} deadline={deadline} />}

      {open && (
        <MorningPanel student={open} items={items} done={done} locked={locked}
          onTap={(it, isDone, onOk) => {
            if (isDone && !onOk) { setPendingCancel({ item: it, s: open }); return; }
            tap(it, open, isDone, onOk);
          }}
          onClose={() => setOpen(null)} />
      )}
      {pendingCancel && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 p-4" role="alertdialog" aria-modal="true" aria-label="確認取消打卡">
          <div className="card w-full max-w-md p-6 text-center">
            <p className="text-xl font-black">要取消 <span className="tabular-nums">{pad2(pendingCancel.s.student_no)}</span> {pendingCancel.s.name_zh}</p>
            <p className="mt-1 text-xl font-black">「{pendingCancel.item.name}」的打卡嗎？</p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button type="button" className="btn py-4! text-lg" onClick={() => setPendingCancel(null)}>不要</button>
              <button type="button" className="btn-primary bg-rose-ink py-4! text-lg" disabled={m.setDone.isPending}
                onClick={() => { const p = pendingCancel; tap(p.item, p.s, true, () => setPendingCancel(null)); }}>確定取消</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MorningSeatGrid({ students, items, done, leave, onOpen }: {
  students: Student[]; items: MorningItem[]; done: Map<string, { result: string }>; leave: Set<string>; onOpen: (s: Student) => void;
}) {
  return (
    <div className="grid grid-cols-5 gap-3 sm:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10" role="group" aria-label="點自己的座號開始打卡">
      {students.map((s) => {
        const onLeave = leave.has(s.id);
        const marks = items.map((it) => done.get(`${it.id}|${s.id}`));
        const n = marks.filter(Boolean).length;
        const all = items.length > 0 && n === items.length;
        const late = marks.some((x) => x?.result === "late");
        return (
          <button key={s.id} type="button" disabled={onLeave} onClick={() => onOpen(s)}
            aria-label={`${s.student_no} ${s.name_zh}${onLeave ? "，請假" : `，完成 ${n} 項，共 ${items.length} 項`}`}
            className={`flex h-24 touch-manipulation flex-col items-center justify-center rounded-xl border-2 text-center font-black transition active:scale-95 disabled:opacity-50 ${
              onLeave ? "border-line bg-paper text-muted" : all ? (late ? "border-orange-300 bg-orange-100 text-orange-800" : "border-sage-soft bg-sage-soft text-sage") : "border-line bg-sheet text-ink"}`}>
            <span className="text-3xl leading-none tabular-nums">{pad2(s.student_no)}</span>
            <span className="mt-1 max-w-full truncate px-1 text-sm font-bold">{s.name_zh}</span>
            <span className="text-[11px] font-bold text-muted tabular-nums">{onLeave ? "請假" : all ? "全部完成" : `${n}/${items.length}`}</span>
          </button>
        );
      })}
    </div>
  );
}

/** 個人視窗：只有自己的項目；繳交的每一項分開打勾。5 秒沒有操作自動關閉 */
function MorningPanel({ student, items, done, locked, onTap, onClose }: {
  student: Student; items: MorningItem[]; done: Map<string, { result: string }>; locked: boolean;
  /** onOk 有給＝這次視窗裡的打卡／復原；沒給的取消要先確認 */
  onTap: (it: MorningItem, isDone: boolean, onOk?: () => void) => void;
  onClose: () => void;
}) {
  const [session, setSession] = useState<Set<string>>(new Set());
  const timer = useRef<number | undefined>(undefined);
  const touch = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(onClose, 5_000); };
  useEffect(() => { touch(); return () => window.clearTimeout(timer.current); });
  const groups: [string, MorningItem[]][] = [
    [BAG_NAME, items.filter((i) => i.kind === "bag")],
    [SUBMIT_GROUP, items.filter((i) => i.kind === "submit")],
    ["今天加做", items.filter((i) => i.kind === "extra")],
  ];
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" role="dialog" aria-modal="true"
      aria-label={`${student.student_no} ${student.name_zh} 的打卡`} onPointerDown={touch}>
      <div className="card flex max-h-[92vh] w-full max-w-xl flex-col p-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-2xl font-black"><span className="tabular-nums">{pad2(student.student_no)}</span> {student.name_zh}</h2>
          <button type="button" className="btn-primary px-5! py-3! text-lg" onClick={onClose}>完成</button>
        </div>
        {locked && <p className="mb-2 text-sm font-bold text-orange-700">已過 17:00，只能查看。</p>}
        <div className="-mx-1 space-y-3 overflow-y-auto px-1" onScroll={touch}>
          {groups.filter(([, list]) => list.length).map(([title, list]) => (
            <section key={title}>
              {title !== BAG_NAME && <h3 className="mb-1 text-sm font-black text-muted">{title}</h3>}
              <ul className="space-y-2">
                {list.map((it) => {
                  const mk = done.get(`${it.id}|${student.id}`);
                  const mine = session.has(it.id);
                  return (
                    <li key={it.id} className={`flex items-center gap-3 rounded-xl border-2 p-3 ${
                      mk?.result === "ontime" ? "border-sage-soft bg-sage-soft" : mk?.result === "late" ? "border-orange-300 bg-orange-100" : "border-line bg-sheet"}`}>
                      <div className="min-w-0 flex-1">
                        <div className="text-xl font-black break-words">{it.name}</div>
                        {it.kind === "extra" && it.detail && <div className="text-sm font-bold text-muted">{it.detail}</div>}
                      </div>
                      {!mk ? (
                        <button type="button" disabled={locked} className="btn-primary min-w-24 px-5! py-4! text-xl"
                          onClick={() => onTap(it, false, () => setSession((s) => new Set(s).add(it.id)))}>打卡</button>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span aria-label={mk.result === "late" ? "已完成（逾時）" : "已完成"}
                            className={`flex h-14 w-14 items-center justify-center rounded-full text-3xl font-black text-white ${mk.result === "late" ? "bg-orange-500" : "bg-sage"}`}>✓</span>
                          {!locked && (mine ? (
                            <button type="button" className="btn px-4! py-3! text-base"
                              onClick={() => onTap(it, true, () => setSession((s) => { const n = new Set(s); n.delete(it.id); return n; }))}>↶ 復原</button>
                          ) : (
                            <button type="button" className="btn px-4! py-3! text-base" onClick={() => onTap(it, true)}>取消</button>
                          ))}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
        <p className="mt-3 text-center text-xs text-muted">5 秒沒有操作會自動關閉</p>
      </div>
    </div>
  );
}

/** 老師的工具：還沒完成名單、編輯今天的項目、請假、期限 */
function MorningTeacher({ day, items, students, m, locked, deadline }: {
  day: MorningDay; items: MorningItem[]; students: Student[]; m: Mut; locked: boolean; deadline: string;
}) {
  const toast = useToast();
  const { items: hwItems } = useClassData();
  const missing = useMemo(() => morningMissing(day, students), [day, students]);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState({ name: "", detail: "" });
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [submitName, setSubmitName] = useState("");
  const [pick, setPick] = useState("");
  const [extraNote, setExtraNote] = useState("");
  const [typed, setTyped] = useState("");
  const [dl, setDl] = useState(deadline);
  const leave = new Set(day.morning_leaves.map((l) => l.student_id));
  const result = (r: unknown, ok: string) => { if (isRejected(r)) toast(r.rejected); else toast(ok); };
  const fail = () => toast("沒有存到，請再試一次");
  const pickedItem = hwItems.find((i) => i.id === pick);

  const addExtra = () => {
    if (pickedItem) {
      m.add.mutateAsync({ dayId: day.id, kind: "extra", name: `${pickedItem.name}${extraNote.trim() ? ` ${extraNote.trim()}` : ""}`.slice(0, 60), detail: extraNote.trim(), homeworkItemId: pickedItem.id })
        .then((r) => { result(r, "已加入"); setPick(""); setExtraNote(""); }, fail);
    } else if (typed.trim()) {
      m.add.mutateAsync({ dayId: day.id, kind: "extra", name: typed.trim().slice(0, 60) })
        .then((r) => { result(r, "已加入"); setTyped(""); }, fail);
    }
  };

  return (
    <section className="card space-y-5 p-4">
      <div>
        <h3 className="text-lg font-black">還沒完成（{missing.length} 人）</h3>
        {missing.length === 0 ? <p className="text-sm text-muted">全部完成 🎉</p> : (
          <ul className="mt-1 space-y-1 text-sm">
            {missing.map((r) => (
              <li key={r.student.id}><b className="tabular-nums">{pad2(r.student.student_no)} {r.student.name_zh}</b>：{r.items.map((i) => i.name).join("、")}</li>
            ))}
          </ul>
        )}
      </div>

      {!locked && (
        <>
          <div>
            <h3 className="text-lg font-black">今天的項目</h3>
            <ul className="mt-2 space-y-2">
              {items.map((it) => (
                <li key={it.id} className="rounded-lg border border-line p-2">
                  {editing === it.id ? (
                    <div className="space-y-2">
                      <input className="input" maxLength={60} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} aria-label="名稱" />
                      {it.kind !== "submit" && <textarea className="input" rows={it.kind === "bag" ? 3 : 1} maxLength={600} value={draft.detail}
                        onChange={(e) => setDraft({ ...draft, detail: e.target.value })} aria-label="內容" />}
                      <div className="flex gap-2">
                        <button type="button" className="btn-primary" disabled={!draft.name.trim() || m.update.isPending}
                          onClick={() => m.update.mutateAsync({ itemId: it.id, name: draft.name.trim(), detail: draft.detail }).then((r) => { result(r, "已儲存"); setEditing(null); }, fail)}>儲存</button>
                        <button type="button" className="btn" onClick={() => setEditing(null)}>取消</button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="chip">{it.kind === "bag" ? "書包" : it.kind === "submit" ? "繳交" : "加做"}</span>
                      <span className="min-w-0 flex-1 font-bold">{it.name}{it.kind === "extra" && it.homework_item_id === null && <span className="ml-1 text-xs text-muted">（自己打的）</span>}</span>
                      <button type="button" className="btn px-3! py-1! text-sm" onClick={() => { setEditing(it.id); setDraft({ name: it.name, detail: it.detail }); }}>修改</button>
                      {it.kind !== "bag" && (confirmDel === it.id ? (
                        <>
                          <button type="button" className="btn-primary bg-rose-ink px-3! py-1! text-sm" disabled={m.discard.isPending}
                            onClick={() => m.discard.mutateAsync(it.id).then((r) => { result(r, `已清除「${it.name}」（沒有封存）`); setConfirmDel(null); }, fail)}>確定清除</button>
                          <button type="button" className="btn px-3! py-1! text-sm" onClick={() => setConfirmDel(null)}>不要</button>
                        </>
                      ) : (
                        <button type="button" className="btn px-3! py-1! text-sm text-rose-ink" onClick={() => setConfirmDel(it.id)}>直接清除</button>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <h4 className="font-black">加一項要繳交的</h4>
              <div className="mt-1 flex gap-2">
                <input className="input" maxLength={60} placeholder="例：國習 L4" value={submitName} onChange={(e) => setSubmitName(e.target.value)} />
                <button type="button" className="btn-primary shrink-0" disabled={!submitName.trim() || m.add.isPending}
                  onClick={() => m.add.mutateAsync({ dayId: day.id, kind: "submit", name: submitName.trim() }).then((r) => { result(r, "已加入"); setSubmitName(""); }, fail)}>加入</button>
              </div>
            </div>
            <div>
              <h4 className="font-black">今天加做（訂正、寫東西…）</h4>
              <p className="text-xs text-muted">先從作業清單選；17:00 還沒完成的會記到作業小管家（缺交）</p>
              <div className="mt-1 flex flex-wrap gap-2">
                <select className="input max-w-full flex-1" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="從作業清單選">
                  <option value="">從作業清單選…</option>
                  {SUBJECTS.map((sub) => {
                    const list = hwItems.filter((i) => i.subject === sub);
                    return list.length ? <optgroup key={sub} label={sub}>{list.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</optgroup> : null;
                  })}
                </select>
                {pickedItem && <input className="input flex-1" maxLength={40} placeholder="範圍／備註（例：L3 訂正）" value={extraNote} onChange={(e) => setExtraNote(e.target.value)} />}
              </div>
              {!pickedItem && (
                <input className="input mt-2" maxLength={60} placeholder="清單裡找不到，才在這裡打字" value={typed} onChange={(e) => setTyped(e.target.value)} />
              )}
              <button type="button" className="btn-primary mt-2" disabled={(!pickedItem && !typed.trim()) || m.add.isPending} onClick={addExtra}>加入</button>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <h4 className="font-black">請假（不用打卡）</h4>
              <div className="mt-1 flex flex-wrap gap-1">
                {students.map((s) => (
                  <button key={s.id} type="button" className={`${leave.has(s.id) ? "chip-on" : "chip"} tabular-nums`} disabled={m.leave.isPending}
                    onClick={() => m.leave.mutateAsync({ dayId: day.id, studentId: s.id, on: !leave.has(s.id) }).then((r) => { if (isRejected(r)) toast(r.rejected); }, fail)}>
                    {pad2(s.student_no)}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <h4 className="font-black">準時的期限</h4>
              <div className="mt-1 flex items-center gap-2">
                <input type="time" className="input w-36" value={dl} onChange={(e) => setDl(e.target.value)} aria-label="期限" />
                <button type="button" className="btn" disabled={!dl || dl === deadline || m.deadline.isPending}
                  onClick={() => m.deadline.mutateAsync({ dayId: day.id, deadline: dl }).then((r) => result(r, "已更新期限"), fail)}>更新</button>
              </div>
              <p className="mt-1 text-xs text-muted">已經打過的卡不會改變準時／逾時。</p>
            </div>
          </div>
        </>
      )}
      {locked && day.transfer_summary && (
        <p className="text-sm text-muted">已記到作業小管家：{day.transfer_summary.length ? day.transfer_summary.map((t) => `${t.item}（缺 ${t.missing}）`).join("、") : "沒有需要記的"}</p>
      )}
    </section>
  );
}
