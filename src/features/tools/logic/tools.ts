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
export type PoolStudent = { id: string; student_no: number; name_zh: string; name_en?: string | null; group: number | null };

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

// ───────── 課堂計分器 ─────────
export const SCORE_STEPS = [1, 5, 10, 50, 100] as const;
/** auto：打卡自動扣分（早修打卡、中午打卡），「復原上一步」不會復原它 */
export type ScoreLog = { id: string; studentId: string; delta: number; at: number; reason?: string | null; auto?: boolean };
/** 「復原上一步」會復原的那一筆：最後一筆手動加扣分 */
export function lastManual(log: ScoreLog[]): ScoreLog | undefined {
  for (let i = log.length - 1; i >= 0; i--) if (!log[i].auto) return log[i];
  return undefined;
}
/** 加號格式：+5、-50、0 */
export const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
/** 加分原因（老師需求 2026-12-22）：上課、午睡、打工；其他可以自己打字 */
export const SCORE_REASONS = ["上課", "午睡", "打工"] as const;

/**
 * 笑臉加碼（老師選的算法，2026-12-20）：一個笑臉 5 元。按 +1 時變成 5 × 笑臉數；
 * 其他是 原本 ＋ 5 × 笑臉數（+5 一個笑臉 → +10）。扣分不加碼。
 */
export function boostedDelta(step: number, smiles: number, sign: "plus" | "minus"): number {
  if (sign === "minus") return -step;
  if (smiles <= 0) return step;
  return step === 1 ? 5 * smiles : step + 5 * smiles;
}

export function scoreTotals(log: ScoreLog[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of log) m.set(l.studentId, (m.get(l.studentId) ?? 0) + l.delta);
  return m;
}

/** 表現最好的幾位：依加總由高到低，同分並列（名次相同），取前 top 名內的人；只列正分 */
export function topStudents<T extends { id: string }>(students: T[], totals: Map<string, number>, top = 5): { student: T; total: number; rank: number }[] {
  const rows = students.map((s) => ({ student: s, total: totals.get(s.id) ?? 0 })).filter((r) => r.total > 0).sort((a, b) => b.total - a.total);
  // 名次另外記（同分同名次）；不能從 out 拿上一個名次，因為超過前幾名的不會放進 out（2026-12-21 小計當機）
  const ranks: number[] = [];
  rows.forEach((r, i) => { ranks.push(i > 0 && r.total === rows[i - 1].total ? ranks[i - 1] : i + 1); });
  return rows.map((r, i) => ({ ...r, rank: ranks[i] })).filter((r) => r.rank <= top);
}

/** 整組加總排名（座位表組別；沒有組別的不算） */
export function groupTotals(students: PoolStudent[], totals: Map<string, number>): { group: number; total: number; rank: number }[] {
  const m = new Map<number, number>();
  for (const s of students) if (s.group !== null) m.set(s.group, (m.get(s.group) ?? 0) + (totals.get(s.id) ?? 0));
  const rows = [...m.entries()].map(([group, total]) => ({ group, total })).sort((a, b) => b.total - a.total || a.group - b.group);
  const out: { group: number; total: number; rank: number }[] = [];
  rows.forEach((r, i) => out.push({ ...r, rank: i > 0 && r.total === rows[i - 1].total ? out[i - 1].rank : i + 1 }));
  return out;
}

// ───────── 學生平板（搶答、討論雲）的計算 ─────────
export type Ev = { id: number; device: string; seat: number | null; kind: string; round: number; body: string; at: number };

/** 搶答順序：這一題的按鈕依伺服器時間排序；go_at 之前按的算犯規（這題不能再搶） */
export function buzzResult(events: Ev[], round: number, goAt: number | null, keyOfSeat: (seat: number) => string | null): { order: string[]; fouls: string[] } {
  const order: string[] = [], fouls: string[] = [];
  for (const e of events) {
    if (e.kind !== "press" || e.round !== round || e.seat === null) continue;
    const k = keyOfSeat(e.seat);
    if (!k || order.includes(k) || fouls.includes(k)) continue;
    if (goAt === null || e.at < goAt) fouls.push(k); else order.push(k);
  }
  return { order, fouls };
}

/** 投票：每台平板以最後一票為準 */
export function voteCounts(events: Ev[], round: number, optionCount: number): { counts: number[]; voters: number } {
  const last = new Map<string, number>();
  for (const e of events) if (e.kind === "vote" && e.round === round) { const i = Number(e.body); if (Number.isInteger(i) && i >= 0 && i < optionCount) last.set(e.device, i); }
  const counts = Array.from({ length: optionCount }, () => 0);
  for (const i of last.values()) counts[i]++;
  return { counts, voters: last.size };
}

/** 答題：每個座號只算第一個答案，依送出先後排序；secs＝開始後幾秒 */
export function answerList(events: Ev[], round: number, startAt: number | null): { seat: number; body: string; at: number; secs: number | null; id: number }[] {
  const seen = new Set<number>();
  const out: { seat: number; body: string; at: number; secs: number | null; id: number }[] = [];
  for (const e of events) {
    if (e.kind !== "answer" || e.round !== round || e.seat === null || !e.body.trim() || seen.has(e.seat)) continue;
    seen.add(e.seat);
    out.push({ seat: e.seat, body: e.body.trim(), at: e.at, secs: startAt ? Math.max(0, (e.at - startAt) / 1000) : null, id: e.id });
  }
  return out;
}

/** 正規化：全形轉半形、去空白標點、英文小寫，用來比較答案像不像 */
export function normText(s: string): string {
  return s.normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]/gu, "");
}
function bigrams(s: string): string[] { if (s.length < 2) return [s]; const out: string[] = []; for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2)); return out; }
export function similar(a: string, b: string): boolean {
  const x = normText(a), y = normText(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  if (s.length >= 2 && l.includes(s)) return true;
  const A = bigrams(x), B = bigrams(y);
  const inter = A.filter((g) => B.includes(g)).length;
  return (2 * inter) / (A.length + B.length) >= 0.6;
}

/** 集思廣益：相似的想法聚成一朵雲，人數多的排前面（雲比較大） */
export function ideaClouds(ideas: { id: number; body: string }[]): { label: string; items: { id: number; body: string }[] }[] {
  const clouds: { label: string; items: { id: number; body: string }[] }[] = [];
  for (const it of ideas) {
    if (!it.body.trim()) continue;
    const c = clouds.find((cl) => cl.items.some((x) => similar(x.body, it.body)));
    if (c) c.items.push(it); else clouds.push({ label: it.body.trim(), items: [it] });
  }
  for (const c of clouds) {
    // 標題用出現最多次的寫法（一樣多取最短）
    const freq = new Map<string, number>();
    for (const x of c.items) freq.set(x.body.trim(), (freq.get(x.body.trim()) ?? 0) + 1);
    c.label = [...freq.entries()].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0][0];
  }
  return clouds.sort((a, b) => b.items.length - a.items.length);
}

const NO_REASON = "沒寫原因";
/** 小計依加分原因分類（12/29 老師確認的版面）：每個原因列出誰加了幾分；同一人同一原因合併；總分高的原因在前，沒寫原因放最後 */
export function groupByReason<S extends { id: string; student_no: number }>(pool: S[], log: ScoreLog[]) {
  const map = new Map<string, Map<string, number>>();
  for (const l of log) {
    const r = l.reason || NO_REASON;
    const m = map.get(r) ?? new Map<string, number>();
    m.set(l.studentId, (m.get(l.studentId) ?? 0) + l.delta);
    map.set(r, m);
  }
  const preset = SCORE_REASONS as readonly string[];
  return [...map].map(([reason, m]) => {
    const people = pool.filter((s) => (m.get(s.id) ?? 0) !== 0).sort((a, b) => a.student_no - b.student_no).map((s) => ({ s, d: m.get(s.id)! }));
    return { reason, people, total: people.reduce((t, p) => t + p.d, 0), none: reason === NO_REASON, other: reason !== NO_REASON && !preset.includes(reason) };
  }).filter((g) => g.people.length > 0).sort((a, b) => Number(a.none) - Number(b.none) || b.total - a.total);
}
