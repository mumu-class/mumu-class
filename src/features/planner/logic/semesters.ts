import type { Semester } from "../../../lib/types";

/** 臺灣時間的今天（YYYY-MM-DD） */
export function taipeiToday(now = Date.now()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/**
 * 「目前的學期」：今天落在哪個學期就用哪個；寒暑假（不在任何學期內）用最近一個已經開始的學期；
 * 第一個學期還沒開始時用最早的學期。觀察紀錄等功能都用這個，學期開始當天會自動換過去。
 */
export function pickSemester<T extends Pick<Semester, "start_date" | "end_date">>(list: T[], today: string): T | undefined {
  const sorted = [...list].sort((a, b) => a.start_date.localeCompare(b.start_date));
  return sorted.find((s) => s.start_date <= today && today <= s.end_date)
    ?? [...sorted].reverse().find((s) => s.start_date <= today)
    ?? sorted[0];
}

/** 下一個學期的預設名稱與日期：「115 上」→「115 下」（2 月 11 日～6 月 30 日）；「115 下」→「116 上」（8 月 31 日～隔年 1 月 20 日） */
export function nextSemesterDefaults(last: Pick<Semester, "name" | "start_date" | "end_date"> | undefined) {
  const m = last?.name.match(/(\d{2,3})\s*([上下])/);
  const year = m ? Number(m[1]) : Number(taipeiToday().slice(0, 4)) - 1911;
  const term = m?.[2] ?? "下";
  if (term === "上") {
    const ad = year + 1912;
    return { name: `${year} 下`, start_date: `${ad}-02-11`, end_date: `${ad}-06-30` };
  }
  const ad = year + 1912;
  return { name: `${year + 1} 上`, start_date: `${ad}-08-31`, end_date: `${ad + 1}-01-20` };
}

/** 新學期的檢查：名稱必填、結束不早於開始、不能和其他學期的日期重疊（重疊時「目前的學期」會判斷錯） */
export function semesterError(s: Pick<Semester, "name" | "start_date" | "end_date">, others: Pick<Semester, "name" | "start_date" | "end_date">[]): string | null {
  if (!s.name.trim()) return "請填學期名稱";
  if (!s.start_date || !s.end_date) return "請填開始與結束日期";
  if (s.end_date < s.start_date) return "結束日期要晚於開始日期";
  const hit = others.find((o) => s.start_date <= o.end_date && o.start_date <= s.end_date);
  if (hit) return `日期和「${hit.name}」（${hit.start_date}～${hit.end_date}）重疊`;
  return null;
}
