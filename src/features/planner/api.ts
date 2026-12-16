import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DEFAULT_PLANNER_COLUMNS, DEFAULT_SEMESTER } from "../../lib/defaults";
import { fetchAll } from "../../lib/fetchAll";
import { must, supabase } from "../../lib/supabase";
import type { OffDay, PlannerColumn, PlannerEntry, Semester } from "../../lib/types";
import { pickSemester, taipeiToday } from "./logic/semesters";

/** 這個班級的所有學期（依開始日期排序）；一個都沒有時建立預設學期 */
async function fetchSemesters(classId: string): Promise<Semester[]> {
  const found = await must(supabase.from("semesters").select("*").eq("class_id", classId).order("start_date").returns<Semester[]>());
  if (found.length) return found;
  return [await must(supabase.from("semesters").insert({ ...DEFAULT_SEMESTER, class_id: classId }).select("*").single<Semester>())];
}

export function useSemesters(classId: string) {
  return useQuery({ queryKey: ["semesters", classId], queryFn: () => fetchSemesters(classId) });
}

/** 「目前的學期」（今天所在的學期，寒暑假用最近開始的那個），觀察紀錄等功能用這個 */
export function useSemester(classId: string) {
  return useQuery({
    queryKey: ["semesters", classId],
    queryFn: () => fetchSemesters(classId),
    select: (list) => pickSemester(list, taipeiToday())!,
  });
}

/** 新增學期（例如下學期）；既有學期與它的規劃資料都不會變動 */
export function useAddSemester(classId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { name: string; start_date: string; end_date: string }) =>
      must(supabase.from("semesters").insert({ ...v, name: v.name.trim(), class_id: classId }).select("*").single<Semester>()),
    onSettled: () => qc.invalidateQueries({ queryKey: ["semesters", classId] }),
  });
}

export function useColumns() {
  return useQuery({
    queryKey: ["planner_columns"],
    queryFn: async () => {
      const cols = await must(supabase.from("planner_columns").select("*").order("sort_order").returns<PlannerColumn[]>());
      if (cols.length) return cols;
      return must(supabase.from("planner_columns").insert(DEFAULT_PLANNER_COLUMNS.map((c, i) => ({ ...c, sort_order: i }))).select("*").order("sort_order").returns<PlannerColumn[]>());
    },
    staleTime: Infinity,
  });
}

export function useHolidays() {
  return useQuery({
    queryKey: ["holidays"],
    queryFn: async () => {
      const rows = await must(supabase.from("holidays").select("date,name").returns<{ date: string; name: string }[]>());
      return Object.fromEntries(rows.map((r) => [r.date, r.name])) as Record<string, string>;
    },
    staleTime: Infinity,
  });
}

export function useOffDays(semesterId: string | undefined) {
  return useQuery({
    queryKey: ["offdays", semesterId],
    enabled: !!semesterId,
    queryFn: () => must(supabase.from("semester_off_days").select("*").eq("semester_id", semesterId!).order("date").returns<OffDay[]>()),
  });
}

export function useEntries(semesterId: string | undefined) {
  return useQuery({
    queryKey: ["entries", semesterId],
    enabled: !!semesterId,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    queryFn: () => fetchAll((from, to) =>
      supabase.from("planner_entries").select("*").eq("semester_id", semesterId!).order("id").range(from, to).returns<PlannerEntry[]>()),
  });
}

/** 一格一筆：有值就 upsert，空白就刪除這一格 */
export function useSaveCell(semesterId: string | undefined) {
  return useMutation({
    mutationFn: async (v: { date: string; columnId: string; value: string }) => {
      if (v.value === "") {
        await must(supabase.from("planner_entries").delete().eq("semester_id", semesterId!).eq("date", v.date).eq("column_id", v.columnId));
      } else {
        await must(supabase.from("planner_entries").upsert(
          { semester_id: semesterId, date: v.date, column_id: v.columnId, value: v.value },
          { onConflict: "semester_id,date,column_id" },
        ));
      }
    },
  });
}

export function useSemesterMutations(classId: string, semesterId: string | undefined) {
  const qc = useQueryClient();
  const update = useMutation({
    mutationFn: (patch: Partial<Semester>) => must(supabase.from("semesters").update(patch).eq("id", semesterId!)),
    onSettled: () => qc.invalidateQueries({ queryKey: ["semesters", classId] }),
  });
  const addOff = useMutation({
    mutationFn: (v: { date: string; reason: string }) => must(supabase.from("semester_off_days").upsert({ semester_id: semesterId, ...v }, { onConflict: "semester_id,date" })),
    onSettled: () => qc.invalidateQueries({ queryKey: ["offdays", semesterId] }),
  });
  const removeOff = useMutation({
    mutationFn: (id: string) => must(supabase.from("semester_off_days").delete().eq("id", id)),
    onSettled: () => qc.invalidateQueries({ queryKey: ["offdays", semesterId] }),
  });
  return { update, addOff, removeOff };
}
