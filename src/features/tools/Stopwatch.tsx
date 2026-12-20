import { useEffect, useState } from "react";
import { formatStopwatch } from "./logic/tools";
import { chime, tick, unlock } from "./sound";
import { ToolFrame } from "./ToolFrame";
import { StopwatchIcon } from "./ToolIcons";
import { usePersisted } from "./usePersisted";

/** 碼表：開始／暫停、分圈（每圈時間與累計）、歸零。最快的一圈綠色、最慢的一圈奶茶色 */
export function Stopwatch() {
  // 切到其他畫面再回來會繼續計時（iPad 重新載入頁面也一樣），只有按歸零才重來
  const [base, setBase] = usePersisted("mumu.tools.stopwatch.base", 0, "local"); // 暫停前累積的毫秒
  const [startAt, setStartAt] = usePersisted<number | null>("mumu.tools.stopwatch.startAt", null, "local");
  const [now, setNow] = useState(Date.now());
  const [laps, setLaps] = usePersisted<number[]>("mumu.tools.stopwatch.laps", [], "local"); // 每一圈結束時的累計毫秒
  const running = startAt !== null;
  useEffect(() => {
    if (!running) return;
    let raf = 0;
    const loop = () => { setNow(Date.now()); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [running]);
  const elapsed = base + (startAt ? now - startAt : 0);
  const start = () => { unlock(); tick(true); const t = Date.now(); setStartAt(t); setNow(t); };
  const pause = () => { tick(); setBase(elapsed); setStartAt(null); };
  const lap = () => { chime(); setLaps((l) => [...l, elapsed]); };
  const reset = () => { setBase(0); setStartAt(null); setLaps([]); };
  const splits = laps.map((t, i) => t - (i ? laps[i - 1] : 0));
  const fastest = splits.length > 1 ? Math.min(...splits) : -1;
  const slowest = splits.length > 1 ? Math.max(...splits) : -1;
  const current = elapsed - (laps.length ? laps[laps.length - 1] : 0);

  return (
    <ToolFrame title="碼表" icon={<StopwatchIcon size={34} />}>
      <div className="grid flex-1 gap-6 @4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex flex-col items-center justify-center gap-6">
          <div className="font-black tabular-nums leading-none" style={{ fontSize: "clamp(64px, 14.4cqi, 190px)" }}>{formatStopwatch(elapsed)}</div>
          {laps.length > 0 && <div className="text-3xl font-bold text-muted tabular-nums">第 {laps.length + 1} 圈　{formatStopwatch(current)}</div>}
          <div className="flex flex-wrap justify-center gap-3">
            {running ? (
              <>
                <button type="button" className="btn px-8! py-4! text-2xl" onClick={pause}>暫停</button>
                <button type="button" className="btn-primary px-10! py-4! text-2xl" onClick={lap}>分圈</button>
              </>
            ) : (
              <>
                <button type="button" className="btn-primary px-10! py-4! text-2xl" onClick={start}>{elapsed ? "繼續" : "開始"}</button>
                <button type="button" className="btn px-8! py-4! text-2xl" disabled={!elapsed} onClick={reset}>歸零</button>
              </>
            )}
          </div>
        </div>
        <div className="card flex max-h-[70vh] min-h-48 flex-col p-4">
          <h2 className="mb-2 text-xl font-black">分圈紀錄（{laps.length}）</h2>
          {laps.length === 0 ? <p className="text-muted">按「分圈」記下每一圈的時間。</p> : (
            <ol className="-mx-1 flex-1 space-y-1 overflow-y-auto px-1">
              {[...splits].map((s, i) => ({ s, i })).reverse().map(({ s, i }) => (
                <li key={i} className={`flex items-center justify-between rounded-lg px-3 py-2 text-xl font-bold tabular-nums ${s === fastest ? "bg-sage-soft text-sage" : s === slowest ? "bg-late-soft text-late-ink" : "bg-paper"}`}>
                  <span>第 {i + 1} 圈{s === fastest ? "・最快" : s === slowest ? "・最慢" : ""}</span>
                  <span>{formatStopwatch(s)}</span>
                  <span className="text-base text-muted">{formatStopwatch(laps[i])}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </ToolFrame>
  );
}
