import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useClassData } from "../../lib/classData";
import { useToast } from "../../shared/Toast";
import { ErrorBox, Loading, PageTitle } from "../../shared/ui";
import { useLayouts, useSeatMutations, useSeats } from "./api";
import { groupName, randomAssign } from "./logic/seating";
import { dropChanges, rowChanges } from "./logic/seatMoves";
import type { Student } from "../../lib/types";

export function SeatingPage() {
  const { cls, students } = useClassData();
  const layouts = useLayouts(cls.id);
  const [viewId, setViewId] = useState<string | null>(null);
  const list = layouts.data ?? [];
  const layout = list.find((l) => l.id === viewId) ?? list.find((l) => l.is_current) ?? list[list.length - 1];
  const seatsQ = useSeats(layout?.id);
  const m = useSeatMutations(cls.id, layout?.id);
  const toast = useToast();

  useEffect(() => {
    if (layouts.isSuccess && list.length === 0 && !m.createFirst.isPending) m.createFirst.mutate();
  }, [layouts.isSuccess, list.length]); // eslint-disable-line react-hooks/exhaustive-deps

  if (layouts.error || seatsQ.error) return <ErrorBox error={layouts.error || seatsQ.error} />;
  if (!layout || seatsQ.isLoading) return <Loading />;

  const seats = seatsQ.data ?? [];
  const used = new Set(seats.map((s) => s.student_id).filter(Boolean));
  const unassigned = students.filter((s) => !used.has(s.id));
  const byId = new Map(students.map((s) => [s.id, s]));

  function randomize() {
    m.replaceAll.mutate(randomAssign(students.map((s) => s.id), layout!.rows, layout!.cols), {
      onSuccess: () => toast("已完成隨機排座位"),
      onError: () => toast("隨機排座位失敗，請再試一次"),
    });
  }
  function clearAll() {
    if (!window.confirm("確定要清空這張座位表的所有座位嗎？")) return;
    m.replaceAll.mutate([], { onSuccess: () => toast("已清空座位") });
  }
  function saveAs() {
    const name = window.prompt("新座位表的名稱", `${new Date().getMonth() + 1} 月座位`);
    if (!name) return;
    m.saveAs.mutate({ name, rows: layout!.rows, cols: layout!.cols, seats }, {
      onSuccess: (id) => { setViewId(id); toast(`已另存為「${name}」，並設為目前座位表`); },
    });
  }

  return (
    <>
      <PageTitle right={<span className="text-sm text-muted">已安排 {students.length - unassigned.length} / {students.length} 位</span>}>座位表</PageTitle>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <select id="layout" className="input w-auto" value={layout.id} onChange={(e) => setViewId(e.target.value)}>
          {list.map((l) => <option key={l.id} value={l.id}>{l.name}{l.is_current ? "（目前）" : ""}</option>)}
        </select>
        {!layout.is_current && <button className="btn-soft" onClick={() => m.makeCurrent.mutate(layout.id)}>設為目前座位表</button>}
        <button className="btn-soft" onClick={randomize} disabled={m.replaceAll.isPending}>隨機排座位</button>
        <button className="btn" onClick={saveAs}>另存新座位表</button>
        <Link className="btn-primary" to={`/seating/${layout.id}/show`}>全螢幕展示</Link>
        <Link className="btn" to={`/seating/${layout.id}/print`}>列印／輸出 PDF</Link>
        <button className="btn-danger" onClick={clearAll}>全部清空</button>
      </div>

      <SeatEditor layout={layout} seats={seats} students={students} unassigned={unassigned} byId={byId}
        onChanges={(changes, done) => changes.length && m.applySeats.mutate(changes, { onSuccess: done, onError: () => toast("座位沒有存到，請再試一次") })}
        onLeader={(row, col, on) => m.setLeader.mutate({ row, col, on })} />
    </>
  );
}

type Pos = { row: number; col: number };

/**
 * 座位編輯（老師回饋 2026-12-22：下拉選單難按）：
 * 1. 拖拉：尚未安排的學生在最下面，拖到座位上；座位上的學生可以拖到別的座位（有人就交換），拖回下面就移出座位。
 *    也可以「點一下學生、再點座位」放上去。
 * 2. 整排輸入：每排旁邊打座號，例如「17 11 21 24 18 30」，由左到右一次排好；「-」是空位。
 */
function SeatEditor({ layout, seats, students, unassigned, byId, onChanges, onLeader }: {
  layout: { rows: number; cols: number }; seats: import("../../lib/types").Seat[]; students: Student[]; unassigned: Student[];
  byId: Map<string, Student>;
  onChanges: (changes: import("./logic/seatMoves").SeatChange[], done?: () => void) => void;
  onLeader: (row: number, col: number, on: boolean) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [rowMode, setRowMode] = useState(false);
  const pressRef = useRef<{ id: string; x: number; y: number; started: boolean } | null>(null);
  const pickedRef = useRef(picked);
  pickedRef.current = picked;
  const at = (r: number, c: number) => seats.find((x) => x.row === r && x.col === c);

  const place = (studentId: string, to: Pos | "pool") => {
    if (to === "pool") {
      const from = seats.find((x) => x.student_id === studentId);
      if (from) onChanges([{ row: from.row, col: from.col, studentId: null }]);
    } else onChanges(dropChanges(seats, studentId, to));
  };
  const targetAt = (x: number, y: number): Pos | "pool" | null => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-drop]");
    if (!el) return null;
    if (el.dataset.drop === "pool") return "pool";
    const [r, c] = el.dataset.drop!.split(",").map(Number);
    return { row: r, col: c };
  };
  // 拖拉：按下後移動一點點就開始拖（手指、滑鼠都可以）；沒有移動就是「點一下」
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const p = pressRef.current;
      if (!p) return;
      if (!p.started && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6) p.started = true;
      if (!p.started) return;
      setDrag({ id: p.id, x: e.clientX, y: e.clientY });
      const t = targetAt(e.clientX, e.clientY);
      setOver(t === null ? null : t === "pool" ? "pool" : `${t.row},${t.col}`);
    };
    const up = (e: PointerEvent) => {
      const p = pressRef.current;
      pressRef.current = null;
      if (!p) return;
      if (p.started) {
        const t = targetAt(e.clientX, e.clientY);
        if (t) place(p.id, t);
        setPicked(null);
      } else {
        // 點一下：選學生；再點一次同一位就取消。已經選了別人、這次點的是座位上的學生：放到這個座位（交換）
        const cur = pickedRef.current;
        const t = cur && cur !== p.id ? targetAt(e.clientX, e.clientY) : null;
        if (cur && t && t !== "pool") { place(cur, t); setPicked(null); }
        else setPicked(cur === p.id ? null : p.id);
      }
      setDrag(null); setOver(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); };
  });
  const grab = (id: string) => ({
    onPointerDown: (e: React.PointerEvent) => { if (e.pointerType === "mouse" && e.button !== 0) return; pressRef.current = { id, x: e.clientX, y: e.clientY, started: false }; },
    style: { touchAction: "none" as const, userSelect: "none" as const, WebkitUserSelect: "none" as const },
  });
  const tapSeat = (pos: Pos) => {
    if (!picked) return;
    place(picked, pos); setPicked(null);
  };
  const pad = (n: number) => String(n).padStart(2, "0");

  return (
    <>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted">把下面的學生拖到座位上；座位上的學生可以拖到別的座位（有人就交換），拖回下面就移出。也可以先點學生，再點座位。</p>
        <button type="button" className={`${rowMode ? "chip-on" : "chip"} ml-auto`} aria-pressed={rowMode} onClick={() => setRowMode(!rowMode)}>整排輸入座號</button>
      </div>
      <div className="card mb-1 p-2 text-center font-bold">黑板</div>
      <div className="mb-3 text-center text-xs text-muted">教室前方</div>
      <div className="overflow-x-auto pb-2">
        <div className="mx-auto grid min-w-[760px] gap-1.5" style={{ gridTemplateColumns: `${rowMode ? "minmax(170px, 1.4fr) " : ""}repeat(${layout.cols}, minmax(0, 1fr))` }}>
          {rowMode && <div className="text-center text-sm font-black text-muted">整排輸入（由左到右）</div>}
          {Array.from({ length: layout.cols }, (_, c) => (
            <div key={`g${c}`} className="text-center text-sm font-black text-sage">{groupName(c, layout.cols)}</div>
          ))}
          {Array.from({ length: layout.rows }, (_, r) => [
            rowMode && <RowInput key={`in${r}`} row={r} cols={layout.cols} students={students}
              current={Array.from({ length: layout.cols }, (_, c) => { const sid = at(r, c)?.student_id; return sid ? String(byId.get(sid)?.student_no ?? "-") : "-"; }).join(" ").replace(/( -)+$/, "")}
              onApply={(changes, done) => onChanges(changes, done)} />,
            ...Array.from({ length: layout.cols }, (_, c) => {
              const seat = at(r, c);
              const st = seat?.student_id ? byId.get(seat.student_id) : undefined;
              const k = `${r},${c}`;
              const hot = over === k;
              return (
                <div key={k} data-drop={k} onClick={() => { if (!st) tapSeat({ row: r, col: c }); }}
                  className={`card flex min-h-20 flex-col items-center justify-center gap-0.5 p-1.5 text-center transition ${hot ? "ring-4 ring-sage" : ""} ${picked && !st ? "border-sage border-dashed" : ""}`}>
                  {st ? (
                    <>
                      <div {...grab(st.id)} className={`flex w-full cursor-grab flex-col items-center rounded-lg py-1 ${picked === st.id ? "bg-gold-soft ring-2 ring-gold-ink" : "bg-sage-soft"} ${drag?.id === st.id ? "opacity-40" : ""}`}>
                        <span className="text-xl font-black leading-none tabular-nums">{pad(st.student_no)}</span>
                        <span className="max-w-full truncate text-sm font-bold">{st.name_zh}</span>
                      </div>
                      <label className="flex items-center gap-1 text-xs" onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" checked={!!seat?.is_leader} onChange={(e) => onLeader(r, c, e.target.checked)} />組長
                      </label>
                    </>
                  ) : <span className="text-sm text-muted">{picked ? "放這裡" : "空位"}</span>}
                </div>
              );
            }),
          ])}
        </div>
      </div>

      <section data-drop="pool" className={`card mt-3 p-3 transition ${over === "pool" ? "ring-4 ring-rose" : ""}`}>
        <h2 className="mb-2 text-sm font-bold">尚未安排的學生｜{unassigned.length} 人<span className="ml-2 font-normal text-muted">（把座位上的學生拖到這裡就移出座位）</span></h2>
        {unassigned.length ? (
          <div className="flex flex-wrap gap-2">
            {unassigned.map((s) => (
              <div key={s.id} {...grab(s.id)}
                className={`flex min-w-16 cursor-grab flex-col items-center rounded-xl border-2 px-3 py-2 ${picked === s.id ? "border-gold-ink bg-gold-soft" : "border-line bg-sheet"} ${drag?.id === s.id ? "opacity-40" : ""}`}>
                <span className="text-xl font-black leading-none tabular-nums">{pad(s.student_no)}</span>
                <span className="text-sm font-bold">{s.name_zh}</span>
              </div>
            ))}
          </div>
        ) : <p className="text-sm text-muted">✓ 全部學生皆已安排</p>}
      </section>

      {drag && (() => {
        const s = byId.get(drag.id);
        return s ? (
          <div className="pointer-events-none fixed z-50 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center rounded-xl border-2 border-sage bg-sheet px-3 py-2 shadow-xl"
            style={{ left: drag.x, top: drag.y }}>
            <span className="text-xl font-black leading-none tabular-nums">{pad(s.student_no)}</span>
            <span className="text-sm font-bold">{s.name_zh}</span>
          </div>
        ) : null;
      })()}
    </>
  );
}

function RowInput({ row, cols, students, current, onApply }: {
  row: number; cols: number; students: Student[]; current: string;
  onApply: (changes: import("./logic/seatMoves").SeatChange[], done?: () => void) => void;
}) {
  const [text, setText] = useState(current);
  const [err, setErr] = useState("");
  useEffect(() => { setText(current); }, [current]);
  const apply = () => {
    const r = rowChanges(text, row, cols, students);
    if ("error" in r) { setErr(r.error); return; }
    setErr(""); onApply(r.changes);
  };
  return (
    <div className="card flex flex-col justify-center gap-1 p-1.5">
      <div className="flex gap-1">
        <input className="input min-w-0 flex-1 px-2! py-1.5! text-sm tabular-nums" inputMode="numeric" aria-label={`第 ${row + 1} 排座號`}
          placeholder="例：17 11 21" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && apply()} />
        <button type="button" className="btn-primary px-2! py-1! text-sm" disabled={text.trim() === current.trim()} onClick={apply}>套用</button>
      </div>
      <span className={`text-xs ${err ? "font-bold text-rose-ink" : "text-muted"}`}>{err || `第 ${row + 1} 排・- 是空位`}</span>
    </div>
  );
}
