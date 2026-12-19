import type { LogCategory, StudentLog } from "../../../lib/types";
import { categoryLabel } from "./categories";
import { addDays, md, mondayOf, monthRange } from "./weeks";

/**
 * 家長評語素材（老師選 C 做法：系統整理紀錄、老師貼到 Claude 寫評語）。
 * 口氣說明整理自老師平常和家長的 LINE 聯絡方式，只描述語氣，不含任何學生資料。
 */
export const COMMENT_TONE = [
  "先肯定孩子最近具體的進步或優點。",
  "用平實的話描述在學校看到的情況與情境，不貼標籤、不用艱深字眼。",
  "說明老師在學校已經怎麼引導或處理。",
  "給家長一個在家可以做的小建議，例如多傾聽、先不急著評論、多鼓勵孩子嘗試。",
  "結尾用親師合作的語氣，例如「我們一起持續觀察」「家裡有任何觀察也歡迎隨時跟我說」。",
  "稱呼學生用「孩子」或名字，稱家長「爸爸」「媽媽」；語氣溫暖、口語、真誠，像平常傳 LINE 給家長。",
  "情緒、身體或同儕衝突等較敏感的事，用溫和、不讓家長緊張的方式說明，並說明老師會持續關心。",
];

/** 下學期開學後才出現（老師需求：功能先做好，115 下開學日之後開始使用）。目前學期的開始日在這天以後就顯示 */
export const COMMENT_FEATURE_FROM = "2027-02-01";
export const commentFeatureOn = (semesterStart: string) => semesterStart >= COMMENT_FEATURE_FROM;

export type CommentPeriod = "this-week" | "last-week" | "this-month" | "last-month";
export const PERIOD_LABEL: Record<CommentPeriod, string> = { "this-week": "本週", "last-week": "上週", "this-month": "本月", "last-month": "上個月" };

export function periodRange(p: CommentPeriod, today: string): { from: string; to: string } {
  if (p === "this-week") { const from = mondayOf(today); return { from, to: addDays(from, 6) }; }
  if (p === "last-week") { const from = addDays(mondayOf(today), -7); return { from, to: addDays(from, 6) }; }
  if (p === "this-month") return monthRange(today);
  return monthRange(addDays(`${today.slice(0, 7)}-01`, -1));
}

export type CommentLength = "short" | "medium";
const LENGTH_TEXT: Record<CommentLength, string> = { short: "約 80～120 字", medium: "約 150～200 字" };

/** 組成要貼給 Claude 的文字：口氣說明＋這段期間的紀錄。沒有紀錄時回傳 null */
export function buildCommentPrompt(v: {
  name: string; period: CommentPeriod; range: { from: string; to: string }; logs: Pick<StudentLog, "event_date" | "category" | "content">[];
  length: CommentLength; parent: string;
}): string | null {
  const rows = v.logs.filter((r) => r.event_date >= v.range.from && r.event_date <= v.range.to)
    .sort((a, b) => a.event_date.localeCompare(b.event_date));
  if (!rows.length) return null;
  const kind = v.period.endsWith("week") ? "週" : "月";
  return [
    `請用我平常跟家長說話的口氣，幫我寫一段給${v.parent || "家長"}的${kind}近況評語（${LENGTH_TEXT[v.length]}，寫成一段話，不要條列）。`,
    "",
    "口氣說明：",
    ...COMMENT_TONE.map((t, i) => `${i + 1}. ${t}`),
    "只根據下面的觀察紀錄撰寫，不要加入紀錄裡沒有的事。",
    "",
    `學生：${v.name}`,
    `期間：${md(v.range.from)}～${md(v.range.to)}（${PERIOD_LABEL[v.period]}）`,
    "觀察紀錄：",
    ...rows.map((r) => `- ${md(r.event_date)}［${categoryLabel(r.category as LogCategory)}］${r.content.replace(/\s+/g, " ").trim()}`),
  ].join("\n");
}
