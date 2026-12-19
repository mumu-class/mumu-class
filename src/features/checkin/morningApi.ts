import { useEffect, useMemo, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useClassData } from "../../lib/classData";
import { useColumns, useEntries, useHolidays, useOffDays, useSemester } from "../planner/api";
import { taipeiToday } from "../planner/logic/semesters";
import { callRpc, isRejected } from "./api";
import { must, supabase } from "../../lib/supabase";
import { defaultMorningItems, morningSources, plannerValues, type MorningDay, type NewMorningItem } from "./logic/morning";

const DAY_COLS = "id,class_id,date,status,transferred_at,transfer_summary,"
  + "morning_items(id,day_id,kind,name,detail,homework_item_id,deadline,sort_order),"
  + "morning_marks(item_id,student_id,result,done_at),morning_leaves(student_id)";

export const morningKeys = {
  all: ["checkin", "morning"],
  day: (classId: string, date: string) => ["checkin", "morning", "day", classId, date],
};

/** 某一天的早上打卡台（項目、打卡、請假）；那天還沒建立是 null。打卡台每 30 秒重讀 */
export function useMorningDay(classId: string, date: string, live = false) {
  return useQuery({
    queryKey: morningKeys.day(classId, date),
    enabled: !!classId && !!date,
    refetchInterval: live ? 30_000 : false,
    queryFn: async (): Promise<MorningDay | null> => {
      const { data, error } = await supabase.from("morning_days").select(DAY_COLS)
        .eq("class_id", classId).eq("date", date).returns<MorningDay>().maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

/** 規劃表推算的預設項目（今天的作業總覽→書包，前一個上學日的作業→繳交）。只讀 */
export function useMorningDefaults(classId: string, date: string) {
  const sem = useSemester(classId);
  const cols = useColumns();
  const hol = useHolidays();
  const off = useOffDays(sem.data?.id);
  const ent = useEntries(sem.data?.id);
  const ready = !!(sem.data && cols.data && hol.data && off.data && ent.data);
  const error = sem.error || cols.error || hol.error || off.error || ent.error;
  const out = useMemo(() => {
    if (!ready) return null;
    const colKey = new Map(cols.data!.map((c) => [c.id, c.key]));
    const src = morningSources({
      start: sem.data!.start_date, end: sem.data!.end_date, holidays: hol.data!,
      offDays: new Set(off.data!.map((o) => o.date)), values: plannerValues(ent.data!, colKey), today: date,
    });
    return { ...src, items: defaultMorningItems(src.today, src.prev) };
  }, [ready, cols.data, sem.data, hol.data, off.data, ent.data, date]);
  return { data: out, error, ready };
}

/** 17:00 後（或之前的天）還沒轉的：把當天加項的缺交轉到作業小管家並封存。排程沒跑時由畫面補做，一次 */
export function useMorningTransferCatchup(classId: string) {
  const qc = useQueryClient();
  const done = useRef(false);
  useEffect(() => {
    if (done.current || !classId) return;
    done.current = true;
    supabase.rpc("morning_transfer_mine").then(({ data }) => {
      if (typeof data === "number" && data > 0) {
        qc.invalidateQueries({ queryKey: morningKeys.all });
        qc.invalidateQueries({ queryKey: ["assignments", classId] });
      }
    });
  }, [classId, qc]);
}

export function useMorningMutations(classId: string, date: string) {
  const qc = useQueryClient();
  const key = morningKeys.day(classId, date);
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const patch = (f: (d: MorningDay) => MorningDay) => qc.setQueryData<MorningDay | null>(key, (d) => (d ? f(d) : d));

  const create = useMutation({
    mutationFn: (items: NewMorningItem[]) => must(supabase.rpc("morning_day_create", { p_class_id: classId, p_date: date, p_items: items })),
    onSettled: refresh,
  });
  const add = useMutation({
    mutationFn: (v: { dayId: string; kind: "submit" | "extra"; name: string; detail?: string; homeworkItemId?: string | null }) =>
      callRpc<string>("morning_item_add", { p_day_id: v.dayId, p_kind: v.kind, p_name: v.name, p_detail: v.detail ?? "", p_homework_item_id: v.homeworkItemId ?? null }),
    onSettled: refresh,
  });
  const update = useMutation({
    mutationFn: (v: { itemId: string; name: string; detail: string }) =>
      callRpc<null>("morning_item_update", { p_item_id: v.itemId, p_name: v.name, p_detail: v.detail }),
    onSettled: refresh,
  });
  const discard = useMutation({
    mutationFn: (itemId: string) => callRpc<null>("morning_item_discard", { p_item_id: itemId }),
    onSettled: refresh,
  });
  const deadline = useMutation({
    mutationFn: (v: { dayId: string; deadline: string }) => callRpc<null>("morning_set_deadline", { p_day_id: v.dayId, p_deadline: v.deadline }),
    onSettled: refresh,
  });
  const setDone = useMutation({
    mutationFn: (v: { itemId: string; studentId: string; done: boolean }) =>
      callRpc<{ result: "ontime" | "late" | "pending"; done_at: string | null }>("morning_set_done", { p_item_id: v.itemId, p_student_id: v.studentId, p_done: v.done }),
    onSuccess: (r, v) => {
      if (isRejected(r)) return;
      patch((d) => {
        const marks = d.morning_marks.filter((m) => !(m.item_id === v.itemId && m.student_id === v.studentId));
        if (r.result !== "pending") marks.push({ item_id: v.itemId, student_id: v.studentId, result: r.result, done_at: r.done_at! });
        return { ...d, morning_marks: marks };
      });
    },
  });
  const leave = useMutation({
    mutationFn: (v: { dayId: string; studentId: string; on: boolean }) => callRpc<null>("morning_set_leave", { p_day_id: v.dayId, p_student_id: v.studentId, p_on: v.on }),
    onSettled: refresh,
  });
  return { create, add, update, discard, deadline, setDone, leave };
}

export const morningToday = () => taipeiToday();

/** 在籍學生（打卡台與名單用） */
export function useMorningStudents() {
  return useClassData().students;
}
