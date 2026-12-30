import { useMemo } from "react";
import { useClassData } from "../../lib/classData";
import { ErrorBox, Loading } from "../../shared/ui";
import { morningCell, sortItems } from "./logic/morning";
import { morningToday, useMorningDay } from "./morningApi";
import { MissingViews, type MissItem } from "./MissingViews";

/** 早上打卡台的缺交總覽（今天）：依項目／依學生。免打卡、請假不算；已移到任務打卡的項目請看任務打卡的缺交總覽 */
export function MorningMissing() {
  const { cls, students } = useClassData();
  const q = useMorningDay(cls.id, morningToday(), true);
  const items = useMemo<MissItem[]>(() => {
    const day = q.data;
    if (!day) return [];
    return sortItems(day.morning_items).filter((i) => !i.moved_at).map((i) => ({
      id: i.id, label: i.name,
      missing: students.filter((s) => morningCell(day, i.id, s.id) === "todo").sort((a, b) => a.student_no - b.student_no),
    }));
  }, [q.data, students]);
  if (q.error) return <ErrorBox error={q.error} />;
  if (q.isLoading) return <Loading />;
  const moved = q.data?.morning_items.filter((i) => i.moved_at).length ?? 0;
  return <MissingViews items={items} emptyText={q.data ? "今天早上的項目都已移到任務打卡，請看任務打卡的缺交總覽。" : "今天還沒有早上打卡台。"}
    note={`今天（${morningToday()}）・免打卡、請假不算${moved ? `・已移到任務打卡的 ${moved} 項請看任務打卡的缺交總覽` : ""}`} />;
}
