import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { deviceId, keyOf, useBuzzGuest, validCode } from "./buzzRoom";
import { GROUP_LABEL, pad2 } from "./logic/tools";
import { buzz, fanfare, tick, unlock } from "./sound";
import { BuzzerIcon } from "./ToolIcons";

/**
 * 學生平板的搶答頁（掃老師的 QR code 進來，不用登入）。先選自己的座號，再等老師按開始。
 * 這一頁只收得到座號與組別號碼，看不到任何姓名或班級資料。
 */
export function BuzzJoin() {
  const { code = "" } = useParams();
  const upper = code.toUpperCase();
  const device = useMemo(deviceId, []);
  const seatKey = `mumu.buzz.seat.${upper}`;
  const [seat, setSeat] = useState<number | null>(() => { try { const v = Number(sessionStorage.getItem(seatKey)); return v > 0 ? v : null; } catch { return null; } });
  const { status, state, press, lastSeen } = useBuzzGuest(validCode(upper) ? upper : "------", seat, device);
  const [pressedRound, setPressedRound] = useState(-1);
  const [wonRound, setWonRound] = useState(-1);
  const myKeyNow = state && seat !== null ? keyOf(state.who, seat, state.groupOf) : null;
  const iWon = !!state && !!myKeyNow && state.order[0] === myKeyNow && pressedRound === state.round;
  // 搶到第一的那一刻放音效（每一題只放一次）
  useEffect(() => { if (iWon && state && wonRound !== state.round) { setWonRound(state.round); fanfare(); } }, [iWon, state, wonRound]);

  const choose = (n: number | null) => { unlock(); setSeat(n); try { if (n) sessionStorage.setItem(seatKey, String(n)); else sessionStorage.removeItem(seatKey); } catch { /* */ } };

  if (!validCode(upper)) return <Shell><p className="text-2xl font-black">這個加入代碼不正確，請重新掃老師的 QR code。</p></Shell>;
  const stale = state && Date.now() - lastSeen > 8000;
  if (status === "error") return <Shell><p className="text-2xl font-black">連不上搶答房間</p><p className="mt-2 text-muted">請確認平板有連上網路，再重新整理這一頁。</p></Shell>;
  if (!state) return <Shell><p className="text-2xl font-black">{status === "online" ? "等老師打開搶答器……" : "連線中……"}</p><p className="mt-2 text-muted">房間代碼 {upper}</p></Shell>;

  if (seat === null || !state.seats.includes(seat)) {
    return (
      <Shell>
        <p className="mb-4 text-2xl font-black">點你的座號</p>
        <div className="grid grid-cols-5 gap-3 sm:grid-cols-6">
          {state.seats.map((n) => <button key={n} type="button" className="rounded-2xl border-2 border-line bg-sheet py-4 text-3xl font-black tabular-nums active:scale-95" onClick={() => choose(n)}>{pad2(n)}</button>)}
        </div>
      </Shell>
    );
  }

  const myKey = keyOf(state.who, seat, state.groupOf);
  const rank = myKey ? state.order.indexOf(myKey) : -1;
  const foul = myKey ? state.fouls.includes(myKey) : false;
  const winner = state.order[0];
  const winnerLabel = winner ? (winner.startsWith("g") ? GROUP_LABEL(Number(winner.slice(1))) : `${pad2(Number(winner.slice(1)))} 號`) : "";
  const canPress = (state.phase === "ready" || state.phase === "go") && pressedRound !== state.round && !foul && rank < 0;
  const onPress = () => {
    if (!canPress) return;
    setPressedRound(state.round); press(state.round);
    if (state.phase === "ready") buzz(); else tick(true);
    try { navigator.vibrate?.(60); } catch { /* */ }
  };

  const msg = foul ? "太早按了，這題犯規" : rank === 0 ? "🎉 你搶到了！" : rank > 0 ? `你是第 ${rank + 1} 個` : winner ? `${winnerLabel}搶到了` :
    state.phase === "idle" ? "等老師按開始" : state.phase === "ready" ? "準備……（還不能按）" : pressedRound === state.round ? "送出了！" : "搶！";
  const color = foul ? "bg-paper text-muted" : rank === 0 ? "bg-sage text-white" : state.phase === "go" && canPress ? "bg-rose" : state.phase === "ready" ? "bg-gold-soft" : "bg-sage-soft";

  return (
    <div className="flex min-h-dvh select-none flex-col bg-paper p-4" style={{ touchAction: "manipulation" }}>
      <div className="flex items-center justify-between text-lg font-black">
        <span className="flex items-center gap-2"><BuzzerIcon size={28} />{pad2(seat)} 號{state.who === "group" && state.groupOf[seat] ? `・${GROUP_LABEL(state.groupOf[seat])}` : ""}</span>
        <span className={`text-sm ${stale || status !== "online" ? "text-rose-ink" : "text-muted"}`}>{stale || status !== "online" ? "連線不穩…" : "已連線"}</span>
      </div>
      <p className="mt-3 text-center text-3xl font-black" aria-live="assertive">{msg}</p>
      <button type="button" onPointerDown={(e) => { e.preventDefault(); onPress(); }} disabled={!canPress}
        className={`mx-auto mt-6 aspect-square w-full max-w-[min(80vw,60vh)] rounded-full border-8 border-ink/70 text-6xl font-black shadow-xl transition active:scale-95 disabled:opacity-90 ${color}`}>
        {rank === 0 ? "第 1！" : canPress ? "按！" : "•"}
      </button>
      <button type="button" className="mx-auto mt-6 text-sm font-bold text-muted underline" onClick={() => choose(null)}>不是 {pad2(seat)} 號？重新選座號</button>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center p-6 text-center">
      <div className="mb-6 flex items-center justify-center gap-2 text-xl font-black"><BuzzerIcon size={36} />MuMu 搶答器</div>
      {children}
    </div>
  );
}
