import { NAV_ICONS, type NavIconKey } from "../shared/NavIcons";
import { useState, type ReactNode } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useClassroom } from "../features/checkin/classroom";
import { ClassProvider, useClassQuery, useItemsQuery, useStudentsQuery } from "../lib/classData";
import { SaveStatus } from "../shared/SaveStatus";
import { ErrorBox, Loading } from "../shared/ui";
import { ErrorBoundary } from "../shared/ErrorBoundary";
import { Setup } from "./Setup";

// short：手機底部分頁的名稱（8 格，每格約 40–48px，放不下 5 個字）
const NAV = [
  { to: "/homework", icon: "homework" as NavIconKey, label: "作業小管家", short: "作業" },
  { to: "/checkin", icon: "checkin" as NavIconKey, label: "任務打卡", short: "打卡" },
  { to: "/logs", icon: "logs" as NavIconKey, label: "觀察紀錄", short: "觀察" },
  { to: "/coins", icon: "coins" as NavIconKey, label: "MUMU 銀行", short: "銀行" },
  { to: "/seating", icon: "seating" as NavIconKey, label: "座位表", short: "座位" },
  { to: "/planner", icon: "planner" as NavIconKey, label: "作業規劃", short: "規劃" },
  { to: "/board", icon: "board" as NavIconKey, label: "班級看板", short: "看板" },
  { to: "/tools", icon: "tools" as NavIconKey, label: "課堂工具箱", short: "工具" },
  { to: "/settings", icon: "settings" as NavIconKey, label: "設定", short: "設定" },
];

/** 載入班級、名單、作業項目；還沒有班級時顯示初次設定 */
export function ClassGate({ children }: { children: ReactNode }) {
  const cls = useClassQuery();
  const students = useStudentsQuery(cls.data?.id);
  const items = useItemsQuery();
  if (cls.error || students.error || items.error) return <div className="p-4"><ErrorBox error={cls.error || students.error || items.error} /></div>;
  if (cls.isLoading || items.isLoading) return <Loading />;
  if (!cls.data) return <Setup />;
  if (students.isLoading || !students.data || !items.data) return <Loading />;
  const allStudents = students.data;
  return (
    <ClassProvider value={{ cls: cls.data, allStudents, students: allStudents.filter((s) => !s.left_at), items: items.data }}>
      {children}
    </ClassProvider>
  );
}

const SIDEBAR_KEY = "mumu.sidebar";

/** 電腦版左側選單可收成只剩圖示的窄欄；記在這台裝置的瀏覽器（讀不到就預設展開） */
function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(SIDEBAR_KEY) === "collapsed"; } catch { return false; }
  });
  const toggle = () => setCollapsed((c) => {
    try { localStorage.setItem(SIDEBAR_KEY, c ? "open" : "collapsed"); } catch { /* 無痕模式等情況寫不進去，只影響下次開啟 */ }
    return !c;
  });
  return [collapsed, toggle] as const;
}

export function Layout() {
  const { classroom } = useClassroom();
  const [collapsed, toggle] = useSidebarCollapsed();
  // 課程規劃表、任務打卡是寬版面，不受內容最大寬度限制
  const path = useLocation().pathname;
  const wide = path.startsWith("/planner") || path.startsWith("/checkin");
  // 教室模式：iPad 投到白板給全班操作，不顯示工作台的選單（設計 §3.2）
  if (classroom) return <div className="min-h-dvh"><ErrorBoundary resetKey={path}><Outlet /></ErrorBoundary></div>;
  return (
    <div className="min-h-screen md:flex">
      <aside className={`print:hidden hidden md:flex md:flex-col md:border-r md:border-line md:bg-sheet md:sticky md:top-0 md:h-screen ${collapsed ? "md:w-16 md:p-2" : "md:w-52 md:p-4"}`}>
        {!collapsed && <div className="mb-6 text-lg font-black">MuMu 班級工作台</div>}
        <nav className="flex flex-col gap-1">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} title={collapsed ? n.label : undefined} aria-label={collapsed ? n.label : undefined}
              className={({ isActive }) => `flex items-center rounded-xl font-bold ${collapsed ? "justify-center py-2" : "gap-3 px-3 py-2"} ${isActive ? "bg-sage-soft text-sage ring-1 ring-sage/40" : "hover:bg-sage-soft/60"}`}>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center"><NavIcon k={n.icon} size={collapsed ? 34 : 32} /></span>
              {!collapsed && <span>{n.label}</span>}
            </NavLink>
          ))}
        </nav>
        <button onClick={toggle} aria-label={collapsed ? "展開選單" : "收合選單"} title={collapsed ? "展開選單" : "收合選單"}
          className={`mt-auto rounded-lg py-2 text-sm font-bold text-muted hover:bg-sage-soft ${collapsed ? "text-center" : "px-3 text-left"}`}>
          {collapsed ? "»" : "« 收合選單"}
        </button>
      </aside>

      <div className="flex-1 min-w-0">
        <header className="print:hidden sticky top-0 z-20 flex items-center justify-end gap-3 border-b border-line bg-paper/95 px-4 py-2 backdrop-blur" style={{ paddingTop: "max(0.5rem, env(safe-area-inset-top))" }}>
          <span className="mr-auto font-black md:hidden">MuMu 班級工作台</span>
          <SaveStatus />
        </header>
        <main className={`mx-auto px-4 pb-28 pt-4 md:pb-10 ${wide ? "" : "max-w-6xl"}`}>
          <ErrorBoundary resetKey={path}><Outlet /></ErrorBoundary>
        </main>
      </div>

      <nav className="print:hidden fixed inset-x-0 bottom-0 z-30 grid grid-cols-9 border-t border-line bg-sheet/95 backdrop-blur md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to}
            aria-label={n.label}
            className={({ isActive }) => `flex min-w-0 flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-bold ${isActive ? "text-sage" : "text-muted"}`}>
            {({ isActive }) => (<>
              <span className={`flex h-10 w-10 max-w-full items-center justify-center rounded-xl ${isActive ? "bg-sage-soft" : ""}`}><NavIcon k={n.icon} size={30} /></span>
              <span className="whitespace-nowrap">{n.short}</span>
            </>)}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

/** 選單小圖示（自繪 SVG，不用系統表情符號） */
function NavIcon({ k, size = 22 }: { k: NavIconKey; size?: number }) {
  const I = NAV_ICONS[k];
  return <I size={size} />;
}
