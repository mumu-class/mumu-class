import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useClassData } from "../../lib/classData";
import type { LogBatch, LogShortcut, Semester, StudentLog } from "../../lib/types";
import { taipeiToday } from "../checkin/logic/time";
import { seatText } from "./logic/exportRows";
import { activeLogs } from "./logic/stats";
import { semesterWeeks, weekNo, type Week } from "./logic/weeks";

export type StudentInfo = { id: string; no: number; name: string; left: boolean };

type LogData = {
  sem: Semester; weeks: Week[]; today: string; currentWeek: number;
  /** 這個學期全部紀錄（含回收桶） */
  logs: StudentLog[];
  /** 有效紀錄（不含回收桶），所有統計與明細都用它 */
  active: StudentLog[];
  shortcuts: LogShortcut[]; latestBatch: LogBatch | null;
  /** 依 student_id 取目前名單上的座號姓名；名單上找不到才用紀錄的快照 */
  info: (r: StudentLog) => StudentInfo;
  label: (r: StudentLog) => string;
  /** 下拉選單用：在籍學生，加上本學期有紀錄的已轉出學生 */
  pickable: StudentInfo[];
};

const Ctx = createContext<LogData | null>(null);

export function LogDataProvider({ sem, logs, shortcuts, latestBatch, children }: {
  sem: Semester; logs: StudentLog[]; shortcuts: LogShortcut[]; latestBatch: LogBatch | null; children: ReactNode;
}) {
  const { allStudents } = useClassData();
  const today = taipeiToday();
  const value = useMemo<LogData>(() => {
    const weeks = semesterWeeks(sem.start_date, sem.end_date);
    const byId = new Map(allStudents.map((s) => [s.id, s]));
    const info = (r: StudentLog): StudentInfo => {
      const s = byId.get(r.student_id);
      return s ? { id: s.id, no: s.student_no, name: s.name_zh, left: !!s.left_at } : { id: r.student_id, no: r.seat_snapshot, name: r.name_snapshot, left: true };
    };
    const withLogs = new Set(logs.map((r) => r.student_id));
    const pickable = allStudents
      .filter((s) => !s.left_at || withLogs.has(s.id))
      .map((s) => ({ id: s.id, no: s.student_no, name: s.name_zh, left: !!s.left_at }))
      .sort((a, b) => Number(a.left) - Number(b.left) || a.no - b.no);
    return {
      sem, weeks, today, currentWeek: weekNo(weeks, today), logs, active: activeLogs(logs), shortcuts, latestBatch,
      info, label: (r) => { const i = info(r); return `${seatText(i.no)} ${i.name}${i.left ? "（已轉出）" : ""}`; }, pickable,
    };
  }, [sem, logs, shortcuts, latestBatch, allStudents, today]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLogData(): LogData {
  const v = useContext(Ctx);
  if (!v) throw new Error("useLogData must be inside LogDataProvider");
  return v;
}

export const studentText = (s: { no: number; name: string; left?: boolean }) => `${seatText(s.no)} ${s.name}${s.left ? "（已轉出）" : ""}`;
