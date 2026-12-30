import { useEffect, useMemo, useState } from "react";
import { MiniParty } from "./MiniIcons";
import { useParams } from "react-router-dom";
import { GROUP_LABEL, pad2 } from "./logic/tools";
import { deviceId, useHello, useRoomGuest, validCode } from "./roomApi";
import { IDEA_LIMIT, type BuzzRoomState, type CloudRoomState } from "./roomTypes";
import { BEEP_MS, buzz, chime, fanfare, tick, unlock } from "./sound";
import { BuzzerIcon, CloudIcon } from "./ToolIcons";

type Guest = ReturnType<typeof useRoomGuest>;

/**
 * 學生平板的加入頁（掃老師的 QR code 進來，不用登入）：先選自己的座號，再依老師開的房間搶答或回答。
 * 這一頁只看得到座號、組別號碼與老師出的題目，看不到任何姓名或班級資料。
 */
export function JoinPage() {
  const { code = "" } = useParams();
  const upper = code.toUpperCase();
  const device = useMemo(deviceId, []);
  // 搶答房間一直讀快一點（大家要同時看到「準備」才公平）；討論雲只有收集答案時讀快，其他時候放慢省流量
  const guest = useRoomGuest<BuzzRoomState & CloudRoomState>(upper, (st) => typeof (st as Partial<BuzzRoomState>).who === "string" || (st as Partial<CloudRoomState>).open === true);
  const seatKey = `mumu.room.seat.${upper}`;
  const [seat, setSeat] = useState<number | null>(() => { try { const v = Number(sessionStorage.getItem(seatKey)); return v > 0 ? v : null; } catch { return null; } });
  const room = guest.room;
  const seats = room?.state.seats ?? [];
  const names = room?.state.names ?? {};
  const seatOk = seat !== null && seats.includes(seat);
  useHello(guest.submit, device, seatOk ? seat : null, !!room);
  const choose = (n: number | null) => { unlock(); setSeat(n); try { if (n) sessionStorage.setItem(seatKey, String(n)); else sessionStorage.removeItem(seatKey); } catch { /* */ } };

  if (!validCode(upper)) return <Shell><Big>這個加入代碼不正確，請重新掃老師的 QR code。</Big></Shell>;
  if (room === undefined) return <Shell><Big>{guest.offline ? "連不上網路，請確認平板有連上網路" : "連線中……"}</Big></Shell>;
  if (room === null) return <Shell><Big>這個房間已經關閉，或代碼不正確</Big><p className="mt-2 text-muted">請重新掃老師畫面上的 QR code。</p></Shell>;

  if (!seatOk) {
    return (
      <Shell icon={room.kind}>
        <Big>點你的座號</Big>
        <div className="mt-4 grid grid-cols-5 gap-3 sm:grid-cols-6">
          {seats.map((n) => (
            <button key={n} type="button" className="flex min-h-20 flex-col items-center justify-center rounded-2xl border-2 border-line bg-sheet px-1 py-3 active:scale-95" onClick={() => choose(n)}>
              <span className="text-3xl font-black tabular-nums">{pad2(n)}</span>
              {names[n] && <span className="max-w-full truncate text-base font-bold text-muted">{names[n]}</span>}
            </button>
          ))}
        </div>
      </Shell>
    );
  }
  const header = (
    <div className="flex items-center justify-between text-lg font-black">
      <span className="flex items-center gap-2">{room.kind === "buzz" ? <BuzzerIcon size={28} /> : <CloudIcon size={28} />}{pad2(seat!)} 號{names[seat!] ? ` ${names[seat!]}` : ""}
        {room.kind === "buzz" && room.state.who === "group" && room.state.groupOf[seat!] ? `・${GROUP_LABEL(room.state.groupOf[seat!])}` : ""}</span>
      <span className={`text-sm ${guest.offline ? "text-rose-ink" : "text-muted"}`}>{guest.offline ? "連線不穩…" : "已連線"}</span>
    </div>
  );
  return (
    <div className="flex min-h-dvh select-none flex-col bg-paper p-4" style={{ touchAction: "manipulation" }}>
      {header}
      {room.kind === "buzz" ? <BuzzGuest guest={guest} state={room.state} seat={seat!} device={device} /> : <CloudGuest guest={guest} state={room.state} seat={seat!} device={device} />}
      {/* 12/28 老師指定文字 */}
      <p className="mx-auto mt-6 max-w-md text-center text-base font-bold text-muted">
        這是{pad2(seat!)}號{names[seat!] ?? ""}的帳號。你不是本人，請
        <button type="button" className="mx-1 font-black text-rose-ink underline" onClick={() => choose(null)}>按這裡登出重選</button>。
      </p>
    </div>
  );
}

function BuzzGuest({ guest, state, seat, device }: { guest: Guest; state: BuzzRoomState; seat: number; device: string }) {
  const [, setTick] = useState(0);
  const [pressedRound, setPressedRound] = useState(-1);
  const [wonRound, setWonRound] = useState(-1);
  // 等待開始時每 0.1 秒看一下時間，到了就顯示「搶！」
  useEffect(() => { if (state.phase !== "ready") return; const id = window.setInterval(() => setTick((t) => t + 1), 100); return () => window.clearInterval(id); }, [state.phase, state.round]);
  const go = state.phase === "ready" && !!state.go_at && guest.serverNow() >= state.go_at;
  // 老師 iPad「逼、逼、逼」倒數時，平板上同步顯示 3、2、1
  const left = state.phase === "ready" && state.go_at ? state.go_at - guest.serverNow() : 0;
  const digit = left <= 0 ? null : left > 1000 + BEEP_MS ? 3 : left > BEEP_MS ? 2 : 1;
  const myKey = state.who === "group" ? (state.groupOf[seat] ? `g${state.groupOf[seat]}` : null) : `n${seat}`;
  const rank = myKey ? state.order.indexOf(myKey) : -1;
  const foul = myKey ? state.fouls.includes(myKey) : false;
  const winner = state.order[0];
  const winnerLabel = winner ? (winner.startsWith("g") ? GROUP_LABEL(Number(winner.slice(1))) : `${pad2(Number(winner.slice(1)))} 號`) : "";
  useEffect(() => { if (rank === 0 && pressedRound === state.round && wonRound !== state.round) { setWonRound(state.round); fanfare(); } }, [rank, pressedRound, state.round, wonRound]);
  const canPress = state.phase === "ready" && pressedRound !== state.round && !foul && rank < 0;
  const onPress = () => {
    if (!canPress) return;
    unlock(); setPressedRound(state.round);
    void guest.submit({ device, seat, kind: "press", round: state.round });
    if (!go) buzz(); else tick(true);
    try { navigator.vibrate?.(60); } catch { /* */ }
  };
  const msg = foul ? "太早按了，這題犯規" : rank === 0 ? "你搶到了！" : rank > 0 ? `你是第 ${rank + 1} 個` : winner ? `${winnerLabel}搶到了` :
    state.phase === "idle" ? "等老師按開始" : !go ? (digit ? `${digit}……（還不能按）` : "準備……（還不能按）") : pressedRound === state.round ? "送出了！" : "搶！";
  const color = foul ? "bg-paper text-muted" : rank === 0 ? "bg-sage text-white" : go && canPress ? "bg-rose" : state.phase === "ready" ? "bg-gold-soft" : "bg-sage-soft";
  return (
    <>
      <p className="mt-3 flex items-center justify-center gap-2 text-center text-3xl font-black" aria-live="assertive">{rank === 0 && !foul && <MiniParty size={40} />}{msg}</p>
      <button type="button" onPointerDown={(e) => { e.preventDefault(); onPress(); }} disabled={!canPress}
        className={`mx-auto mt-6 aspect-square w-full max-w-[min(80vw,58vh)] rounded-full border-8 border-ink/70 text-6xl font-black shadow-xl transition active:scale-95 disabled:opacity-90 ${color}`}>
        {rank === 0 ? "第 1！" : !go && digit && canPress ? digit : canPress ? "按！" : "•"}
      </button>
    </>
  );
}

function CloudGuest({ guest, state, seat, device }: { guest: Guest; state: CloudRoomState; seat: number; device: string }) {
  const [text, setText] = useState("");
  const [sent, setSent] = useState<{ round: number; items: string[]; vote: number | null }>({ round: -1, items: [], vote: null });
  const [err, setErr] = useState("");
  const mine = sent.round === state.round ? sent : { round: state.round, items: [], vote: null };
  const send = async (kind: "vote" | "answer" | "idea", body: string) => {
    unlock(); setErr("");
    const r = await guest.submit({ device, seat, kind, round: state.round, body });
    if (!r.ok) { setErr(r.reason === "slow" ? "太快了，等一下再送" : r.reason === "closed" ? "房間已關閉" : "沒有送出，請再按一次"); return false; }
    chime(); return true;
  };
  if (!state.open) return <div className="mt-10 text-center"><Big>{state.round === 0 ? "等老師出題……" : "老師已經停止收集，請看大螢幕"}</Big>{state.question && <p className="mt-4 text-2xl font-bold">{state.question}</p>}</div>;
  return (
    <div className="mx-auto mt-4 w-full max-w-2xl">
      {state.question && <p className="mb-4 text-center text-3xl font-black">{state.question}</p>}
      {state.mode === "vote" && (
        <div className="grid gap-3">
          {state.options.map((o, i) => (
            <button key={i} type="button" onClick={async () => { if (await send("vote", String(i))) setSent({ ...mine, round: state.round, vote: i }); }}
              className={`rounded-2xl border-4 px-5 py-5 text-left text-2xl font-black active:scale-[.98] ${mine.vote === i ? "border-sage bg-sage text-white" : "border-line bg-sheet"}`}>
              {String.fromCharCode(65 + i)}．{o}{mine.vote === i ? "　✓" : ""}
            </button>
          ))}
          <p className="text-center text-muted">{mine.vote === null ? "點一個選項投票" : "已投票，可以改選"}</p>
        </div>
      )}
      {state.mode !== "vote" && (
        (state.mode === "answer" && mine.items.length > 0) || (state.mode === "idea" && mine.items.length >= IDEA_LIMIT) ? (
          <div className="text-center"><Big>{state.mode === "answer" ? "已送出答案！" : `已送出 ${IDEA_LIMIT} 個想法`}</Big><ul className="mt-3 space-y-1 text-xl">{mine.items.map((x, i) => <li key={i}>「{x}」</li>)}</ul></div>
        ) : (
          <form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); const b = text.trim(); if (!b) return; if (await send(state.mode === "answer" ? "answer" : "idea", b)) { setSent({ ...mine, round: state.round, items: [...mine.items, b] }); setText(""); } }}>
            <textarea className="input min-h-28 text-2xl" maxLength={60} value={text} onChange={(e) => setText(e.target.value)} placeholder={state.mode === "answer" ? "輸入你的答案" : "輸入你的想法"} />
            <button type="submit" className="btn-primary py-4! text-2xl" disabled={!text.trim()}>送出</button>
            <p className="text-center text-muted">{state.mode === "answer" ? "答案只能送一次，越快送出排越前面" : `可以送 ${IDEA_LIMIT} 個想法（已送 ${mine.items.length} 個）`}</p>
            {mine.items.length > 0 && <ul className="text-center text-lg text-muted">{mine.items.map((x, i) => <li key={i}>已送出：「{x}」</li>)}</ul>}
          </form>
        )
      )}
      {err && <p className="mt-2 text-center font-bold text-rose-ink">{err}</p>}
    </div>
  );
}

const Big = ({ children }: { children: React.ReactNode }) => <p className="text-2xl font-black">{children}</p>;
function Shell({ children, icon }: { children: React.ReactNode; icon?: "buzz" | "cloud" }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center p-6 text-center">
      <div className="mb-6 flex items-center justify-center gap-2 text-xl font-black">{icon === "cloud" ? <CloudIcon size={36} /> : <BuzzerIcon size={36} />}MuMu 課堂互動</div>
      {children}
    </div>
  );
}
