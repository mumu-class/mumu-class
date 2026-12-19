import { NavLink, Outlet } from "react-router-dom";
import { useClassData } from "../../lib/classData";
import { ErrorBox, Loading, PageTitle, SubTabs } from "../../shared/ui";
import { useSemester } from "../planner/api";
import { useLatestBatch, useLogs, useShortcuts } from "./api";
import { LogDataProvider } from "./LogData";
import { commentFeatureOn } from "./logic/comment";

const TABS = [
  { to: "/logs", label: "✎ 新增紀錄", end: true },
  { to: "/logs/person", label: "個人紀錄" },
  { to: "/logs/daily", label: "全班日誌" },
  { to: "/logs/week", label: "全班週報" },
];
const TOOLS = [
  { to: "/logs/search", label: "⌕ 全學期搜尋" },
  { to: "/logs/shortcuts", label: "快捷事件" },
  { to: "/logs/export", label: "⇩ Excel 匯出" },
  { to: "/logs/trash", label: "↺ 回收桶" },
];

/** /logs/* 的外框：載入學期、紀錄、最後一批與快捷事件，交給各分頁共用 */
export function LogShell() {
  const { cls } = useClassData();
  const sem = useSemester(cls.id);
  const logs = useLogs(cls.id, sem.data?.id ?? "");
  const batch = useLatestBatch(cls.id, sem.data?.id ?? "");
  const shortcuts = useShortcuts(cls.id);
  const err = sem.error || logs.error || batch.error || shortcuts.error;
  return (
    <>
      <PageTitle>學生觀察紀錄</PageTitle>
      <div className="-mt-2 mb-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <span>{cls.school_year} 學年度・{sem.data?.name ?? "…"}｜{cls.name}</span>
        {logs.isFetching && !logs.isLoading && <span aria-live="polite">◌ 同步中…</span>}
      </div>
      {/* 家長評語素材：下學期開學後才出現 */}
      <SubTabs tabs={sem.data && commentFeatureOn(sem.data.start_date) ? [...TABS, { to: "/logs/comment", label: "家長評語" }] : TABS} />
      <nav aria-label="觀察紀錄工具" className="-mt-2 mb-4 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {TOOLS.map((t) => (
          <NavLink key={t.to} to={t.to} className={({ isActive }) => `font-bold ${isActive ? "text-sage underline underline-offset-4" : "text-muted hover:text-ink"}`}>{t.label}</NavLink>
        ))}
      </nav>
      {err ? <ErrorBox error={err} />
        : !sem.data || !logs.data || batch.data === undefined || !shortcuts.data ? <Loading />
        : (
          <LogDataProvider sem={sem.data} logs={logs.data} shortcuts={shortcuts.data} latestBatch={batch.data}>
            <Outlet />
          </LogDataProvider>
        )}
    </>
  );
}
