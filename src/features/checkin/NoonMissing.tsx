import { useMemo } from "react";
import { useClassData } from "../../lib/classData";
import { ErrorBox, Loading } from "../../shared/ui";
import { buildNoonView } from "./logic/noon";
import { useNoonDay, useNoonItems, useNoonToday } from "./noonApi";
import { MissingViews, type MissItem } from "./MissingViews";

/** 中午打卡台的缺交總覽（今天）：依項目／依學生。逾時完成算完成；中午不在、全天請假不算 */
export function NoonMissing() {
  const { cls, students } = useClassData();
  const today = useNoonToday(cls.id);
  const date = today.data?.date ?? "";
  const dayQ = useNoonDay(cls.id, date, true);
  const itemsQ = useNoonItems(cls.id);
  const items = useMemo<MissItem[]>(() => {
    const view = buildNoonView(dayQ.data, itemsQ.data ?? [], students);
    const present = view.students.filter((s) => !s.on_leave);
    return view.items.map((i) => ({
      id: i.template_id, label: i.name,
      missing: present.filter((s) => view.mark(i.template_id, s.student_id).result === "pending")
        .map((s) => ({ id: s.student_id, student_no: s.student_no, name_zh: s.name_zh })),
    }));
  }, [dayQ.data, itemsQ.data, students]);
  const error = today.error ?? dayQ.error ?? itemsQ.error;
  if (error) return <ErrorBox error={error} />;
  if (!today.data || dayQ.isPending || itemsQ.isPending) return <Loading />;
  return <MissingViews items={items} emptyText="中午打卡台還沒有設定任務。" note={`今天（${date}）・逾時完成算完成・中午不在、請假不算`} />;
}
