import { useState } from "react";
import { itemTitle, useClassData } from "../../lib/classData";
import { Empty, ErrorBox, Loading, PageTitle } from "../../shared/ui";
import { useAssignments } from "./api";
import { HomeworkTabs } from "./HomeworkTabs";
import { missingByStudent, sortOpen } from "./logic/order";

/** 「依選定項目」勾選的作業，每台裝置記住（作業封存後自動不算） */
const PICK_KEY = (classId: string) => `mumu.homework.missingPick.${classId}`;
function readPick(classId: string): string[] { try { return JSON.parse(localStorage.getItem(PICK_KEY(classId)) ?? "[]"); } catch { return []; } }
function writePick(classId: string, ids: string[]) { try { localStorage.setItem(PICK_KEY(classId), JSON.stringify(ids)); } catch { /* 記不住只是下次要重勾 */ } }

const AllDone = () => <div className="rounded-xl bg-sage-soft p-8 text-center text-2xl font-black text-sage">✓ 全班完成</div>;

export function HomeworkMissing() {
  const { cls, allStudents, items } = useClassData();
  const q = useAssignments(cls.id);
  const [selected, setSelected] = useState("");
  const [view, setView] = useState<"item" | "student" | "picked">("item");
  const [picked, setPickedState] = useState<string[]>(() => readPick(cls.id));
  const setPicked = (ids: string[]) => { setPickedState(ids); writePick(cls.id, ids); };
  if (q.error) return <ErrorBox error={q.error} />;
  if (q.isLoading) return <Loading />;
  const open = sortOpen((q.data ?? []).filter((a) => a.status === "open"));
  const a = open.find((x) => x.id === selected) ?? open[0];
  const byId = new Map(allStudents.map((s) => [s.id, s]));
  const missing = a ? a.homework_checks.filter((c) => c.status === "missing").map((c) => byId.get(c.student_id)!).filter(Boolean).sort((x, y) => x.student_no - y.student_no) : [];
  const byStudent = missingByStudent(open, allStudents);
  // 依選定項目：只看勾選的作業，任一項有缺交就列出，並寫出缺哪幾項
  const pickedOpen = open.filter((x) => picked.includes(x.id));
  const byPicked = missingByStudent(pickedOpen, allStudents);

  return (
    <>
      <PageTitle>作業小管家</PageTitle>
      <HomeworkTabs />
      {!a ? <Empty>目前沒有進行中的作業。先到「今日作業」新增一份。</Empty> : (
        <div className="card p-4">
          <div className="mb-4 flex gap-2">
            <button className={view === "item" ? "chip-on" : "chip"} onClick={() => setView("item")}>依作業</button>
            <button className={view === "student" ? "chip-on" : "chip"} onClick={() => setView("student")}>依學生</button>
            <button className={view === "picked" ? "chip-on" : "chip"} onClick={() => setView("picked")}>依選定項目</button>
          </div>
          {view === "picked" ? (
            <>
              <p className="mb-2 text-sm text-muted">勾選要看的作業，列出這幾項中任一項有缺交的學生。</p>
              <div className="mb-4 flex flex-wrap gap-2">
                {open.map((x) => {
                  const on = picked.includes(x.id);
                  const miss = x.homework_checks.filter((c) => c.status === "missing").length;
                  return (
                    <label key={x.id} className={`${on ? "chip-on" : "chip"} cursor-pointer`}>
                      <input type="checkbox" className="mr-1.5" checked={on} onChange={() => setPicked(on ? picked.filter((i) => i !== x.id) : [...picked, x.id])} />
                      {itemTitle(items, x.item_id, x.note)}<span className="ml-1 opacity-70">缺 {miss}</span>
                    </label>
                  );
                })}
                {open.length > 1 && <button className="text-sm font-bold text-muted underline" onClick={() => setPicked(pickedOpen.length === open.length ? [] : open.map((x) => x.id))}>{pickedOpen.length === open.length ? "全部取消" : "全選"}</button>}
              </div>
              {pickedOpen.length === 0 ? <Empty>先勾選要看的作業。</Empty> : (<>
                <div className="mb-3 text-lg font-black">選定的 {pickedOpen.length} 項｜有缺交的學生 {byPicked.length} 人</div>
                {byPicked.length === 0 ? <AllDone /> : (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {byPicked.map(({ student: s, assignments }) => (
                      <div key={s.id} className="rounded-xl border border-rose bg-rose p-4 text-rose-ink">
                        <div className="flex items-baseline gap-2 font-black">
                          <span className="text-3xl leading-none">{s.student_no}</span>
                          <span className="text-xl">{s.name_zh}</span>
                          <span className="ml-auto text-lg">缺 {assignments.length}</span>
                        </div>
                        <ul className="mt-2 space-y-0.5 text-lg font-bold">
                          {assignments.map((x) => <li key={x.id}>{itemTitle(items, x.item_id, x.note)}</li>)}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
              </>)}
            </>
          ) : view === "item" ? (
            <>
              <div className="tabbar mb-4">
                {open.map((x) => (
                  <button key={x.id} className={x.id === a.id ? "chip-on" : "chip"} onClick={() => setSelected(x.id)}>{itemTitle(items, x.item_id, x.note)}</button>
                ))}
              </div>
              <div className="mb-3 text-lg font-black">{itemTitle(items, a.item_id, a.note)}｜目前缺交 {missing.length} 人</div>
              {missing.length === 0 ? <AllDone /> : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                  {missing.map((s) => (
                    <div key={s.id} className="rounded-xl border border-rose bg-rose p-4 text-center text-rose-ink">
                      <div className="text-3xl font-black leading-none">{s.student_no}</div>
                      <div className="mt-2 text-xl font-black">{s.name_zh}</div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="mb-3 text-lg font-black">進行中的作業｜有缺交的學生 {byStudent.length} 人</div>
              {byStudent.length === 0 ? <AllDone /> : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {byStudent.map(({ student: s, assignments }) => (
                    <div key={s.id} className="rounded-xl border border-rose bg-rose p-4 text-rose-ink">
                      <div className="flex items-baseline gap-2 font-black">
                        <span className="text-3xl leading-none">{s.student_no}</span>
                        <span className="text-xl">{s.name_zh}</span>
                        <span className="ml-auto text-lg">缺 {assignments.length}</span>
                      </div>
                      <ul className="mt-2 space-y-0.5 text-lg font-bold">
                        {assignments.map((x) => <li key={x.id}>{itemTitle(items, x.item_id, x.note)}</li>)}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}
