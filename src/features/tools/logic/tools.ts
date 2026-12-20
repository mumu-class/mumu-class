/** 課堂工具箱的純邏輯（不碰資料庫，方便測試） */

export const pad2 = (n: number) => String(n).padStart(2, "0");

/** 倒數：m:ss（超過一小時 h:mm:ss） */
export function formatClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${pad2(m)}:${pad2(sec)}` : `${pad2(m)}:${pad2(sec)}`;
}

/** 碼表：mm:ss.cs（超過一小時 h:mm:ss.cs） */
export function formatStopwatch(ms: number): string {
  const cs = Math.floor(Math.max(0, ms) / 10);
  const h = Math.floor(cs / 360000), m = Math.floor((cs % 360000) / 6000), s = Math.floor((cs % 6000) / 100), c = cs % 100;
  return `${h ? `${h}:` : ""}${pad2(m)}:${pad2(s)}.${pad2(c)}`;
}

export function pickRandom<T>(list: T[], rand: () => number = Math.random): T | null {
  return list.length ? list[Math.min(list.length - 1, Math.floor(rand() * list.length))] : null;
}

// ───────── 炸彈超人 ─────────
export const BOMB_PATTERNS = ["直排", "橫排", "九宮格", "小十字", "大十字"] as const;
export type BombPattern = typeof BOMB_PATTERNS[number];
export type Pos = { row: number; col: number };

/** 以 center 為中心，依圖形列出要起立的座位（超出座位表的格子略過） */
export function bombCells(center: Pos, pattern: BombPattern, rows: number, cols: number): Pos[] {
  const out: Pos[] = [];
  const add = (r: number, c: number) => { if (r >= 0 && r < rows && c >= 0 && c < cols && !out.some((p) => p.row === r && p.col === c)) out.push({ row: r, col: c }); };
  if (pattern === "直排" || pattern === "大十字") for (let r = 0; r < rows; r++) add(r, center.col);
  if (pattern === "橫排" || pattern === "大十字") for (let c = 0; c < cols; c++) add(center.row, c);
  if (pattern === "九宮格") for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) add(center.row + dr, center.col + dc);
  if (pattern === "小十字") [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([dr, dc]) => add(center.row + dr, center.col + dc));
  return out;
}

// ───────── 課文朗誦卡 ─────────
export type ReadCard = { id: string; group: string; text: string; tone: "sage" | "gold" | "rose" | "blue" };
const CN = ["一", "二", "三", "四", "五", "六"];
export const READ_CARDS: ReadCard[] = [
  ...CN.map((n, i) => ({ id: `g${i + 1}`, group: "組別", text: `第${n}組`, tone: "sage" as const })),
  ...CN.slice(0, 5).map((n, i) => ({ id: `r${i + 1}`, group: "橫排", text: `第${n}橫排`, tone: "blue" as const })),
  { id: "boy", group: "性別", text: "男生", tone: "blue" },
  { id: "girl", group: "性別", text: "女生", tone: "rose" },
  { id: "long-sleeve", group: "衣服", text: "穿長袖", tone: "gold" },
  { id: "short-sleeve", group: "衣服", text: "穿短袖", tone: "gold" },
  { id: "jacket", group: "外套", text: "有穿外套", tone: "rose" },
  { id: "no-jacket", group: "外套", text: "沒穿外套", tone: "rose" },
  { id: "long-hair", group: "頭髮", text: "長頭髮", tone: "sage" },
  { id: "short-hair", group: "頭髮", text: "短頭髮", tone: "sage" },
  { id: "all", group: "全班", text: "MuMu老師的學生", tone: "gold" },
];

/** 把選到的卡片串成一句話：而且＝同時符合、或＝符合任一張 */
export function cardsSentence(cards: ReadCard[], mode: "and" | "or"): string {
  if (!cards.length) return "";
  if (cards.length === 1) return `${cards[0].text}的人`;
  return mode === "and" ? `${cards.map((c) => c.text).join("、而且")}的人` : `${cards.map((c) => c.text).join("，或")}的人`;
}

// ───────── 抽籤 ─────────
export type PoolStudent = { id: string; student_no: number; name_zh: string; group: number | null };

/** 可以抽的人：排除已抽過、請假（轉出的學生本來就不在名單） */
export function drawPool(students: PoolStudent[], drawn: Set<string>, leave: Set<string>, group: number | null = null): PoolStudent[] {
  return students.filter((s) => !drawn.has(s.id) && !leave.has(s.id) && (group === null || s.group === group));
}

/** 可以抽的組：還有人可以抽的組別 */
export function drawGroups(students: PoolStudent[], drawn: Set<string>, leave: Set<string>): number[] {
  return [...new Set(drawPool(students, drawn, leave).map((s) => s.group).filter((g): g is number => g !== null))].sort((a, b) => a - b);
}

export const GROUP_LABEL = (g: number) => `第${["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"][g - 1] ?? g}組`;

// ───────── 音量 ─────────
/** 麥克風的 RMS（0～1）換成 0～100 的音量；用對數讓教室常見音量分布在中間 */
export function rmsToLevel(rms: number): number {
  if (rms <= 0.0005) return 0;
  const db = 20 * Math.log10(rms); // 約 -66 dB（很安靜）～ 0 dB（爆音）
  return Math.max(0, Math.min(100, Math.round(((db + 66) / 66) * 100)));
}

export type Light = "green" | "yellow" | "red";
export function levelLight(level: number, yellowAt: number, redAt: number): Light {
  return level >= redAt ? "red" : level >= yellowAt ? "yellow" : "green";
}
