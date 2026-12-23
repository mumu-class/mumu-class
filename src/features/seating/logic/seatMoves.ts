import type { Seat } from "../../../lib/types";

export type SeatChange = { row: number; col: number; studentId: string | null };
export type SeatPlan = { clear: { row: number; col: number }[]; set: SeatChange[] };

const k = (r: number, c: number) => `${r},${c}`;

/**
 * 把一組座位變動整理成「先清空、再放上」：
 * - 清空：要變動的座位，加上被放到別處的學生原本坐的座位
 * - 放上：變動裡有學生的座位
 * 同一個座位出現多次時，以最後一次為準。
 */
export function planSeatChanges(cur: Seat[], changes: SeatChange[]): SeatPlan {
  const last = new Map<string, SeatChange>();
  for (const c of changes) last.set(k(c.row, c.col), c);
  const final = [...last.values()];
  const placed = new Set(final.map((c) => c.studentId).filter((x): x is string => !!x));
  const clear = new Map<string, { row: number; col: number }>();
  for (const c of final) {
    const now = cur.find((s) => s.row === c.row && s.col === c.col);
    if ((now?.student_id ?? null) !== c.studentId && now?.student_id) clear.set(k(c.row, c.col), { row: c.row, col: c.col });
  }
  for (const s of cur) {
    if (s.student_id && placed.has(s.student_id) && !last.has(k(s.row, s.col))) clear.set(k(s.row, s.col), { row: s.row, col: s.col });
    // 同一個學生原本就在要放的位置以外的地方，也要清空（上一行已處理）；放回原位不用動
  }
  const set = final.filter((c) => {
    if (!c.studentId) return false;
    const now = cur.find((s) => s.row === c.row && s.col === c.col);
    return now?.student_id !== c.studentId;
  });
  return { clear: [...clear.values()], set };
}

/** 依計畫算出新的座位（畫面先變用） */
export function applySeatPlan(cur: Seat[], plan: SeatPlan, layoutId: string): Seat[] {
  const map = new Map(cur.map((s) => [k(s.row, s.col), { ...s }]));
  for (const p of plan.clear) {
    const s = map.get(k(p.row, p.col));
    if (s) { s.student_id = null; s.is_leader = false; }
  }
  for (const c of plan.set) map.set(k(c.row, c.col), { layout_id: layoutId, row: c.row, col: c.col, student_id: c.studentId, is_leader: false });
  return [...map.values()];
}

/** 拖拉：把學生放到座位上；座位上原本有人就跟他交換（學生從「尚未安排」拖來的，原本的人回到尚未安排） */
export function dropChanges(cur: Seat[], studentId: string, to: { row: number; col: number }): SeatChange[] {
  const from = cur.find((s) => s.student_id === studentId);
  const target = cur.find((s) => s.row === to.row && s.col === to.col);
  if (from && from.row === to.row && from.col === to.col) return [];
  const out: SeatChange[] = [{ row: to.row, col: to.col, studentId }];
  if (from) out.push({ row: from.row, col: from.col, studentId: target?.student_id ?? null });
  return out;
}

/**
 * 整排輸入：「17 11 21 24 18 30」由左到右放進這一排；「-」或「0」是空位，數字少於座位數時後面留空。
 * 回傳變動或錯誤訊息。輸入的學生原本坐在別處會被搬過來。
 */
export function rowChanges(
  text: string, row: number, cols: number, students: { id: string; student_no: number }[],
): { changes: SeatChange[] } | { error: string } {
  const parts = text.split(/[\s,，、]+/).map((x) => x.trim()).filter(Boolean);
  if (parts.length > cols) return { error: `這一排只有 ${cols} 個座位，輸入了 ${parts.length} 個` };
  const byNo = new Map(students.map((s) => [s.student_no, s.id]));
  const seen = new Set<number>();
  const changes: SeatChange[] = [];
  for (let c = 0; c < cols; c++) {
    const p = parts[c];
    if (!p || p === "-" || p === "0") { changes.push({ row, col: c, studentId: null }); continue; }
    const n = Number(p);
    if (!Number.isInteger(n)) return { error: `「${p}」不是座號` };
    if (!byNo.has(n)) return { error: `沒有 ${n} 號（或已轉出）` };
    if (seen.has(n)) return { error: `${n} 號重複了` };
    seen.add(n);
    changes.push({ row, col: c, studentId: byNo.get(n)! });
  }
  return { changes };
}
