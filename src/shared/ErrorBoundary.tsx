import { Component, type ReactNode } from "react";

/**
 * 畫面出錯時不要整頁空白或跳走：停在原地顯示提示，可以按一下重新開始這一塊。
 * 錯誤內容一併顯示（小字），方便老師截圖回報。
 */
export class ErrorBoundary extends Component<{ children: ReactNode; label?: string; resetKey?: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidUpdate(prev: { resetKey?: string }) { if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null }); }
  componentDidCatch(error: Error) {
    try { localStorage.setItem("mumu.lastError", JSON.stringify({ at: new Date().toISOString(), where: this.props.label ?? "", msg: String(error?.message ?? error).slice(0, 300), url: location.pathname })); } catch { /* */ }
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="card m-2 space-y-3 p-6 text-center" role="alert">
        <p className="text-xl font-black">{this.props.label ? `「${this.props.label}」` : "這個畫面"}出了一點問題</p>
        <p className="text-muted">你的資料都還在。可以按下面的按鈕重新開始這一塊；如果一直出現，請截圖給 Claude。</p>
        <div className="flex justify-center gap-3">
          <button type="button" className="btn-primary" onClick={() => this.setState({ error: null })}>重新開始這一塊</button>
          <button type="button" className="btn" onClick={() => location.reload()}>重新整理</button>
        </div>
        <p className="break-all text-xs text-muted">{String(this.state.error.message ?? this.state.error).slice(0, 200)}</p>
      </div>
    );
  }
}
