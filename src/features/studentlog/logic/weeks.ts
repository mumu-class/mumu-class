// 教學週次（PRD F04-05）：和課程規劃表一樣以週一為一週的開始，學期開始那一週是第 1 週。
// 學期範圍外的日期沒有週次（0），列為「未歸屬週次」：學期累計納入、個別週不納入。
// 日期一律是本地日曆日字串 YYYY-MM-DD，用 UTC 運算避免時區與夏令時間的位移。

export type Week = { no: number; start: string; end: string };

const DAY = 86_400_000;
const toMs = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const fromMs = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const addDays = (d: string, n: number) => fromMs(toMs(d) + n * DAY);
/** 那一週的週一 */
export const mondayOf = (d: string) => addDays(d, -((new Date(toMs(d)).getUTCDay() + 6) % 7));

/** 學期的所有週次；第一週與最後一週的起訖日以學期起訖日為界 */
export function semesterWeeks(start: string, end: string): Week[] {
  if (!(start <= end)) return [];
  const weeks: Week[] = [];
  for (let m = mondayOf(start), no = 1; m <= end; m = addDays(m, 7), no++) {
    const s = m < start ? start : m;
    const e = addDays(m, 6) > end ? end : addDays(m, 6);
    weeks.push({ no, start: s, end: e });
  }
  return weeks;
}

/** 日期的週次；不在學期內是 0 */
export function weekNo(weeks: Week[], date: string): number {
  if (!weeks.length || date < weeks[0].start || date > weeks[weeks.length - 1].end) return 0;
  return Math.floor((toMs(date) - toMs(mondayOf(weeks[0].start))) / (7 * DAY)) + 1;
}

export const weekText = (no: number) => (no ? `第 ${no} 週` : "未歸屬週次");

/** 11/25 */
export const md = (d: string) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;

/** 月份的第一天與最後一天 */
export function monthRange(d: string): { from: string; to: string } {
  const from = `${d.slice(0, 7)}-01`;
  const next = Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 1);
  return { from, to: fromMs(next - DAY) };
}
