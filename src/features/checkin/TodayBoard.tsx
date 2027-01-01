import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useClassData } from "../../lib/classData";
import type { Student } from "../../lib/types";
import { ErrorBox, Loading } from "../../shared/ui";
import { useToast } from "../../shared/Toast";
import { isRejected, useCheckinSettings, useOpenTasks, useSaveMorningFixed, useSetDone, useTaskExemptAll } from "./api";
import { useClassroom } from "./classroom";
import { taipeiMinuteTime } from "./logic/clock";
import { DEFAULT_MORNING_FIXED, MORNING_FIXED_CHOICES, type MorningFixed } from "./logic/morning";
import { buildNoonView } from "./logic/noon";
import {
  GROUP_LABEL, NOON_SHOW_FROM, buildToday, dailyClose, itemStats, nextSlot, noonCutoff, noonVisible, studentStatus, undoLabel,
  type TodayAction, type TodayCell, type TodayData, type TodayGroup, type TodayItem,
} from "./logic/today";
import { morningToday, useMorningDay, useMorningDefaults, useMorningMutations, useMorningTransferCatchup } from "./morningApi";
import { useServerNow } from "./NoonClock";
import { useNoonArchiveCatchup, useNoonClassExempt, useNoonDay, useNoonItems, useNoonSetDone } from "./noonApi";
import { HolidayCard, OffDayButton, useDayInfo } from "./SchoolDayGate";
import { TaskEditor } from "./TaskEditor";

const pad2 = (n: number) => String(n).padStart(2, "0");
const GROUPS: TodayGroup[] = ["morning", "noon", "other"];
/** 結果畫面停留 2 秒後自動回到座號；「按錯了」留 5 秒；個人視窗 10 秒沒操作自動收起 */
const RESULT_MS = 2_000, UNDO_MS = 5_000, IDLE_MS = 10_000;

/** 台北時間（用伺服器校正過的時鐘），每 10 秒重畫一次，給 12:10 出現中午項目用 */
function useTaipeiMinute(serverNow: () => Date): string {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => tick((n) => n + 1), 10_000);
    return () => window.clearInterval(id);
  }, []);
  return taipeiMinuteTime(serverNow());
}

/**
 * 今日打卡台（2027-01-02 老師需求）：學生只用這一個打卡台。上方列出今天的項目，
 * 點自己的座號 → 逐項按「好了」→ 「今天都完成了！」或「你還欠…」→ 2 秒後回到座號（也可以按「回到座號」）。
 * 回到座號後 5 秒內可以按「按錯了」。老師解鎖後看得到每一項已交／還缺、全班免，以及新增其他項目。
 */
export function TodayBoard() {
  const { cls, students } = useClassData();
  const { canTeach } = useClassroom();
  const toast = useToast();
  const date = morningToday();
  useMorningTransferCatchup(cls.id);
  useNoonArchiveCatchup(cls.id);
  const serverNow = useServerNow(cls.id);
  const now = useTaipeiMinute(serverNow);
  const mDay = useMorningDay(cls.id, date, true);
  const defaults = useMorningDefaults(cls.id, date);
  const mm = useMorningMutations(cls.id, date);
  const noonDay = useNoonDay(cls.id, date, true);
  const noonItems = useNoonItems(cls.id);
  const tasksQ = useOpenTasks(cls.id, true);
  const noonSet = useNoonSetDone(cls.id, date);
  const taskSet = useSetDone(cls.id);
  const info = useDayInfo(cls.id, date);
  const autoTried = useRef(false);

  // 上學日自動建立今天的早上打卡台（和早上打卡台頁一樣；已存在就不動）
  useEffect(() => {
    if (autoTried.current || mDay.isLoading || mDay.data !== null || !defaults.data || defaults.data.isSchoolDay !== true) return;
    autoTried.current = true;
    mm.create.mutate(defaults.data.items);
  }, [mDay.isLoading, mDay.data, defaults.data, mm.create]);

  const noonOpen = noonDay.data?.status !== "archived" && now < noonCutoff(date);
  const noonView = useMemo(() => {
    const v = buildNoonView(noonDay.data, noonItems.data ?? [], students);
    const classExempt = new Set((noonDay.data?.noon_day_items ?? []).filter((i) => i.class_exempt).map((i) => i.template_id));
    return { ...v, classExempt };
  }, [noonDay.data, noonItems.data, students]);
  const showNoon = noonOpen && noonVisible(now, date);
  const studentData = useMemo(() => buildToday({ today: date, morning: mDay.data, noon: showNoon ? noonView : null, tasks: tasksQ.data ?? [] }),
    [date, mDay.data, showNoon, noonView, tasksQ.data]);
  // 老師看得到還沒出現的中午項目（可以先設全班免）
  const teacherData = useMemo(() => buildToday({ today: date, morning: mDay.data, noon: noonOpen ? noonView : null, tasks: tasksQ.data ?? [] }),
    [date, mDay.data, noonOpen, noonView, tasksQ.data]);

  const [open, setOpen] = useState<Student | null>(null);
  const [undo, setUndo] = useState<{ student: Student; actions: TodayAction[] } | null>(null);
  useEffect(() => {
    if (!undo) return;
    const id = window.setTimeout(() => setUndo(null), UNDO_MS);
    return () => window.clearTimeout(id);
  }, [undo]);

  const error = mDay.error ?? noonDay.error ?? noonItems.error ?? tasksQ.error;
  if (error) return <ErrorBox error={error} />;
  if (mDay.isLoading || noonDay.isPending || noonItems.isPending || tasksQ.isPending) return <Loading />;
  if (info?.status === "off" || (!mDay.data && !noonDay.data && info?.status === "holiday")) {
    return <HolidayCard classId={cls.id} date={date} teacher={canTeach} info={info} />;
  }

  /** 送「設為完成／設為未完成」；被拒絕或沒存到就提示，回傳是否成功 */
  async function setItem(item: TodayItem, studentId: string, done: boolean): Promise<boolean> {
    try {
      const r = item.src.t === "morning"
        ? await mm.setDone.mutateAsync({ itemId: item.src.itemId, studentId, done })
        : item.src.t === "noon"
          ? await noonSet.mutateAsync({ templateId: item.src.templateId, studentId, done, at: serverNow() })
          : await taskSet.mutateAsync({ taskId: item.src.taskId, studentId, done });
      if (isRejected(r)) { toast(r.rejected); return false; }
      return true;
    } catch {
      toast("沒有存到，請再按一次");
      return false;
    }
  }

  const closed = now >= dailyClose(date);
  return (
    <div className="space-y-4">
      <TodayHeader data={studentData} date={date} showNoonLater={noonOpen && !showNoon} closed={closed} />
      <SeatGrid data={studentData} students={students} onOpen={(s) => { setUndo(null); setOpen(s); }} />
      {undo && (
        <div className="fixed inset-x-0 bottom-4 z-40 mx-auto flex w-fit max-w-[95vw] items-center gap-3 rounded-2xl bg-ink px-5 py-3 text-sheet shadow-lg" role="status">
          <span className="text-lg font-bold">{undoLabel(undo.student, undo.actions)}</span>
          <button type="button" className="rounded-xl bg-rose-ink px-4 py-2 text-lg font-black text-white" onClick={async () => {
            const u = undo; setUndo(null);
            let ok = 0;
            for (const a of u.actions) if (await setItem(a.item, a.studentId, false)) ok++;
            toast(ok === u.actions.length ? "已經改回沒完成" : "有些沒有改回來，請老師確認");
          }}>按錯了</button>
        </div>
      )}
      {canTeach && <TeacherPanel data={teacherData} students={students} date={date} noonShown={showNoon} noonOpen={noonOpen}
        tasks={tasksQ.data ?? []} m={mm} hasMorning={!!mDay.data} />}
      {canTeach && mDay.data?.status === "open" && <OffDayButton classId={cls.id} date={date} info={info} />}
      {open && (
        <StudentPanel student={open} data={studentData} setItem={setItem}
          onClose={(actions) => { setOpen(null); if (actions.length) setUndo({ student: open, actions }); }} />
      )}
    </div>
  );
}

/** 上方的今日項目（大字，學生排隊時先看清楚） */
function TodayHeader({ data, date, showNoonLater, closed }: { data: TodayData; date: string; showNoonLater: boolean; closed: boolean }) {
  return (
    <section className="rounded-2xl border-2 border-line bg-sheet p-4" aria-label="今天的項目">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-2xl font-black">今日打卡台</h2>
        <span className="font-bold text-muted">{date}</span>
        {closed && <span className="chip">已過 {dailyClose(date)}，今天已結算</span>}
      </div>
      {data.items.length === 0 && <p className="text-xl font-bold text-muted">今天目前沒有要打卡的項目。</p>}
      <div className="space-y-1.5">
        {GROUPS.map((g) => {
          const list = data.items.filter((i) => i.group === g);
          if (!list.length) return g === "noon" && showNoonLater
            ? <p key={g} className="text-lg font-bold text-muted">中午：{NOON_SHOW_FROM} 出現</p> : null;
          return (
            <p key={g} className="text-2xl leading-snug font-black">
              <span className="mr-2 rounded-lg bg-ink px-2 py-0.5 text-lg text-sheet">{GROUP_LABEL[g]}</span>
              {list.map((i) => i.name).join("・")}
            </p>
          );
        })}
      </div>
    </section>
  );
}

function SeatGrid({ data, students, onOpen }: { data: TodayData; students: Student[]; onOpen: (s: Student) => void }) {
  return (
    <div className="grid grid-cols-5 gap-3 sm:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10" role="group" aria-label="點自己的座號開始打卡">
      {students.map((s) => {
        const st = studentStatus(data, s.id);
        const none = st.need.length === 0;
        const all = !none && st.owe.length === 0;
        const label = none ? "免打卡" : all ? "全部完成" : `還差 ${st.owe.length} 項`;
        return (
          <button key={s.id} type="button" disabled={none} onClick={() => onOpen(s)} aria-label={`${s.student_no} ${s.name_zh}，${label}`}
            className={`flex h-24 touch-manipulation flex-col items-center justify-center rounded-xl border-2 text-center font-black transition active:scale-95 disabled:opacity-50 ${
              none ? "border-line bg-paper text-muted" : all ? "border-sage-soft bg-sage-soft text-sage" : "border-line bg-sheet text-ink"}`}>
            <span className="text-3xl leading-none tabular-nums">{pad2(s.student_no)}</span>
            <span className="mt-1 max-w-full truncate px-1 text-sm font-bold">{s.name_zh}</span>
            <span className={`text-xs font-black ${all ? "" : none ? "text-muted" : "text-rose-ink"}`}>{label}</span>
          </button>
        );
      })}
    </div>
  );
}

const cellText: Partial<Record<TodayCell, string>> = { exempt: "免", leave: "請假" };

/** 學生的個人視窗：逐項按「好了」，做完看結果，2 秒後回到座號 */
function StudentPanel({ student, data, setItem, onClose }: {
  student: Student; data: TodayData;
  setItem: (item: TodayItem, studentId: string, done: boolean) => Promise<boolean>;
  onClose: (actions: TodayAction[]) => void;
}) {
  const [actions, setActions] = useState<TodayAction[]>([]);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [result, setResult] = useState(false);
  const actionsRef = useRef(actions);
  actionsRef.current = actions;
  const close = () => onClose(actionsRef.current);
  const st = studentStatus(data, student.id);
  const shown = data.items.filter((i) => data.cell(i.key, student.id) !== "na");

  // 沒有操作 10 秒就收起；結果畫面 2 秒自動回到座號
  const timer = useRef<number | undefined>(undefined);
  const touch = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(close, result ? RESULT_MS : IDLE_MS); };
  useEffect(() => { touch(); return () => window.clearTimeout(timer.current); });

  async function toggle(item: TodayItem, done: boolean) {
    setBusy((b) => new Set(b).add(item.key));
    const ok = await setItem(item, student.id, done);
    setBusy((b) => { const n = new Set(b); n.delete(item.key); return n; });
    if (!ok) return;
    const next = done ? [...actionsRef.current, { item, studentId: student.id }] : actionsRef.current.filter((a) => a.item.key !== item.key);
    setActions(next);
    // 最後一項也好了：直接看結果
    if (done && st.owe.filter((i) => i.key !== item.key).length === 0) setResult(true);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" role="dialog" aria-modal="true"
      aria-label={`${student.student_no} ${student.name_zh} 的打卡`} onPointerDown={touch}>
      <div className="card flex max-h-[92vh] w-full max-w-xl flex-col p-5">
        <h2 className="mb-3 text-2xl font-black"><span className="tabular-nums">{pad2(student.student_no)}</span> {student.name_zh}</h2>
        {result ? (
          <div className="py-4 text-center" role="status">
            {st.owe.length === 0 ? (
              <p className="text-4xl font-black text-sage">今天都完成了！</p>
            ) : (
              <>
                <p className="text-3xl font-black text-rose-ink">你還欠：</p>
                <ul className="mt-2 space-y-1 text-2xl font-black">{st.owe.map((i) => <li key={i.key}>{i.name}</li>)}</ul>
              </>
            )}
            <button type="button" className="btn-primary mt-6 w-full py-5! text-2xl" onClick={close}>回到座號</button>
            <p className="mt-2 text-sm text-muted">2 秒後自動回到座號</p>
          </div>
        ) : (
          <>
            <div className="-mx-1 space-y-3 overflow-y-auto px-1" onScroll={touch}>
              {GROUPS.map((g) => {
                const list = shown.filter((i) => i.group === g);
                if (!list.length) return null;
                return (
                  <section key={g}>
                    <h3 className="mb-1 text-sm font-black text-muted">{GROUP_LABEL[g]}</h3>
                    <ul className="space-y-2">
                      {list.map((it) => {
                        const c = data.cell(it.key, student.id);
                        const mine = actions.some((a) => a.item.key === it.key);
                        const done = c === "ontime" || c === "late";
                        return (
                          <li key={it.key} className={`flex items-center gap-3 rounded-xl border-2 p-3 ${
                            done ? (c === "late" ? "border-late-line bg-late-soft" : "border-sage-soft bg-sage-soft") : c === "todo" ? "border-line bg-sheet" : "border-line bg-paper text-muted"}`}>
                            <div className="min-w-0 flex-1">
                              <div className="text-xl font-black break-words">{it.name}</div>
                              {it.detail && <div className="text-sm font-bold text-muted">{it.detail}</div>}
                            </div>
                            {c === "todo" ? (
                              <button type="button" disabled={busy.has(it.key)} className="btn-primary min-w-28 px-5! py-4! text-xl" onClick={() => toggle(it, true)}>
                                {busy.has(it.key) ? "…" : "好了"}
                              </button>
                            ) : done ? (
                              <div className="flex items-center gap-2">
                                <span aria-label={c === "late" ? "已完成（逾時）" : "已完成"}
                                  className={`flex h-14 w-14 items-center justify-center rounded-full text-3xl font-black text-white ${c === "late" ? "bg-late" : "bg-sage"}`}>✓</span>
                                {mine && <button type="button" disabled={busy.has(it.key)} className="btn px-4! py-3! text-base" onClick={() => toggle(it, false)}>↶ 復原</button>}
                              </div>
                            ) : (
                              <span className="rounded-full border-2 border-line px-4 py-2 text-lg font-black">{cellText[c]}</span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </div>
            <button type="button" className="btn-primary mt-4 w-full py-4! text-xl" onClick={() => setResult(true)}>我做完了</button>
            <p className="mt-2 text-center text-xs text-muted">10 秒沒有操作會自動關閉</p>
          </>
        )}
      </div>
    </div>
  );
}

type MorningMut = ReturnType<typeof useMorningMutations>;

/** 老師：每一項已交／還缺、全班免、新增其他項目、早修固定項目設定 */
function TeacherPanel({ data, students, date, noonShown, noonOpen, tasks, m, hasMorning }: {
  data: TodayData; students: Student[]; date: string; noonShown: boolean; noonOpen: boolean;
  tasks: { slot: number; status: string }[]; m: MorningMut; hasMorning: boolean;
}) {
  const { cls } = useClassData();
  const toast = useToast();
  const noonExempt = useNoonClassExempt(cls.id, date);
  const taskExempt = useTaskExemptAll(cls.id);
  const [adding, setAdding] = useState<number | null>(null);
  const [ask, setAsk] = useState<string | null>(null);
  const slot = nextSlot(tasks);

  async function exemptAll(items: TodayItem[], on: boolean) {
    for (const it of items) {
      const r = it.src.t === "morning" ? await m.setExemptAll.mutateAsync({ itemId: it.src.itemId, on }).catch(() => null)
        : it.src.t === "noon" ? await noonExempt.mutateAsync({ templateId: it.src.templateId, on }).catch(() => null)
          : await taskExempt.mutateAsync({ taskId: it.src.taskId, on }).catch(() => null);
      if (!r) { toast("沒有存到，請再按一次"); return; }
      if (isRejected(r)) { toast(r.rejected); return; }
    }
    toast(on ? "已設成全班免" : "已取消全班免");
  }
  /** 全班免要按兩次（第一次變成「再按一次確定」） */
  const twoStep = (key: string, run: () => void) => { if (ask === key) { setAsk(null); run(); } else setAsk(key); };

  return (
    <section className="card space-y-4 p-4" aria-label="老師的今日一覽">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-xl font-black">老師：今天每一項</h2>
        <span className="text-sm text-muted">學生看不到這一區</span>
      </div>
      {GROUPS.map((g) => {
        const list = data.items.filter((i) => i.group === g);
        const stats = list.map((it) => ({ it, s: itemStats(data, students, it) }));
        const groupAll = stats.length > 0 && stats.every((x) => x.s.allExempt);
        return (
          <div key={g}>
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <h3 className="font-black">{GROUP_LABEL[g]}</h3>
              <span className="text-xs text-muted">{groupRule(g, date, noonShown)}</span>
              {g !== "other" && stats.length > 1 && (
                <button type="button" className="btn ml-auto px-3! py-1! text-sm" onClick={() => twoStep(`g:${g}`, () => exemptAll(list, !groupAll))}>
                  {ask === `g:${g}` ? "再按一次確定" : groupAll ? `取消整組全班免` : `整組全班免（今天${GROUP_LABEL[g]}都不打卡）`}
                </button>
              )}
            </div>
            {!list.length && <p className="text-sm text-muted">{g === "noon" && !noonOpen ? "中午已結算" : g === "morning" && !hasMorning ? "今天還沒有早上打卡台" : "沒有項目"}</p>}
            <ul className="divide-y divide-line">
              {stats.map(({ it, s }) => (
                <li key={it.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                  <span className="min-w-0 flex-1 font-bold">{it.name}{it.detail && <span className="ml-1 text-sm text-muted">{it.detail}</span>}</span>
                  <span className="font-black tabular-nums">{s.allExempt ? "全班免" : `已交 ${s.done}／${s.total}`}</span>
                  <button type="button" className="btn px-3! py-1! text-sm" onClick={() => twoStep(it.key, () => exemptAll([it], !s.allExempt))}>
                    {ask === it.key ? "再按一次確定" : s.allExempt ? "取消全班免" : "全班免"}
                  </button>
                  {!s.allExempt && (
                    <div className="w-full text-sm">
                      {!s.missing.length ? <span className="text-sage">全部完成</span>
                        : s.missing.length <= 8 ? <>還缺：<span className="font-bold">{s.missing.map((x) => `${pad2(x.student_no)} ${x.name_zh}`).join("、")}</span></>
                        : (
                          <details><summary className="cursor-pointer">還缺 {s.missing.length} 人（點開看名單）</summary>
                            <span className="font-bold">{s.missing.map((x) => `${pad2(x.student_no)} ${x.name_zh}`).join("、")}</span></details>
                        )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {g === "other" && (
              <button type="button" className="btn mt-2" disabled={slot === null} onClick={() => slot && setAdding(slot)}>
                {slot === null ? "其他項目已經 12 項" : "＋ 新增其他項目"}
              </button>
            )}
          </div>
        );
      })}
      <MorningFixedEditor />
      <p className="text-sm text-muted">
        詳細紀錄、請假、中午不在、補登：<Link className="underline" to="/checkin/morning">早上打卡台</Link>・
        <Link className="underline" to="/checkin/tasks">任務打卡</Link>・<Link className="underline" to="/checkin/noon">中午打卡台</Link>
      </p>
      {adding !== null && <TaskEditor slot={adding} onClose={() => setAdding(null)} />}
    </section>
  );
}

function groupRule(g: TodayGroup, date: string, noonShown: boolean): string {
  if (g === "morning") return `09:55 前算準時；${dailyClose(date)} 還沒完成每項撲滿 −50（早修打卡）`;
  if (g === "noon") return `${noonShown ? "" : `${NOON_SHOW_FROM} 出現・`}逾時依中午設定；${noonCutoff(date)} 還沒完成每項撲滿 −50（中午打卡）`;
  return `${dailyClose(date)} 還沒完成的轉到作業小管家（每天一份新的）`;
}

/** 早修固定項目：勾選要放哪些、可以自己加；從下一次建立的早上打卡台開始用 */
function MorningFixedEditor() {
  const { cls } = useClassData();
  const settings = useCheckinSettings(cls.id);
  const save = useSaveMorningFixed(cls.id);
  const toast = useToast();
  const saved: MorningFixed[] = settings.data?.morning_fixed ?? DEFAULT_MORNING_FIXED;
  const [draft, setDraft] = useState<MorningFixed[] | null>(null);
  const [typed, setTyped] = useState("");
  const list = draft ?? saved;
  const choices = [...MORNING_FIXED_CHOICES, ...list.filter((f) => !MORNING_FIXED_CHOICES.some((c) => c.name === f.name))];
  const on = (name: string) => list.some((f) => f.name === name);
  const toggle = (f: MorningFixed) => setDraft(on(f.name) ? list.filter((x) => x.name !== f.name) : [...list, f]);
  return (
    <details className="rounded-xl border border-line p-3">
      <summary className="cursor-pointer font-black">早修固定項目（每天自動出現）</summary>
      <div className="mt-2 space-y-2">
        <div className="flex flex-wrap gap-2">
          {choices.map((f) => (
            <label key={f.name} className={on(f.name) ? "chip-on" : "chip"}>
              <input type="checkbox" className="mr-1" checked={on(f.name)} onChange={() => toggle(f)} />{f.name}
            </label>
          ))}
        </div>
        <div className="flex gap-2">
          <input className="input flex-1" maxLength={30} placeholder="自己加一項（例：交訂正本）" value={typed}
            onChange={(e) => setTyped(e.target.value)} aria-label="自己加早修固定項目" />
          <button type="button" className="btn" disabled={!typed.trim() || on(typed.trim()) || list.length >= 8}
            onClick={() => { setDraft([...list, { kind: "submit", name: typed.trim() }]); setTyped(""); }}>加入</button>
        </div>
        <p className="text-xs text-muted">順序就是打勾的順序。改好按儲存，從下一次建立的早上打卡台開始（今天已經建立的不會變）。</p>
        <button type="button" className="btn-primary" disabled={!draft || save.isPending} onClick={() => {
          save.mutate(list, { onSuccess: () => { setDraft(null); toast("已儲存早修固定項目"); } });
        }}>{save.isPending ? "儲存中…" : "儲存"}</button>
        {draft && <button type="button" className="btn ml-2" onClick={() => setDraft(null)}>取消</button>}
      </div>
    </details>
  );
}
