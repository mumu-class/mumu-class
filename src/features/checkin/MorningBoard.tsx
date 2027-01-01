import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { SUBJECTS, useClassData } from "../../lib/classData";
import type { Student } from "../../lib/types";
import { ErrorBox, Loading } from "../../shared/ui";
import { useToast } from "../../shared/Toast";
import { isRejected, useCheckinSettings } from "./api";
import { useClassroom } from "./classroom";
import {
  MORNING_DEADLINE, exemptKeys, morningCell, sortItems, type MorningCell, type MorningDay, type MorningItem,
} from "./logic/morning";
import { defaultMorningItems } from "./logic/morning";
import { morningToday, useMorningDay, useMorningDefaults, useMorningMutations, useMorningTransferCatchup } from "./morningApi";
import { HolidayCard, OffDayButton, useDayInfo } from "./SchoolDayGate";

const pad2 = (n: number) => String(n).padStart(2, "0");
const hhmm = (t: string) => t.slice(0, 5);

/**
 * 早上打卡台（老師需求 2026-12-19）：學生先點自己的座號，跳出自己的項目逐項打勾；
 * 09:55（可改）前算準時，之後算逾時；期限到時「今天加做」還有人沒完成，搬到一般打卡台（任務打卡）繼續補交；
 * 17:05 封存（一般打卡台 6 格都滿而沒搬走的加項，照舊把沒完成的人記到作業小管家）。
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
  const info = useDayInfo(cls.id, date);
  const settings = useCheckinSettings(cls.id);
  const autoTried = useRef(false);

  // 上學日自動建立今天（已存在就不會動到）；不是上學日由老師按按鈕建立
  useEffect(() => {
    if (autoTried.current || day.isLoading || day.data !== null || !defaults.data || defaults.data.isSchoolDay !== true) return;
    autoTried.current = true;
    m.create.mutate(defaults.data.items);
  }, [day.isLoading, day.data, defaults.data, m.create]);

  if (day.error) return <ErrorBox error={day.error} />;
  if (day.isLoading) return <Loading />;
  // 臨時停課（災防假）或假日：和中午打卡台顯示一樣的「免打卡」
  if (info?.status === "off") return <HolidayCard classId={cls.id} date={date} teacher={teacher} info={info} />;
  if (!day.data) {
    if (info?.status === "holiday") return <HolidayCard classId={cls.id} date={date} teacher={teacher} info={info} />;
    return (
      <div className="card p-6 text-center">
        <p className="text-lg font-bold">今天（{date}）還沒有早上打卡台。</p>
        {defaults.data?.isSchoolDay === false && <p className="mt-2 text-sm text-muted">規劃表上今天不是上學日。</p>}
        {teacher ? (
          <button type="button" className="btn-primary mt-4" disabled={m.create.isPending || (!defaults.data && !defaults.error)}
            onClick={() => m.create.mutate(defaultMorningItems(settings.data?.morning_fixed))}>
            {m.create.isPending ? "建立中…" : "建立今天的早上打卡台"}
          </button>
        ) : <p className="mt-2 text-sm text-muted">請老師解鎖後建立。</p>}
      </div>
    );
  }
  return (
    <>
      <MorningToday day={day.data} students={students} teacher={teacher} m={m} />
      {teacher && day.data.status === "open" && <OffDayButton classId={cls.id} date={date} info={info} />}
    </>
  );
}

type Mut = ReturnType<typeof useMorningMutations>;

function MorningToday({ day, students, teacher, m }: { day: MorningDay; students: Student[]; teacher: boolean; m: Mut }) {
  const toast = useToast();
  const all = useMemo(() => sortItems(day.morning_items), [day.morning_items]);
  // 搬到一般打卡台的加項：學生不在這裡打卡
  const items = useMemo(() => all.filter((i) => !i.moved_at), [all]);
  const moved = useMemo(() => all.filter((i) => i.moved_at), [all]);
  const done = useMemo(() => new Map(day.morning_marks.map((x) => [`${x.item_id}|${x.student_id}`, x])), [day.morning_marks]);
  const leave = useMemo(() => new Set(day.morning_leaves.map((l) => l.student_id)), [day.morning_leaves]);
  const exempt = useMemo(() => exemptKeys(day), [day]);
  const [open, setOpen] = useState<Student | null>(null);
  const [pendingCancel, setPendingCancel] = useState<{ item: MorningItem; s: Student } | null>(null);
  const locked = day.status !== "open";
  const deadline = all[0]?.deadline ? hhmm(all[0].deadline) : MORNING_DEADLINE;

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
        {locked && <span className="chip">已結算，今天的早上打卡台已封存</span>}
      </div>
      {moved.length > 0 && (
        <p className="rounded-xl border-2 border-gold-soft bg-gold-soft/40 p-3 font-bold">
          已移到 <Link className="underline" to="/checkin/tasks">任務打卡</Link>：{moved.map((i) => i.name).join("、")}（還沒交的請到那邊打卡）
        </p>
      )}

      <MorningSeatGrid students={students} items={items} done={done} leave={leave} exempt={exempt} onOpen={setOpen} />

      {teacher && <MorningTeacher day={day} items={all} students={students} m={m} locked={locked} deadline={deadline} />}

      {open && (
        <MorningPanel student={open} items={items} done={done} exempt={exempt} locked={locked}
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

function MorningSeatGrid({ students, items, done, leave, exempt, onOpen }: {
  students: Student[]; items: MorningItem[]; done: Map<string, { result: string }>; leave: Set<string>; exempt: Set<string>; onOpen: (s: Student) => void;
}) {
  return (
    <div className="grid grid-cols-5 gap-3 sm:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10" role="group" aria-label="點自己的座號開始打卡">
      {students.map((s) => {
        const onLeave = leave.has(s.id);
        // 免打卡的項目不用打（12/23）
        const mine = items.filter((it) => !exempt.has(`${it.id}|${s.id}`) || done.has(`${it.id}|${s.id}`));
        const marks = mine.map((it) => done.get(`${it.id}|${s.id}`));
        const n = marks.filter(Boolean).length;
        const all = items.length > 0 && n === mine.length;
        const late = marks.some((x) => x?.result === "late");
        return (
          <button key={s.id} type="button" disabled={onLeave} onClick={() => onOpen(s)}
            aria-label={`${s.student_no} ${s.name_zh}${onLeave ? "，請假" : `，完成 ${n} 項，共 ${mine.length} 項`}`}
            className={`flex h-24 touch-manipulation flex-col items-center justify-center rounded-xl border-2 text-center font-black transition active:scale-95 disabled:opacity-50 ${
              onLeave ? "border-line bg-paper text-muted" : all ? (late ? "border-late-line bg-late-soft text-late-ink" : "border-sage-soft bg-sage-soft text-sage") : "border-line bg-sheet text-ink"}`}>
            <span className="text-3xl leading-none tabular-nums">{pad2(s.student_no)}</span>
            <span className="mt-1 max-w-full truncate px-1 text-sm font-bold">{s.name_zh}</span>
            <span className="text-[11px] font-bold text-muted tabular-nums">{onLeave ? "請假" : all ? "全部完成" : `${n}/${mine.length}`}</span>
          </button>
        );
      })}
    </div>
  );
}

/** 個人視窗：只有自己的項目；繳交的每一項分開打勾。5 秒沒有操作自動關閉 */
function MorningPanel({ student, items, done, exempt, locked, onTap, onClose }: {
  student: Student; items: MorningItem[]; done: Map<string, { result: string }>; exempt: Set<string>; locked: boolean;
  /** onOk 有給＝這次視窗裡的打卡／復原；沒給的取消要先確認 */
  onTap: (it: MorningItem, isDone: boolean, onOk?: () => void) => void;
  onClose: () => void;
}) {
  const [session, setSession] = useState<Set<string>>(new Set());
  const timer = useRef<number | undefined>(undefined);
  const touch = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(onClose, 5_000); };
  useEffect(() => { touch(); return () => window.clearTimeout(timer.current); });
  const groups: [string, MorningItem[]][] = [
    ["每天固定", items.filter((i) => i.kind !== "extra")],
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
        {locked && <p className="mb-2 text-sm font-bold text-late-ink">已結算，只能查看。</p>}
        <div className="-mx-1 space-y-3 overflow-y-auto px-1" onScroll={touch}>
          {groups.filter(([, list]) => list.length).map(([title, list]) => (
            <section key={title}>
              <h3 className="mb-1 text-sm font-black text-muted">{title}</h3>
              <ul className="space-y-2">
                {list.map((it) => {
                  const mk = done.get(`${it.id}|${student.id}`);
                  const mine = session.has(it.id);
                  if (!mk && exempt.has(`${it.id}|${student.id}`)) return (
                    <li key={it.id} className="flex items-center gap-3 rounded-xl border-2 border-line bg-paper p-3 text-muted">
                      <div className="min-w-0 flex-1 text-xl font-black break-words">{it.name}</div>
                      <span className="rounded-full border-2 border-line px-4 py-2 text-lg font-black">免打卡</span>
                    </li>
                  );
                  return (
                    <li key={it.id} className={`flex items-center gap-3 rounded-xl border-2 p-3 ${
                      mk?.result === "ontime" ? "border-sage-soft bg-sage-soft" : mk?.result === "late" ? "border-late-line bg-late-soft" : "border-line bg-sheet"}`}>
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
                            className={`flex h-14 w-14 items-center justify-center rounded-full text-3xl font-black text-white ${mk.result === "late" ? "bg-late" : "bg-sage"}`}>✓</span>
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
  const [tab, setTab] = useState<"progress" | "items" | "leave">("progress");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState({ name: "", detail: "" });
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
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
    <section className="card space-y-4 p-4">
      {!locked && (
        <div className="flex gap-1 rounded-xl bg-paper p-1" role="tablist" aria-label="老師的工具">
          {([["progress", "進度"], ["items", "項目設定"], ["leave", "請假・期限"]] as const).map(([k, t]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={`flex-1 rounded-lg py-2 text-center font-black ${tab === k ? "bg-sheet text-ink shadow-sm" : "text-muted"}`}>{t}</button>
          ))}
        </div>
      )}
      {(locked || tab === "progress") && <MorningMatrix day={day} items={items.filter((i) => !i.moved_at)} students={students} m={m} locked={locked} />}
      {!locked && tab === "items" && (
        <>
          <div>
            <h3 className="text-lg font-black">今天的項目</h3>
            <ul className="mt-2 space-y-2">
              {items.map((it) => (
                <li key={it.id} className="rounded-lg border border-line p-2">
                  {editing === it.id ? (
                    <div className="space-y-2">
                      <input className="input" maxLength={60} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} aria-label="名稱" />
                      {it.kind === "extra" && <textarea className="input" rows={1} maxLength={600} value={draft.detail}
                        onChange={(e) => setDraft({ ...draft, detail: e.target.value })} aria-label="內容" />}
                      <div className="flex gap-2">
                        <button type="button" className="btn-primary" disabled={!draft.name.trim() || m.update.isPending}
                          onClick={() => m.update.mutateAsync({ itemId: it.id, name: draft.name.trim(), detail: draft.detail }).then((r) => { result(r, "已儲存"); setEditing(null); }, fail)}>儲存</button>
                        <button type="button" className="btn" onClick={() => setEditing(null)}>取消</button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={it.kind === "extra" ? "chip" : "chip-on"}>{it.kind === "extra" ? "加做" : "固定"}</span>
                      <span className="min-w-0 flex-1 font-bold">{it.name}{it.kind === "extra" && it.homework_item_id === null && <span className="ml-1 text-xs text-muted">（自己打的）</span>}</span>
                      {it.moved_at ? <span className="text-sm font-bold text-muted">已移到任務打卡</span> : <>
                      {it.kind === "extra" && <MoveNowButton item={it} m={m} />}
                      <button type="button" className="btn px-3! py-1! text-sm" onClick={() => { setEditing(it.id); setDraft({ name: it.name, detail: it.detail }); }}>修改</button>
                      {it.kind === "extra" && (confirmDel === it.id ? (
                        <>
                          <button type="button" className="btn-primary bg-rose-ink px-3! py-1! text-sm" disabled={m.discard.isPending}
                            onClick={() => m.discard.mutateAsync(it.id).then((r) => { result(r, `已清除「${it.name}」（沒有封存）`); setConfirmDel(null); }, fail)}>確定清除</button>
                          <button type="button" className="btn px-3! py-1! text-sm" onClick={() => setConfirmDel(null)}>不要</button>
                        </>
                      ) : (
                        <button type="button" className="btn px-3! py-1! text-sm text-rose-ink" onClick={() => setConfirmDel(it.id)}>直接清除</button>
                      ))}
                      </>}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <div>
              <h4 className="font-black">今天加做（訂正、寫東西…）</h4>
              <p className="text-xs text-muted">可以從作業清單選名稱或直接打字；學生在今日打卡台打卡（也可以按「現在移到打卡牆」移到任務打卡），17:10 還沒完成的照名稱記到作業小管家（缺交）</p>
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
        </>
      )}
      {!locked && tab === "leave" && (
        <>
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

const CELL_LOOK: Record<MorningCell, string> = {
  ontime: "border-sage-soft bg-sage-soft text-sage", late: "border-late-line bg-late-soft text-late-ink",
  todo: "border-rose bg-sheet text-rose-ink", exempt: "border-line bg-paper text-muted", leave: "border-line bg-paper text-muted/60",
};
const CELL_TEXT: Record<MorningCell, string> = { ontime: "✓", late: "✓", todo: "", exempt: "免", leave: "假" };
const CELL_NAME: Record<MorningCell, string> = { ontime: "完成", late: "逾時完成", todo: "還沒交", exempt: "免打卡", leave: "請假" };

/** 全班一覽表（老師選的方案 B，12/23）：一格＝一位學生的一項；點白格＝這一格免打卡，再點一次還原 */
function MorningMatrix({ day, items, students, m, locked }: { day: MorningDay; items: MorningItem[]; students: Student[]; m: Mut; locked: boolean }) {
  const toast = useToast();
  const toggle = (it: MorningItem, s: Student, c: MorningCell) => {
    if (locked || (c !== "todo" && c !== "exempt")) return;
    m.setExempt.mutateAsync({ itemId: it.id, studentId: s.id, on: c === "todo" })
      .then((r) => { if (isRejected(r)) toast(r.rejected); }, () => toast("沒有存到，請再按一次"));
  };
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-lg font-black">全班一覽</h3>
        <div className="flex flex-wrap gap-3 text-xs font-bold text-muted">
          {(["ontime", "late", "todo", "exempt", "leave"] as const).map((c) => (
            <span key={c} className="inline-flex items-center gap-1"><span className={`inline-block h-4 w-4 rounded border-2 ${CELL_LOOK[c]}`} />{CELL_NAME[c]}</span>
          ))}
        </div>
      </div>
      {items.length === 0 ? <p className="text-sm text-muted">今天的項目都已移到任務打卡。</p> : (
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-0.5 text-center text-sm">
            <thead>
              <tr>
                <th className="min-w-24 text-left text-xs text-muted">項目＼座號</th>
                {students.map((s) => <th key={s.id} className="min-w-7 text-xs font-black text-muted tabular-nums" title={s.name_zh}>{pad2(s.student_no)}</th>)}
                <th className="text-xs text-muted">完成</th>
                {!locked && <th />}
              </tr>
            </thead>
            <tbody>
              {items.map((it) => {
                const cells = students.map((s) => morningCell(day, it.id, s.id));
                const doneN = cells.filter((c) => c === "ontime" || c === "late").length;
                const need = cells.filter((c) => c !== "exempt" && c !== "leave").length;
                return (
                  <tr key={it.id}>
                    <td className="max-w-40 truncate pr-2 text-left font-black" title={it.name}>{it.name}</td>
                    {students.map((s, k) => {
                      const c = cells[k];
                      const can = !locked && (c === "todo" || c === "exempt");
                      return (
                        <td key={s.id} className="p-0">
                          <button type="button" disabled={!can} onClick={() => toggle(it, s, c)}
                            aria-label={`${it.name} ${pad2(s.student_no)} ${s.name_zh}：${CELL_NAME[c]}${can ? (c === "todo" ? "，點一下改成免打卡" : "，點一下取消免打卡") : ""}`}
                            className={`h-8 w-full min-w-7 touch-manipulation rounded-md border-2 text-[11px] font-black ${CELL_LOOK[c]} ${can ? "active:scale-90" : "cursor-default"}`}>
                            {CELL_TEXT[c]}
                          </button>
                        </td>
                      );
                    })}
                    <td className="pl-1 font-bold whitespace-nowrap text-muted tabular-nums">{doneN}/{need}</td>
                    {!locked && <td className="pl-1">{it.kind === "extra" && doneN < need && <MoveNowButton item={it} m={m} small />}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {!locked && items.length > 0 && <p className="mt-2 text-sm font-bold text-gold-ink">點白色格子＝那一位的那一項免打卡；再點一次還原（只改那一格）</p>}
    </div>
  );
}

/** 現在移到一般打卡台（12/30 老師需求）：按一下先確認，再按一次才移 */
function MoveNowButton({ item, m, small }: { item: MorningItem; m: Mut; small?: boolean }) {
  const toast = useToast();
  const [ask, setAsk] = useState(false);
  useEffect(() => { if (!ask) return; const t = window.setTimeout(() => setAsk(false), 5000); return () => window.clearTimeout(t); }, [ask]);
  const go = () => m.moveNow.mutateAsync(item.id).then(
    (r) => { setAsk(false); toast(isRejected(r) ? r.rejected : `「${item.name}」已移到一般打卡台第 ${r.slot} 格（還有 ${r.pending} 人沒完成）`); },
    () => toast("沒有移成功，請再按一次"),
  );
  return ask ? (
    <button type="button" className={`btn-primary ${small ? "px-2! py-0.5! text-xs" : "px-3! py-1! text-sm"}`} disabled={m.moveNow.isPending} onClick={go}>確定移過去？</button>
  ) : (
    <button type="button" className={`btn ${small ? "px-2! py-0.5! text-xs" : "px-3! py-1! text-sm"}`} onClick={() => setAsk(true)}>現在移到打卡牆</button>
  );
}
