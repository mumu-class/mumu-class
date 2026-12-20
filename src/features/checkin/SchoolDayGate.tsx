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
 * - 讀不到規劃表 → 照常
 */
export function schoolDayStatus(isSchoolDay: boolean | null, date: string): "school" | "holiday" {
  if (isSchoolDay === true) return "school";
  if (isSchoolDay === false) return "holiday";
  return isWeekend(date) ? "holiday" : "school";
}

/**
 * 假日畫面的判斷：今天已經有早上打卡台（老師按了「今天要上課」或規劃表是上學日），
 * 早上和中午都照常；否則依規劃表。回傳 null 代表還在讀。
 */
export function useHolidayToday(classId: string, date: string): boolean | null {
  const defaults = useMorningDefaults(classId, date);
  const morning = useMorningDay(classId, date, true);
  if (morning.data) return false;
  if (defaults.error || morning.error) return false;
  if (!defaults.data || morning.isPending || !date) return null;
  return schoolDayStatus(defaults.data.isSchoolDay, date) === "holiday";
}

/** 假日卡片：早上、中午都顯示一樣的字；老師可以按「今天要上課」把早上、中午一起打開（補課日用） */
export function HolidayCard({ classId, date, teacher }: { classId: string; date: string; teacher: boolean }) {
  const m = useMorningMutations(classId, date);
  return (
    <div className="card p-8 text-center">
      <p className="text-3xl font-black">假日，免打卡</p>
      <p className="mt-2 text-muted">今天（{date}）早上和中午都不用打卡。</p>
      {teacher && (
        <button type="button" className="btn mt-6" disabled={m.create.isPending}
          onClick={() => m.create.mutate(defaultMorningItems())}>
          {m.create.isPending ? "打開中…" : "今天要上課（補課），照常打卡"}
        </button>
      )}
    </div>
  );
}
