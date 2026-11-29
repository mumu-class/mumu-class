import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useClassData } from "../../lib/classData";
import type { LogCategory, StudentLog } from "../../lib/types";
import { useLogData, type StudentInfo } from "./LogData";
import { CATEGORIES, categoryLabel, isCategory } from "./logic/categories";
import { seatText } from "./logic/exportRows";
import { EMPTY_FILTER, filterToParams } from "./logic/filter";
import { countCategories, groupBy, heatLevel, summarize } from "./logic/stats";
import { md, weekNo, weekText } from "./logic/weeks";
import { NumButton } from "./LogPerson";
import { CategoryBars, Metrics, Panel } from "./parts";

const HEAT = ["bg-sheet", "bg-[#e4f0e7]", "bg-[#c5dfcd]", "bg-[#9bc3a7]", "bg-[#5f8f6f] text-white"];

/** 全班週報（PRD F04）：單週分類統計與學期週次熱度表 */
export function LogWeek() {
  const { students } = useClassData();
  const { active, weeks, currentWeek, pickable } = useLogData();
  const [params, setParams] = useSearchParams();
  const mode = params.get("m") === "heat" ? "heat" : "single";
  const week = Math.min(weeks.length, Math.max(0, Number(params.get("w") ?? (currentWeek || 1)) || 0));
  const set = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) if (v === undefined) p.delete(k); else p.set(k, v);
    setParams(p, { replace: true });
  };
  const navigate = useNavigate();
  const byWeek = useMemo(() => groupBy(active, (r) => weekNo(weeks, r.event_date)), [active, weeks]);

  // 全班列：在籍學生（含零紀錄）＋本學期有紀錄的已轉出學生
  const roster: StudentInfo[] = pickable.filter((s) => !s.left || active.some((r) => r.student_id === s.id));
  /** 鑽取：到個人紀錄，帶入學生＋週次＋分類 */
  const drill = (studentId: string, no: number, c: LogCategory | "all") => {
    const w = weeks.find((x) => x.no === no);
    const p = filterToParams({ ...EMPTY_FILTER, category: c, from: w?.start ?? "", to: w?.end ?? "" }, { s: studentId, wk: no ? undefined : "0" });
    navigate(`/logs/person?${p.toString()}#details`);
  };

  return (
    <>
      <div className="mb-3 flex gap-2" role="radiogroup" aria-label="週報模式">
        <button type="button" role="radio" aria-checked={mode === "single"} className={mode === "single" ? "chip-on" : "chip"} onClick={() => set({ m: undefined })}>單週分類統計</button>
        <button type="button" role="radio" aria-checked={mode === "heat"} className={mode === "heat" ? "chip-on" : "chip"} onClick={() => set({ m: "heat" })}>學期週次熱度表</button>
      </div>
      {mode === "single"
        ? <SingleWeek week={week} setWeek={(w) => set({ w: String(w) })} rows={byWeek.get(week) ?? []} byWeek={byWeek} roster={roster} drill={drill} studentsCount={students.length} />
        : <HeatMap roster={roster} drill={drill} cat={isCategory(params.get("c")) ? params.get("c") as LogCategory : "all"} setCat={(c) => set({ c: c === "all" ? undefined : c })} />}
    </>
  );
}

type Drill = (studentId: string, no: number, c: LogCategory | "all") => void;

function SingleWeek({ week, setWeek, rows, byWeek, roster, drill }: {
  week: number; setWeek: (w: number) => void; rows: StudentLog[]; byWeek: Map<number, StudentLog[]>;
  roster: StudentInfo[]; drill: Drill; studentsCount: number;
}) {
  const { weeks, currentWeek } = useLogData();
  const [sort, setSort] = useState<"seat" | "total" | LogCategory>("seat");
  const w = weeks.find((x) => x.no === week);
  const s = summarize(rows);
  const byStudent = groupBy(rows, (r) => r.student_id);
  const table = roster.map((st) => ({ st, c: countCategories(byStudent.get(st.id) ?? []) }));
  if (sort !== "seat") table.sort((a, b) => (sort === "total" ? b.c.total - a.c.total : b.c[sort] - a.c[sort]) || a.st.no - b.st.no);
  // 近六週（含選定週）
  const trend = weeks.filter((x) => x.no <= Math.max(week, 1) && x.no > Math.max(week, 1) - 6).map((x) => ({ no: x.no, n: byWeek.get(x.no)?.length ?? 0 }));
  const max = Math.max(1, ...trend.map((t) => t.n));
  const exportHref = `/logs/export?${filterToParams({ ...EMPTY_FILTER, from: w?.start ?? "", to: w?.end ?? "" }).toString()}`;

  return (
    <>
      <Panel>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn" aria-label="前一週" disabled={week <= 1} onClick={() => setWeek(week - 1)}>‹</button>
          <select className="input w-auto" aria-label="教學週次" value={week} onChange={(e) => setWeek(Number(e.target.value))}>
            {weeks.map((x) => <option key={x.no} value={x.no}>{weekText(x.no)}（{md(x.start)}–{md(x.end)}）{x.no === currentWeek ? "・本週" : ""}</option>)}
            {byWeek.has(0) && <option value={0}>未歸屬週次</option>}
          </select>
          <button type="button" className="btn" aria-label="後一週" disabled={week >= weeks.length || week === 0} onClick={() => setWeek(week + 1)}>›</button>
          {currentWeek > 0 && week !== currentWeek && <button type="button" className="btn" onClick={() => setWeek(currentWeek)}>本週</button>}
          <span className="font-black">{weekText(week)} <span className="text-sm font-normal text-muted">{w ? `${w.start}～${w.end}` : "學期範圍外的日期"}</span></span>
          <Link className="btn ml-auto" to={exportHref}>⇩ 匯出週報</Link>
        </div>
      </Panel>
      <Metrics items={[[s.records, "紀錄筆數"], [s.students, "涉及學生"], [s.notified, "已通知紀錄"]]} />
      <div className="grid gap-x-4 lg:grid-cols-2">
        <Panel title="本週分類分布"><CategoryBars rows={rows} /></Panel>
        <Panel title="近六週紀錄趨勢">
          <div className="flex h-32 items-end justify-around gap-2" role="img" aria-label={trend.map((t) => `第${t.no}週 ${t.n} 筆`).join("，")}>
            {trend.map((t) => (
              <div key={t.no} className="flex h-full flex-1 flex-col items-center justify-end text-xs">
                <b className="tabular-nums">{t.n}</b>
                <div className={`w-3/4 max-w-10 rounded-t ${t.no === week ? "bg-sage" : "bg-[#9bc3a7]"}`} style={{ height: `${Math.max(2, (t.n / max) * 75)}%` }} />
                <span className={t.no === week ? "font-black" : "text-muted"}>W{t.no}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>
      <Panel title="全班學生分類統計" right={
        <label className="flex items-center gap-2 text-sm">排序
          <select className="input w-auto py-1" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
            <option value="seat">座號</option><option value="total">合計次數</option>
            {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}次數</option>)}
          </select>
        </label>
      }>
        <div className="overflow-x-auto">
          <table className="w-full text-sm whitespace-nowrap">
            <thead><tr className="bg-paper text-muted">
              <th className="sticky left-0 bg-paper px-2 py-2 text-left">學生</th>
              {CATEGORIES.map((c) => (
                <th key={c.key} className="px-1 py-2"><button type="button" className={sort === c.key ? "font-black text-ink" : ""} onClick={() => setSort(c.key)}>{c.label}{sort === c.key ? " ↓" : ""}</button></th>
              ))}
              <th className="px-1 py-2"><button type="button" className={sort === "total" ? "font-black text-ink" : ""} onClick={() => setSort("total")}>合計{sort === "total" ? " ↓" : ""}</button></th>
            </tr></thead>
            <tbody>
              {table.map(({ st, c }) => (
                <tr key={st.id} className="border-b border-line">
                  <td className="sticky left-0 bg-sheet px-2 py-1">
                    <Link className="font-bold text-sage underline underline-offset-4" to={`/logs/person?s=${st.id}`}>{seatText(st.no)} {st.name}</Link>
                    {st.left && <span className="text-xs text-muted">（已轉出）</span>}
                  </td>
                  {CATEGORIES.map((x) => <td key={x.key} className="text-center"><NumButton n={c[x.key]} onClick={() => drill(st.id, week, x.key)} /></td>)}
                  <td className="text-center"><NumButton n={c.total} onClick={() => drill(st.id, week, "all")} /></td>
                </tr>
              ))}
              <tr className="bg-paper font-black">
                <td className="sticky left-0 bg-paper px-2 py-2">全班合計</td>
                {CATEGORIES.map((x) => <td key={x.key} className="text-center">{countCategories(rows)[x.key]}</td>)}
                <td className="text-center">{rows.length}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}

function HeatMap({ roster, drill, cat, setCat }: { roster: StudentInfo[]; drill: Drill; cat: LogCategory | "all"; setCat: (c: LogCategory | "all") => void }) {
  const { active, weeks, currentWeek } = useLogData();
  const rows = cat === "all" ? active : active.filter((r) => r.category === cat);
  const cells = new Map<string, number>();
  for (const r of rows) { const k = `${r.student_id}|${weekNo(weeks, r.event_date)}`; cells.set(k, (cells.get(k) ?? 0) + 1); }
  const hasOutside = rows.some((r) => !weekNo(weeks, r.event_date));
  const cols = [...weeks.map((w) => w.no), ...(hasOutside ? [0] : [])];
  const future = (no: number) => no > 0 && currentWeek > 0 && no > currentWeek;
  return (
    <Panel title="學期週次熱度表" right={
      <label className="flex items-center gap-2 text-sm">事件分類
        <select className="input w-auto py-1" value={cat} onChange={(e) => setCat(e.target.value as LogCategory | "all")}>
          <option value="all">全部分類</option>
          {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
        </select>
      </label>
    }>
      <div className="overflow-x-auto">
        <table className="text-sm whitespace-nowrap">
          <thead><tr className="bg-paper text-muted">
            <th className="sticky left-0 z-10 bg-paper px-2 py-2 text-left">學生</th>
            {cols.map((no) => <th key={no} className={`px-1 py-2 ${no === currentWeek ? "text-ink" : ""}`} title={no ? weekText(no) : "未歸屬週次"}>{no ? `W${no}` : "未歸屬"}</th>)}
            <th className="px-2 py-2">合計</th>
          </tr></thead>
          <tbody>
            {roster.map((st) => {
              let total = 0;
              return (
                <tr key={st.id} className="border-b border-line">
                  <td className="sticky left-0 z-10 bg-sheet px-2 py-1">{seatText(st.no)} {st.name}{st.left ? "（已轉出）" : ""}</td>
                  {cols.map((no) => {
                    const n = cells.get(`${st.id}|${no}`) ?? 0;
                    total += n;
                    if (future(no) && !n) return <td key={no} className="bg-paper text-center text-xs text-muted" title="尚未開始">·</td>;
                    return (
                      <td key={no} className={`text-center ${HEAT[heatLevel(n)]}`}>
                        <button type="button" className="min-w-7 px-1 py-1 tabular-nums" aria-label={`${st.name} ${no ? weekText(no) : "未歸屬週次"} ${n} 筆`} onClick={() => drill(st.id, no, cat)}>{n}</button>
                      </td>
                    );
                  })}
                  <td className="text-center font-bold">{total}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-muted">
        顏色深淺只表示{cat === "all" ? "" : `「${categoryLabel(cat)}」`}紀錄筆數（0、1、2、3、4 筆以上），不評定學生表現。「·」是尚未開始的週次。表格可左右滑動。
      </p>
    </Panel>
  );
}
