import { useState } from "react";
import { useOffDays, useSemester, useSemesterMutations } from "../planner/api";
import { useCheckinSettings } from "./api";
import { defaultMorningItems } from "./logic/morning";
import { useMorningDay, useMorningDefaults, useMorningMutations } from "./morningApi";

/** 星期六、日（依日期字串，不受裝置時區影響） */
export function isWeekend(date: string): boolean {
  const [y, m, d] = date.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow === 0 || dow === 6;
}

/**
 * 今天要不要打卡（早上、中午共用同一個判斷）：
 * - 規劃表說是上學日 → 要
 * - 規劃表說放假，或週末 → 假日，免打卡
 * - 規劃表沒有今天（例如還沒設定學期）的平日 → 照常（寧可不擋，免得上課日打不開）
 */
export function schoolDayStatus(isSchoolDay: boolean | null, date: string): "school" | "holiday" {
  if (isSchoolDay === true) return "school";
  if (isSchoolDay === false) return "holiday";
  return isWeekend(date) ? "holiday" : "school";
}

export type DayInfo = {
  /** off＝老師臨時設的停課日（災防假）；holiday＝國定假日、週末 */
  status: "school" | "holiday" | "off";
  offId: string | null;
  offReason: string;
  semesterId: string | null;
};

/**
 * 今天的狀態：臨時停課（課程規劃的「自訂不上課日」）最優先；其次今天已經有早上打卡台（補課或上學日）就照常；
 * 再依規劃表。回傳 null 代表還在讀；讀不到就照常，免得上課日打不開。
 */
export function useDayInfo(classId: string, date: string): DayInfo | null {
  const sem = useSemester(classId);
  const off = useOffDays(sem.data?.id);
  const defaults = useMorningDefaults(classId, date);
  const morning = useMorningDay(classId, date, true);
  const semesterId = sem.data?.id ?? null;
  const base = { offId: null, offReason: "", semesterId };
  if (sem.error || off.error || defaults.error || morning.error) return { status: "school", ...base };
  if (!date || sem.isPending || (semesterId && off.isPending)) return null;
  const o = off.data?.find((x) => x.date === date);
  if (o) return { status: "off", offId: o.id, offReason: o.reason, semesterId };
  if (morning.data) return { status: "school", ...base };
  if (!defaults.data || morning.isPending) return null;
  return { status: schoolDayStatus(defaults.data.isSchoolDay, date), ...base };
}

/** 假日或臨時停課的卡片：早上、中午都顯示一樣的字 */
export function HolidayCard({ classId, date, teacher, info }: { classId: string; date: string; teacher: boolean; info: DayInfo }) {
  const m = useMorningMutations(classId, date);
  const fixed = useCheckinSettings(classId).data?.morning_fixed;
  const semM = useSemesterMutations(classId, info.semesterId ?? undefined);
  const isOff = info.status === "off";
  return (
    <div className="card p-8 text-center">
      <p className="text-3xl font-black">{isOff ? `今天停課${info.offReason ? `（${info.offReason}）` : ""}，免打卡` : "假日，免打卡"}</p>
      <p className="mt-2 text-muted">今天（{date}）早上和中午都不用打卡。</p>
      {teacher && (isOff ? (
        <button type="button" className="btn mt-6" disabled={semM.removeOff.isPending}
          onClick={() => info.offId && semM.removeOff.mutate(info.offId)}>
          {semM.removeOff.isPending ? "取消中…" : "取消停課，照常打卡"}
        </button>
      ) : (
        <button type="button" className="btn mt-6" disabled={m.create.isPending}
          onClick={() => m.create.mutate(defaultMorningItems(fixed))}>
          {m.create.isPending ? "打開中…" : "今天要上課（補課），照常打卡"}
        </button>
      ))}
    </div>
  );
}

/** 上課日的老師按鈕：臨時停課（災防假），早上和中午一起變成免打卡；記在課程規劃的「自訂不上課日」 */
export function OffDayButton({ classId, date, info }: { classId: string; date: string; info: DayInfo | null }) {
  const semM = useSemesterMutations(classId, info?.semesterId ?? undefined);
  const [ask, setAsk] = useState(false);
  if (!info || info.status !== "school" || !info.semesterId) return null;
  return (
    <div className="mt-6 text-center">
      {ask ? (
        <div className="card inline-flex flex-wrap items-center justify-center gap-2 p-3">
          <span className="font-bold">今天（{date}）臨時停課？早上和中午都會變成免打卡。</span>
          <button type="button" className="btn-primary" disabled={semM.addOff.isPending}
            onClick={() => semM.addOff.mutate({ date, reason: "災防假" }, { onSettled: () => setAsk(false) })}>確定停課</button>
          <button type="button" className="btn" onClick={() => setAsk(false)}>不要</button>
        </div>
      ) : (
        <button type="button" className="text-sm font-bold text-muted underline" onClick={() => setAsk(true)}>今天臨時停課（災防假）</button>
      )}
    </div>
  );
}
