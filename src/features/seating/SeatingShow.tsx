import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useClassData } from "../../lib/classData";
import { ErrorBox, Loading } from "../../shared/ui";
import { useLayouts, useSeats } from "./api";
import { groupName } from "./logic/seating";

/**
 * 座位表全螢幕展示（老師需求：排好座位投影給全班看，不要雜項、座號姓名要大）。
 * 只顯示黑板、組別與座位；字級依畫面與座位數自動放大。可以翻轉成「從講台看」的方向。
 */
export function SeatingShow() {
  const { layoutId } = useParams();
  const { cls, allStudents } = useClassData();
  const layouts = useLayouts(cls.id);
  const seatsQ = useSeats(layoutId);
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 1200, h: 700 });
  const [flip, setFlip] = useState(false);
  const [showEn, setShowEn] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [layouts.data, seatsQ.data]);

  if (layouts.error || seatsQ.error) return <ErrorBox error={layouts.error || seatsQ.error} />;
  const layout = layouts.data?.find((l) => l.id === layoutId);
  if (!layout || !seatsQ.data) return <Loading />;
  const byId = new Map(allStudents.map((s) => [s.id, s]));
  const gap = Math.max(6, Math.min(box.w, box.h) * 0.012);
  const labelH = Math.max(22, box.h * 0.05);
  const cellW = (box.w - (layout.cols - 1) * gap) / layout.cols;
  const cellH = (box.h - labelH - gap - (layout.rows - 1) * gap) / layout.rows;
  const nameSize = Math.min(cellH * (showEn ? 0.3 : 0.38), cellW * 0.24);
  const noSize = Math.min(cellH * 0.22, cellW * 0.16);
  const rows = Array.from({ length: layout.rows }, (_, r) => r);
  const cols = Array.from({ length: layout.cols }, (_, c) => c);
  const rowOrder = flip ? [...rows].reverse() : rows;
  const colOrder = flip ? [...cols].reverse() : cols;
  const fullScreen = () => { void document.documentElement.requestFullscreen?.().catch(() => {}); };

  const boardBar = <div className="mx-auto w-1/2 rounded-lg border-2 border-ink/60 bg-sheet py-1 text-center font-black tracking-widest" style={{ fontSize: Math.max(16, labelH * 0.55) }}>黑板</div>;

  return (
    <div className="flex h-dvh flex-col gap-3 bg-paper p-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link to="/seating" className="btn px-3! py-1!">← 回座位表</Link>
        <button className="btn-primary px-3! py-1!" onClick={fullScreen}>全螢幕</button>
        <button className={`${flip ? "chip-on" : "chip"} px-3! py-1!`} aria-pressed={flip} onClick={() => setFlip(!flip)}>從講台看</button>
        <button className={`${showEn ? "chip-on" : "chip"} px-3! py-1!`} aria-pressed={showEn} onClick={() => setShowEn(!showEn)}>顯示英文名</button>
        <span className="ml-auto font-black">{cls.name}・{layout.name}</span>
      </div>
      {!flip && boardBar}
      <div ref={ref} className="min-h-0 flex-1">
        <div className="grid h-full" style={{ gridTemplateColumns: `repeat(${layout.cols}, minmax(0,1fr))`, gridTemplateRows: `${labelH}px repeat(${layout.rows}, minmax(0,1fr))`, gap }}>
          {colOrder.map((c) => <div key={`g${c}`} className="flex items-end justify-center font-black text-sage" style={{ fontSize: labelH * 0.6 }}>{groupName(c, layout.cols)}</div>)}
          {rowOrder.map((r) => colOrder.map((c) => {
            const seat = seatsQ.data!.find((s) => s.row === r && s.col === c);
            const st = seat?.student_id ? byId.get(seat.student_id) : undefined;
            return (
              <div key={`${r}-${c}`} className={`relative flex min-h-0 min-w-0 flex-col items-center justify-center overflow-hidden rounded-xl border-2 ${st ? "border-line bg-sheet" : "border-dashed border-line bg-paper"}`}>
                {st ? (<>
                  <div className="font-black leading-none text-muted tabular-nums" style={{ fontSize: noSize }}>{st.student_no}</div>
                  <div className="max-w-full truncate px-1 font-black leading-tight" style={{ fontSize: nameSize }}>{st.name_zh}</div>
                  {showEn && st.name_en && <div className="max-w-full truncate px-1 font-bold leading-tight text-muted" style={{ fontSize: nameSize * 0.45 }}>{st.name_en}</div>}
                  {seat?.is_leader && <span className="absolute right-1.5 top-1 rounded-full bg-gold-soft px-2 font-black text-gold-ink" style={{ fontSize: Math.max(11, noSize * 0.6) }}>組長</span>}
                </>) : <div className="font-bold text-muted" style={{ fontSize: noSize }}>空位</div>}
              </div>
            );
          }))}
        </div>
      </div>
      {flip && boardBar}
    </div>
  );
}
