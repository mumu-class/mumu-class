import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { supabaseConfigured } from "../lib/supabase";
import { Loading } from "../shared/ui";
import { BoardPage } from "../features/board/BoardPage";
import { CheckinArchive } from "../features/checkin/CheckinArchive";
import { CheckinBoard } from "../features/checkin/CheckinBoard";
import { TodayBoard } from "../features/checkin/TodayBoard";
import { CheckinHistory } from "../features/checkin/CheckinHistory";
import { CheckinMissing } from "../features/checkin/CheckinMissing";
import { CheckinShell } from "../features/checkin/CheckinShell";
import { NoonArchive } from "../features/checkin/NoonArchive";
import { MorningBoard } from "../features/checkin/MorningBoard";
import { NoonBoard } from "../features/checkin/NoonBoard";
import { MorningMissing } from "../features/checkin/MorningMissing";
import { NoonMissing } from "../features/checkin/NoonMissing";
import { NoonHistory } from "../features/checkin/NoonHistory";
import { NoonSummary } from "../features/checkin/NoonSummary";
import { ClassroomGuard, ClassroomProvider } from "../features/checkin/classroom";
import { QuickScore } from "../features/tools/QuickScore";
import { CoinsHistory } from "../features/coins/CoinsHistory";
import { CoinsNew } from "../features/coins/CoinsNew";
import { CoinsOverview } from "../features/coins/CoinsOverview";
import { CoinsStudent } from "../features/coins/CoinsStudent";
import { HomeworkHistory } from "../features/homework/HomeworkHistory";
import { HomeworkMissing } from "../features/homework/HomeworkMissing";
import { HomeworkToday } from "../features/homework/HomeworkToday";
import { PlannerPage } from "../features/planner/PlannerPage";
import { SettingsPage } from "../features/roster/SettingsPage";
import { ToolsHome } from "../features/tools/ToolsHome";
import { ToolPage } from "../features/tools/ToolPage";
import { JoinPage } from "../features/tools/JoinPage";
import { SeatingPage } from "../features/seating/SeatingPage";
import { SeatingPrint } from "../features/seating/SeatingPrint";
import { SeatingShow } from "../features/seating/SeatingShow";
import { LogDaily } from "../features/studentlog/LogDaily";
import { LogExport } from "../features/studentlog/LogExport";
import { LogNew } from "../features/studentlog/LogNew";
import { LogPerson } from "../features/studentlog/LogPerson";
import { LogSearch } from "../features/studentlog/LogSearch";
import { LogShell } from "../features/studentlog/LogShell";
import { LogShortcuts } from "../features/studentlog/LogShortcuts";
import { LogTrash } from "../features/studentlog/LogTrash";
import { LogComment } from "../features/studentlog/LogComment";
import { LogWeek } from "../features/studentlog/LogWeek";
import { ClassGate, Layout } from "./Layout";
import { Login } from "./Login";

export function App() {
  const { session, loading } = useAuth();
  const location = useLocation();

  if (!supabaseConfigured) {
    return (
      <div className="mx-auto max-w-lg p-6">
        <div className="card p-5">尚未設定 Supabase 連線（VITE_SUPABASE_URL、VITE_SUPABASE_ANON_KEY）。請參考 README。</div>
      </div>
    );
  }
  // 學生平板的加入頁（搶答器、討論雲）：不用登入，只能呼叫 room_peek／room_submit
  if (location.pathname.startsWith("/join/")) {
    return <Routes><Route path="/join/:code" element={<JoinPage />} /></Routes>;
  }
  if (loading) return <Loading />;
  if (!session) {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="*" element={<Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />} />
      </Routes>
    );
  }

  return (
    <ClassGate>
      <ClassroomProvider>
        <ClassroomGuard>
          <Routes>
            <Route path="/seating/:layoutId/print" element={<SeatingPrint />} />
            <Route path="/seating/:layoutId/show" element={<SeatingShow />} />
            <Route path="/board" element={<BoardPage />} />
            <Route path="/board/screen" element={<BoardPage readonly />} />
            <Route element={<Layout />}>
              <Route path="/homework" element={<HomeworkToday />} />
              <Route path="/homework/missing" element={<HomeworkMissing />} />
              <Route path="/homework/history" element={<HomeworkHistory />} />
              <Route path="/checkin" element={<CheckinShell />}>
                <Route index element={<TodayBoard />} />
                <Route path="tasks" element={<CheckinBoard />} />
                <Route path="morning" element={<MorningBoard />} />
                <Route path="morning/missing" element={<MorningMissing />} />
                <Route path="noon" element={<NoonBoard />} />
                <Route path="noon/missing" element={<NoonMissing />} />
                <Route path="noon/summary" element={<NoonSummary />} />
                <Route path="noon/history" element={<NoonHistory />} />
                <Route path="noon/archive" element={<NoonArchive />} />
                <Route path="missing" element={<CheckinMissing />} />
                <Route path="history" element={<CheckinHistory />} />
                <Route path="archive" element={<CheckinArchive />} />
              </Route>
              <Route path="/logs" element={<LogShell />}>
                <Route index element={<LogNew />} />
                <Route path="person" element={<LogPerson />} />
                <Route path="daily" element={<LogDaily />} />
                <Route path="week" element={<LogWeek />} />
                <Route path="search" element={<LogSearch />} />
                <Route path="shortcuts" element={<LogShortcuts />} />
                <Route path="export" element={<LogExport />} />
                <Route path="trash" element={<LogTrash />} />
                <Route path="comment" element={<LogComment />} />
              </Route>
              <Route path="/coins" element={<CoinsOverview />} />
              <Route path="/coins/new" element={<CoinsNew />} />
              <Route path="/coins/history" element={<CoinsHistory />} />
              <Route path="/coins/student/:id" element={<CoinsStudent />} />
              <Route path="/coins/student" element={<CoinsStudent />} />
              <Route path="/seating" element={<SeatingPage />} />
              <Route path="/planner" element={<PlannerPage />} />
              <Route path="/tools" element={<ToolsHome />} />
              <Route path="/tools/:tool" element={<ToolPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/homework" replace />} />
            </Route>
          </Routes>
          <QuickScore />
        </ClassroomGuard>
      </ClassroomProvider>
    </ClassGate>
  );
}
