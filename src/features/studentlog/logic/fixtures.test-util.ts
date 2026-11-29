import type { StudentLog } from "../../../lib/types";

let n = 0;
export function log(p: Partial<StudentLog> & Pick<StudentLog, "student_id" | "event_date" | "category">): StudentLog {
  n++;
  return {
    id: `r${n}`, batch_id: "b1", seat_snapshot: Number(p.student_id.replace(/\D/g, "")) || 0, name_snapshot: `學生${p.student_id}`,
    content: "內容", parent_notified: false, notified_at: null, version: 1,
    created_at: `2026-11-25T01:00:${String(n % 60).padStart(2, "0")}Z`, updated_at: "2026-11-25T01:00:00Z", deleted_at: null,
    ...p,
  };
}
