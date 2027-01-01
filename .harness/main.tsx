import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "../src/index.css";
import { supabase } from "../src/lib/supabase";
import { ClassProvider } from "../src/lib/classData";
import { ToastProvider } from "../src/shared/Toast";
import { ClassroomProvider } from "../src/features/checkin/classroom";
import { BoardPage } from "../src/features/board/BoardPage";
import { initialState } from "../src/features/board/logic/board";
import { taipeiToday } from "../src/features/planner/logic/semesters";
import { CoinsNew } from "../src/features/coins/CoinsNew";
import { QuickScore } from "../src/features/tools/QuickScore";
const W = window as any;
const q = new URLSearchParams(location.search);
const today = taipeiToday();
const nos = Array.from({ length: 30 }, (_, i) => i + 1);
const students = nos.map((n) => ({ id: `s${n}`, class_id: "c1", student_no: n, name_zh: ["王小明","林小華","陳大文","張美美","李安安"][n % 5] + n, name_en: "S" + n, left_at: null }));
const items = [["國語","國習"],["國語","字詞考"]].map(([subject, name], i) => ({ id: `i${i}`, subject, name, sort_order: i, archived_at: null }));
const init = () => {
  const st: any = initialState(30); st.activeId = q.get("scene") ?? "break";
  const mk = (task: string, f: (n: number) => string) => students.map((s) => ({ student_id: s.id, student_no: s.student_no, name_zh: s.name_zh, state: f(s.student_no), done_at: null, removed_at: null, task_id: task }));
  const mi = (id: string, kind: string, name: string, k: number) => ({ id, day_id: "d1", kind, name, detail: "", homework_item_id: null, deadline: "09:55:00", sort_order: k, moved_at: null, moved_task_id: null, class_id: "c1" });
  const hw = (id: string, item: string, note: string, f: (n: number) => boolean) => ({ id, class_id: "c1", item_id: item, note, assigned_date: today, sort_order: 1, status: "open", archived_at: null, created_at: "2026-12-30T00:00:00Z", homework_checks: students.map((s) => ({ student_id: s.id, status: f(s.student_no) ? "missing" : "done" })) });
  return {
    board: { state: st, version: 1 },
    checkin_tasks: [
      { id: "T1", class_id: "c1", slot: 1, name: "數習 p.42", task_date: today, due_date: null, note: "", status: "open", batch_id: null, archived_at: null, auto_transfer: true, checkin_task_marks: mk("T1", (n) => n % 7 === 0 ? "pending" : "done") },
      { id: "T2", class_id: "c1", slot: 2, name: "帶直笛", task_date: today, due_date: null, note: "", status: "open", batch_id: null, archived_at: null, auto_transfer: true, checkin_task_marks: mk("T2", (n) => n % 9 === 0 ? "pending" : "done") },
    ],
    homework_assignments: [hw("A1", "i1", "L3", (n) => n === 2 || n === 19), hw("A2", "i1", "L4", (n) => [4, 9, 10, 15].includes(n)), hw("A3", "i0", "L5 訂正", (n) => n % 6 === 0)],
    morning: { id: "d1", class_id: "c1", date: today, status: "open", transferred_at: null, transfer_summary: null,
      morning_items: [mi("m1", "bag", "整理今天書包", 1), mi("m3", "extra", "國乙 L3 訂正", 4)],
      morning_marks: students.flatMap((s) => ["m1", "m3"].filter((m) => (s.student_no + Number(m[1])) % 5 !== 0).map((m) => ({ item_id: m, student_id: s.id, result: "ontime", done_at: "" }))),
      morning_leaves: [], morning_exempts: [] },
    coins: [] as any[], rpcs: [] as any[],
  };
};
const saved = localStorage.getItem("hdb");
W.db = saved ? JSON.parse(saved) : init();
const persist = () => localStorage.setItem("hdb", JSON.stringify(W.db));
function chain(table: string) {
  let single = false; let from = 0; let ins: any = null;
  const rows = () => table === "checkin_tasks" ? W.db.checkin_tasks.filter((t: any) => t.status === "open") : table === "homework_assignments" ? W.db.homework_assignments : table === "morning_days" ? [W.db.morning] : table === "coin_transactions" ? W.db.coins : [];
  const c: any = new Proxy({}, { get(_t, p) {
    if (p === "then") return (r: any) => {
      if (ins) { W.db.coins.push(...ins); persist(); return r({ data: null, error: null }); }
      if (table === "board_states") return r({ data: W.db.board, error: null });
      const d = from > 0 ? [] : JSON.parse(JSON.stringify(rows()));
      return r({ data: single ? d[0] ?? null : d, error: null });
    };
    if (p === "insert") return (v: any) => { ins = Array.isArray(v) ? v : [v]; return c; };
    if (p === "maybeSingle" || p === "single") return () => { single = true; return c; };
    if (p === "range") return (a: number) => { from = a; return c; };
    return () => c; } });
  return c;
}
(supabase as any).from = chain;
(supabase as any).rpc = async (n: string, a: any) => {
  W.db.rpcs.push([n, a]);
  if ("p_state" in (a ?? {})) { const v = (W.db.board?.version ?? 0) + 1; W.db.board = { state: a.p_state, version: v }; persist(); return { data: v, error: null }; }
  return { data: 0, error: null };
};
const page = q.get("p") ?? "/board";
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={new QueryClient()}><ToastProvider><MemoryRouter initialEntries={[page]}>
    <ClassProvider value={{ cls: { id: "c1", name: "311" } as any, students: students as any, allStudents: students as any, items: items as any }}>
      <ClassroomProvider>
        <Routes>
          <Route path="/board" element={<BoardPage />} />
          <Route path="/board/screen" element={<BoardPage readonly />} />
          <Route path="/coins/new" element={<CoinsNew />} />
          <Route path="/tools" element={<div className="p-8 text-2xl font-black">工具箱（測試小豬）</div>} />
        </Routes>
        <QuickScore />
      </ClassroomProvider>
    </ClassProvider></MemoryRouter></ToastProvider></QueryClientProvider>);
