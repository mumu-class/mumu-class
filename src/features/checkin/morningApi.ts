import { useEffect, useMemo, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useClassData } from "../../lib/classData";
import { useHolidays, useOffDays, useSemester } from "../planner/api";
import { taipeiToday } from "../planner/logic/semesters";
import { callRpc, isRejected, useCheckinSettings } from "./api";
import { must, supabase } from "../../lib/supabase";
import { defaultMorningItems, morningSchoolDay, type MorningDay, type NewMorningItem } from "./logic/morning";

const DAY_COLS = "id,class_id,date,status,transferred_at,transfer_summary,"
  + "morning_items(id,day_id,kind,name,detail,homework_item_id,deadline,sort_order,moved_at),"
  + "morning_marks(item_id,student_id,result,done_at),morning_leaves(student_id),morning_exempts(item_id,student_id)";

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

/** 今天要建立的固定三項，以及規劃表上今天是不是上學日（只讀規劃表，用來決定要不要自動建立） */
export function useMorningDefaults(classId: string, date: string) {
  const sem = useSemester(classId);
  const settings = useCheckinSettings(classId);
  const fixed = settings.data?.morning_fixed ?? null;
  const hol = useHolidays();
  const off = useOffDays(sem.data?.id);
  // 沒有學期資料時仍然可以建立（isSchoolDay = null，由老師按按鈕）
  const noSem = sem.isSuccess && !sem.data;
  const ready = (noSem || !!(sem.data && hol.data && off.data)) && (settings.isSuccess || settings.isError);
  const error = sem.error || hol.error || off.error;
  const out = useMemo(() => {
    if (!ready) return null;
    if (!sem.data) return { isSchoolDay: null, items: defaultMorningItems(fixed) };
    const isSchoolDay = morningSchoolDay({ start: sem.data!.start_date, end: sem.data!.end_date, holidays: hol.data!, offDays: new Set(off.data!.map((o) => o.date)), today: date });
    return { isSchoolDay, items: defaultMorningItems(fixed) };
  }, [ready, sem.data, hol.data, off.data, date, fixed]);
  return { data: out, error, ready };
}

/**
 * 排程沒跑時由畫面補做（一次）：早上加項到期限搬到一般打卡台、17:05 一般打卡台轉作業小管家並封存、
 * 早上打卡台 17:05 封存。早上和一般打卡台打開時都會呼叫
 */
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
        qc.invalidateQueries({ queryKey: ["checkin"] });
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
  /** 某一項某位學生免打卡（只影響那一格） */
  const setExempt = useMutation({
    mutationFn: (v: { itemId: string; studentId: string; on: boolean }) =>
      callRpc<{ exempt: boolean }>("morning_set_exempt", { p_item_id: v.itemId, p_student_id: v.studentId, p_on: v.on }),
    onMutate: (v) => patch((d) => {
      const list = (d.morning_exempts ?? []).filter((e) => !(e.item_id === v.itemId && e.student_id === v.studentId));
      if (v.on) list.push({ item_id: v.itemId, student_id: v.studentId });
      return { ...d, morning_exempts: list };
    }),
    onSettled: refresh,
  });
  /** 一項全班免打卡（開：在籍學生都免；關：這一項的免打卡全部拿掉） */
  const setExemptAll = useMutation({
    mutationFn: (v: { itemId: string; on: boolean }) => callRpc<{ on: boolean; changed: number }>("morning_set_exempt_all", { p_item_id: v.itemId, p_on: v.on }),
    onSettled: refresh,
  });
  /** 老師手動把這一項現在移到一般打卡台（12/30），搬法和 09:55 自動搬一樣 */
  const moveNow = useMutation({
    mutationFn: (itemId: string) => callRpc<{ task_id: string; slot: number; pending: number }>("morning_move_now", { p_item_id: itemId }),
    onSettled: () => { refresh(); qc.invalidateQueries({ queryKey: ["checkin"] }); },
  });
  return { create, add, update, discard, deadline, setDone, leave, setExempt, setExemptAll, moveNow };
}

export const morningToday = () => taipeiToday();

/** 在籍學生（打卡台與名單用） */
export function useMorningStudents() {
  return useClassData().students;
}
