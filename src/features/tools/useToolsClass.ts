import { useMemo } from "react";
import { useClassData } from "../../lib/classData";
import { useLayouts, useSeats } from "../seating/api";
import { groupNo } from "../seating/logic/seating";
import { morningToday, useMorningDay } from "../checkin/morningApi";
import type { PoolStudent } from "./logic/tools";

/**
 * 工具箱用的班級資料（只讀）：在籍學生（轉出的不在內）、目前使用中的座位表（組別、橫排位置）、
 * 今天早上打卡台登記請假的學生。
 */
export function useToolsClass() {
  const { cls, students } = useClassData();
  const layouts = useLayouts(cls.id);
  const layout = layouts.data?.find((l) => l.is_current) ?? layouts.data?.[layouts.data.length - 1];
  const seats = useSeats(layout?.id);
  const morning = useMorningDay(cls.id, morningToday());
  return useMemo(() => {
    const seatOf = new Map<string, { row: number; col: number }>();
    for (const s of seats.data ?? []) if (s.student_id) seatOf.set(s.student_id, { row: s.row, col: s.col });
    const pool: PoolStudent[] = students.map((s) => {
      const p = seatOf.get(s.id);
      return { id: s.id, student_no: s.student_no, name_zh: s.name_zh, name_en: s.name_en, group: p && layout ? groupNo(p.col, layout.cols) : null };
    });
    const todayLeave = new Set((morning.data?.morning_leaves ?? []).map((l) => l.student_id));
    // 學生平板上顯示的名字：只用英文名（沒有英文名就只顯示座號）
    const seatNames: Record<number, string> = {};
    for (const s of students) if (s.name_en && s.name_en.trim()) seatNames[s.student_no] = s.name_en.trim().slice(0, 30);
    return {
      classId: cls.id, students, pool, seatNames, layout: layout ?? null, seats: seats.data ?? [], seatOf, todayLeave,
      loading: layouts.isLoading || (!!layout && seats.isLoading),
    };
  }, [cls.id, students, layout, seats.data, seats.isLoading, layouts.isLoading, morning.data]);
}
