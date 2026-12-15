import { useClassData } from "../../lib/classData";
import { useOpenTasks } from "../checkin/api";
import { missingByStudent, withLiveNames } from "../checkin/logic/stats";
import type { WaitingList } from "./BoardScreen";

/**
 * 課間留班名單：任務打卡「一般任務」中，進行中任務還沒全部完成的學生座號。
 * 只讀取，不改動打卡資料；不含中午打卡台；免交、已轉出的學生不列入（與缺交總覽相同規則）。
 * 打卡台的資料每 60 秒重新讀取一次。
 */
export function useRetentionList(classId: string): WaitingList {
  const { allStudents } = useClassData();
  const open = useOpenTasks(classId, true);
  if (open.error) return { status: "error", seats: [] };
  if (open.isLoading || !open.data) return { status: "loading", seats: [] };
  const tasks = open.data.map((t) => withLiveNames(t, allStudents));
  // 沒有進行中的任務時不能說「全員完成」（PRD：避免與全員完成混淆）
  if (tasks.length === 0) return { status: "none", seats: [] };
  return { status: "ready", seats: missingByStudent(tasks).map((r) => r.student_no) };
}
