export type RosterLine = { student_no: number; name_zh: string; name_en: string | null };

/** 常見的複姓（含台灣的雙姓），遮名字時保留整個姓 */
const COMPOUND = ["歐陽", "司馬", "諸葛", "上官", "東方", "皇甫", "尉遲", "公孫", "慕容", "長孫", "夏侯", "令狐", "宇文", "軒轅", "端木", "司徒", "西門", "張簡", "范姜", "張廖", "周黃", "江謝", "劉張", "陳黃"];
const MASK = "o";

/**
 * 中文名的中間字改成小寫 o（老師的格式：不顯示全名，例如 王小明 → 王o明）。
 * 兩個字：王明 → 王o；四個字以上保留姓與最後一個字（複姓整個保留：歐陽小明 → 歐陽o明）。
 * 沒有中文字的名字（例如英文名）不改；已經遮過的名字再遮一次結果不變。
 */
export function maskName(raw: string): string {
  const name = raw.trim();
  if (!/\p{Script=Han}/u.test(name)) return name;
  const ch = [...name];
  if (ch.length <= 1) return name;
  if (ch.length === 2) return ch[0] + MASK;
  const keep = ch.length >= 4 && COMPOUND.some((c) => name.startsWith(c)) ? 2 : 1;
  return ch.slice(0, keep).join("") + ch.slice(keep, -1).map((c) => (/[・‧·．.\s]/.test(c) ? c : MASK)).join("") + ch[ch.length - 1];
}

/**
 * 把貼上的名單轉成資料。每行一位：座號 中文名 英文名（英文名可省略、可含空白）。
 * 分隔可用空白、Tab、逗號、｜。回傳成功解析的行與無法解析的行號（從 1 起算）。
 * 中文名會自動改成老師的格式（中間字換成 o，見 maskName）。
 */
export function parseRoster(text: string): { rows: RosterLine[]; errors: number[] } {
  const rows: RosterLine[] = [];
  const errors: number[] = [];
  String(text).split(/\r?\n/).forEach((line, i) => {
    const t = line.trim();
    if (!t) return;
    const m = t.match(/^(\d+)[\s,，|｜\t.、號]+(\S+?)(?:[\s,，|｜\t]+(.+))?$/);
    if (!m) { errors.push(i + 1); return; }
    rows.push({ student_no: Number(m[1]), name_zh: maskName(m[2]), name_en: m[3]?.trim() || null });
  });
  return { rows, errors };
}
