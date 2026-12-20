import { Navigate, useParams } from "react-router-dom";
import { ErrorBoundary } from "../../shared/ErrorBoundary";
import { ToolCombo } from "./ToolCombo";
import { TOOL_PAGES } from "./toolRegistry";

export function ToolPage() {
  const { tool } = useParams();
  if (tool === "combo") return <ErrorBoundary label="組合畫面"><ToolCombo /></ErrorBoundary>;
  const Page = tool && tool in TOOL_PAGES ? TOOL_PAGES[tool as keyof typeof TOOL_PAGES] : null;
  return Page ? <ErrorBoundary label="這個工具" resetKey={tool}><Page /></ErrorBoundary> : <Navigate to="/tools" replace />;
}
