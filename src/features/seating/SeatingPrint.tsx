import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useClassData } from "../../lib/classData";
import { ErrorBox, Loading } from "../../shared/ui";
import { useLayouts, useSeats } from "./api";
import { groupMembers, groupName } from "./logic/seating";
import type { Seat, Student } from "../../lib/types";

/** 列印樣式（每台裝置記住）：組別卡（預設，老師 2026-12-20 提供的樣式）或座位圖（原本的） */
type Style = "cards" | "map";
const STYLE_KEY = "mumu.seating.print.style";
const NAMES_KEY = "mumu.seating.print.names";
const read = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* 記不住就用預設 */ } };

/** 列印／輸出 PDF：組別卡或座位圖，可以選要不要印名字 */
export function SeatingPrint() {
  const [style, setStyleState] = useState<Style>(() => (read(STYLE_KEY, "cards") === "map" ? "map" : "cards"));
  const [names, setNamesState] = useState(() => read(NAMES_KEY, "0") === "1");
  const setStyle = (v: Style) => { setStyleState(v); write(STYLE_KEY, v); };
  const setNames = (v: boolean) => { setNamesState(v); write(NAMES_KEY, v ? "1" : "0"); };
  const { layoutId } = useParams();
  const { cls, allStudents } = useClassData();
  const layouts = useLayouts(cls.id);
  const seatsQ = useSeats(layoutId);
  if (layouts.error || seatsQ.error) return <ErrorBox error={layouts.error || seatsQ.error} />;
  const layout = layouts.data?.find((l) => l.id === layoutId);
  if (!layout || !seatsQ.data) return <Loading />;
  const byId = new Map(allStudents.map((s) => [s.id, s]));
  const toolbar = (
    <div className="no-print mx-auto mb-4 flex max-w-3xl flex-wrap items-center gap-2">
      <Link to="/seating" className="btn">← 回座位表</Link>
      <div className="inline-flex gap-1 rounded-xl bg-sage-soft/60 p-1" role="radiogroup" aria-label="列印樣式">
        {([["cards", "組別卡"], ["map", "座位圖"]] as const).map(([v, label]) => (
          <button key={v} type="button" role="radio" aria-checked={style === v} onClick={() => setStyle(v)}
            className={`rounded-lg px-4 py-1.5 font-bold ${style === v ? "bg-sheet text-sage shadow-sm" : "text-muted"}`}>{label}</button>
        ))}
      </div>
      <label className="flex items-center gap-1.5 font-bold"><input type="checkbox" className="h-5 w-5" checked={names} onChange={(e) => setNames(e.target.checked)} />印名字</label>
      <button className="btn-primary" onClick={() => window.print()}>列印／輸出 PDF</button>
      <span className="text-sm text-muted">A4 直式</span>
    </div>
  );
  if (style === "cards") return <GroupCards seats={seatsQ.data} rows={layout.rows} cols={layout.cols} byId={byId} names={names} toolbar={toolbar} />;
  const gap = 2;
  const seatW = (196 - (layout.cols - 1) * gap) / layout.cols;
  const seatH = (285 - 12 - 5 - (layout.rows - 1) * gap) / layout.rows;

  return (
    <div className="print-root">
      <style>{`
        @page { size: A4 portrait; margin: 6mm; }
        .sheet { width: 198mm; margin: 0 auto; background: #fff; color: #000; }
        .p-board { width: 112mm; height: 10mm; line-height: 8mm; margin: 0 auto 2mm; border: 1px solid #000; text-align: center; font-weight: 700; font-size: 10pt; }
        .p-grid { display: grid; grid-template-columns: repeat(${layout.cols}, ${seatW}mm); column-gap: ${gap}mm; row-gap: ${gap}mm; width: 196mm; margin: 0 auto; }
        .p-label { text-align: center; font-size: 7.5pt; font-weight: 700; }
        .p-seat { height: ${seatH}mm; border: 0.8px solid #000; padding: 1.2mm; display: flex; flex-direction: column; overflow: hidden; }
        .p-no { font-size: 5.8pt; text-align: center; }
        .p-cn { font-size: 9.2pt; font-weight: 700; text-align: center; }
        .p-en { font-size: 5.8pt; text-align: center; margin-top: .25mm; }
        .p-role { font-size: 5.6pt; text-align: center; min-height: 2mm; margin-top: .35mm; }
        .p-big { font-size: 22pt; font-weight: 900; text-align: center; line-height: 1.1; }
        .p-note { flex: 1; border-top: 0.7px solid #aaa; margin-top: 1mm; }
        @media screen { .print-root { padding: 16px; background: var(--color-paper); min-height: 100vh; } .sheet { padding: 6mm; box-shadow: 0 2px 12px rgba(0,0,0,.1); } }
        @media print { .no-print { display: none !important; } html, body { background: #fff !important; } }
      `}</style>
      {toolbar}
      <div className="sheet">
        <div className="p-board">黑板</div>
        <div className="p-grid">
          {Array.from({ length: layout.cols }, (_, c) => <div key={`g${c}`} className="p-label">{groupName(c, layout.cols)}</div>)}
          {Array.from({ length: layout.rows }, (_, r) => Array.from({ length: layout.cols }, (_, c) => {
            const seat = seatsQ.data!.find((s) => s.row === r && s.col === c);
            const st = seat?.student_id ? byId.get(seat.student_id) : undefined;
            return (
              <div key={`${r}-${c}`} className="p-seat">
                {st ? (<>
                  <div className={names ? "p-no" : "p-big"}>{names ? `${st.student_no}號` : st.student_no}</div>
                  {names && <div className="p-cn">{st.name_zh}</div>}
                  {names && <div className="p-en">{st.name_en}</div>}
                  <div className="p-role">{seat?.is_leader ? "組長" : ""}</div>
                </>) : <div className="p-cn" style={{ color: "#aaa" }}>空位</div>}
                <div className="p-note" />
              </div>
            );
          }))}
        </div>
      </div>
    </div>
  );
}

/**
 * 組別卡（老師提供的樣式）：每組一張卡，座號放大（一列 3 個，組名放在最後一格），兩欄排列、虛線方便剪開；
 * 最後一列是兩份「各組名單」對照表。勾「印名字」時座號下面加小字姓名
 */
function GroupCards({ seats, rows, cols, byId, names, toolbar }: {
  seats: Seat[]; rows: number; cols: number; byId: Map<string, Student>; names: boolean; toolbar: React.ReactNode;
}) {
  const groups = groupMembers(seats, rows, cols);
  const most = Math.max(1, ...groups.map((g) => g.studentIds.length));
  const lines = Math.ceil((most + 1) / 3);           // 每張卡幾列（含組名那一格）
  const cardRows = Math.ceil(groups.length / 2);
  const cellH = (285 - 1) / (cardRows + 1);            // 卡片列＋最後的對照表列，平均分配 A4 高度
  const numPt = Math.min(50, ((cellH - 10) / lines) * (names ? 1.7 : 2.3));
  const label = (id: string) => byId.get(id);
  // 對照表盡量滿版：依每格的高、寬算字的大小（mm → pt 約 ×2.83）
  const rowMm = (cellH - 5 - 2) / (most + 1);
  const colMm = (198 / 2 - 5) / Math.max(1, groups.length);
  const tdPt = Math.min(rowMm * 2.83 * (names ? 0.5 : 0.82), colMm * 2.83 / 1.35);
  const thPt = Math.min(rowMm * 2.83 * 0.42, colMm * 2.83 / 3.4);
  const table = (
    <table className="g-table">
      <thead><tr>{groups.map((g) => <th key={g.group}>{g.name}</th>)}</tr></thead>
      <tbody>
        {Array.from({ length: most }, (_, i) => (
          <tr key={i}>{groups.map((g) => {
            const st = g.studentIds[i] ? label(g.studentIds[i]) : undefined;
            return <td key={g.group}>{st ? (names ? <>{st.student_no}<span className="g-tname">{st.name_zh}</span></> : st.student_no) : ""}</td>;
          })}</tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <div className="print-root">
      <style>{`
        @page { size: A4 portrait; margin: 6mm; }
        .g-sheet { width: 198mm; margin: 0 auto; background: #fff; color: #000; display: grid; grid-template-columns: 1fr 1fr; }
        .g-cell { height: ${cellH}mm; padding: 2.5mm; border: 0.6px dashed #888; display: flex; overflow: hidden; break-inside: avoid; }
        .g-card { flex: 1; border: 1.6px solid #000; display: grid; grid-template-columns: repeat(3, 1fr); grid-template-rows: repeat(${lines}, 1fr); align-items: center; padding: 1mm 3mm; }
        .g-num { text-align: center; font-weight: 900; font-size: ${numPt}pt; line-height: 1; font-variant-numeric: tabular-nums; }
        .g-name { display: block; font-size: ${Math.max(9, numPt * 0.24)}pt; font-weight: 700; margin-top: 1mm; line-height: 1.1; }
        .g-label { text-align: center; font-weight: 900; font-size: ${Math.max(14, numPt * 0.34)}pt; align-self: end; padding-bottom: 2mm; }
        .g-table { flex: 1; height: 100%; border-collapse: collapse; table-layout: fixed; align-self: stretch; }
        .g-table th, .g-table td { border: 1.2px solid #000; text-align: center; padding: 0; line-height: 1; }
        .g-table th { font-size: ${thPt}pt; font-weight: 900; height: ${rowMm}mm; }
        .g-table td { font-size: ${tdPt}pt; font-weight: 900; height: ${rowMm}mm; font-variant-numeric: tabular-nums; }
        .g-tname { display: block; font-size: ${Math.max(6, Math.min(rowMm * 2.83 * 0.26, colMm * 2.83 / 3.3))}pt; font-weight: 700; line-height: 1.1; margin-top: .4mm; }
        @media screen { .print-root { padding: 16px; background: var(--color-paper); min-height: 100vh; } .g-sheet { padding: 6mm; box-shadow: 0 2px 12px rgba(0,0,0,.1); } }
        @media print { .no-print { display: none !important; } html, body { background: #fff !important; } }
      `}</style>
      {toolbar}
      <div className="g-sheet">
        {groups.map((g) => (
          <div key={g.group} className="g-cell">
            <div className="g-card">
              {g.studentIds.map((id) => {
                const st = label(id);
                return <div key={id} className="g-num">{st?.student_no}{names && st && <span className="g-name">{st.name_zh}</span>}</div>;
              })}
              <div className="g-label" style={{ gridColumn: "3", gridRow: String(lines) }}>{g.name}</div>
            </div>
          </div>
        ))}
        {groups.length % 2 === 1 && <div className="g-cell" />}
        <div className="g-cell">{table}</div>
        <div className="g-cell">{table}</div>
      </div>
    </div>
  );
}
