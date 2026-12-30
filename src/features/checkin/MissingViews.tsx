import { useState } from "react";
import { Empty } from "../../shared/ui";

export type MissStudent = { id: string; student_no: number; name_zh: string };
export type MissItem = { id: string; label: string; missing: MissStudent[] };

const AllDone = () => <div className="rounded-xl bg-sage-soft p-8 text-center text-2xl font-black text-sage">✓ 全班完成</div>;

/**
 * 缺交總覽的「依項目／依學生」兩種看法（12/30 老師需求：三個打卡台都要跟作業小管家一樣）。
 * 只負責畫：每一項的缺交學生由各打卡台算好傳進來（免交、請假、已轉出都不算）。
 */
export function MissingViews({ items, emptyText, note, fixedView }: { items: MissItem[]; emptyText: string; note?: string; fixedView?: "item" | "student" }) {
  const [picked, setView] = useState<"item" | "student">("item");
  const view = fixedView ?? picked;
  const [selected, setSelected] = useState("");
  if (items.length === 0) return <Empty>{emptyText}</Empty>;
  const cur = items.find((i) => i.id === selected) ?? items[0];
  const byStudent = new Map<string, { s: MissStudent; items: MissItem[] }>();
  for (const it of items) for (const s of it.missing) {
    const r = byStudent.get(s.id) ?? { s, items: [] };
    r.items.push(it);
    byStudent.set(s.id, r);
  }
  const students = [...byStudent.values()].sort((a, b) => a.s.student_no - b.s.student_no);
  return (
    <div className="card p-4">
      {!fixedView && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <button type="button" className={view === "item" ? "chip-on" : "chip"} aria-pressed={view === "item"} onClick={() => setView("item")}>依項目</button>
          <button type="button" className={view === "student" ? "chip-on" : "chip"} aria-pressed={view === "student"} onClick={() => setView("student")}>依學生</button>
          {note && <span className="text-sm text-muted">{note}</span>}
        </div>
      )}
      {view === "item" ? (
        <>
          <div className="tabbar mb-4 flex flex-wrap gap-2">
            {items.map((x) => (
              <button key={x.id} type="button" className={x.id === cur.id ? "chip-on" : "chip"} aria-pressed={x.id === cur.id} onClick={() => setSelected(x.id)}>
                {x.label}<span className="ml-1 opacity-70">缺 {x.missing.length}</span>
              </button>
            ))}
          </div>
          <div className="mb-3 text-lg font-black">{cur.label}｜目前缺 {cur.missing.length} 人</div>
          {cur.missing.length === 0 ? <AllDone /> : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
              {cur.missing.map((s) => (
                <div key={s.id} className="rounded-xl border border-rose bg-rose p-4 text-center text-rose-ink">
                  <div className="text-3xl leading-none font-black tabular-nums">{s.student_no}</div>
                  <div className="mt-2 text-xl font-black">{s.name_zh}</div>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="mb-3 text-lg font-black">{items.length} 項｜有缺的學生 {students.length} 人</div>
          {students.length === 0 ? <AllDone /> : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {students.map(({ s, items: its }) => (
                <div key={s.id} className="rounded-xl border border-rose bg-rose p-4 text-rose-ink">
                  <div className="flex items-baseline gap-2 font-black">
                    <span className="text-3xl leading-none tabular-nums">{s.student_no}</span>
                    <span className="text-xl">{s.name_zh}</span>
                    <span className="ml-auto text-lg">缺 {its.length}</span>
                  </div>
                  <ul className="mt-2 space-y-0.5 text-lg font-bold">{its.map((x) => <li key={x.id}>{x.label}</li>)}</ul>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
