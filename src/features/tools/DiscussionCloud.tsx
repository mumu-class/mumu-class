import { useEffect, useState } from "react";
import { MiniBolt, MiniCloud, MiniVote } from "./MiniIcons";
import { useClassData } from "../../lib/classData";
import { answerList, ideaClouds, pad2, voteCounts } from "./logic/tools";
import { chime, unlock } from "./sound";
import { Segmented, ToolFrame } from "./ToolFrame";
import { CloudIcon } from "./ToolIcons";
import { useToolsClass } from "./useToolsClass";
import { onlineSeats, useRoomHost } from "./roomApi";
import type { CloudMode, CloudRoomState } from "./roomTypes";
import { JoinPanel } from "./Buzzer";
import { usePersisted } from "./usePersisted";

const BAR = ["#e6aea4", "#e8c47e", "#a9c0a4", "#b4c8cc", "#d8b4c8", "#c9b79c"];
const CLOUD_BG = ["bg-[#e3ecec]", "bg-rose", "bg-gold-soft", "bg-sage-soft", "bg-[#efe6f2]", "bg-late-soft"];
const hash = (s: string) => { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); };

/**
 * 討論雲（2026-12-20 老師需求）：學生用平板掃 QR code 加入。
 * - 投票：選項老師自己寫
 * - 答題（依速度）：學生輸入答案，依送出先後排序
 * - 集思廣益：想法像雲朵一樣散開，相似的想法聚成一朵、人越多雲越大
 */
export function DiscussionCloud() {
  const { cls } = useClassData();
  const data = useToolsClass();
  const [fast, setFast] = useState(false);
  const host = useRoomHost<CloudRoomState>(cls.id, "cloud", true, fast);
  const present = data.pool.filter((s) => !data.todayLeave.has(s.id));
  const seats = present.map((s) => s.student_no);
  const names = Object.fromEntries(seats.filter((n) => data.seatNames[n]).map((n) => [n, data.seatNames[n]]));
  const nameOf = new Map(data.pool.map((s) => [s.student_no, s.name_zh]));
  const st = host.room?.state;
  // 題目草稿、隱藏的答案、顯示姓名都會記住；學生的回應存在資料庫，切到其他畫面再回來會自動補讀
  const [mode, setMode] = usePersisted<CloudMode>("mumu.tools.cloud.mode", "vote");
  const [question, setQuestion] = usePersisted("mumu.tools.cloud.question", "");
  const [options, setOptions] = usePersisted<string[]>("mumu.tools.cloud.options", ["", ""]);
  const [showNames, setShowNames] = usePersisted("mumu.tools.cloud.names", true, "local");
  const [hiddenList, setHiddenList] = usePersisted<number[]>(`mumu.tools.cloud.hidden.${host.room?.id ?? "none"}`, [], "local");
  const hidden = new Set(hiddenList);
  const setHidden = (f: (h: Set<number>) => Set<number>) => setHiddenList([...f(hidden)]);
  // 重置：清掉題目、選項和畫面上的結果（學生的回應仍留在這一輪的紀錄裡，不刪除），回到還沒開始的樣子
  const [clearedRound, setClearedRound] = usePersisted<number>(`mumu.tools.cloud.cleared.${host.room?.id ?? "none"}`, -1, "local");
  const [askReset, setAskReset] = useState(false);
  const [, setClock] = useState(0);
  useEffect(() => { const id = window.setInterval(() => setClock((c) => c + 1), 2000); return () => window.clearInterval(id); }, []);
  useEffect(() => {
    if (host.canOpen) void host.open({ mode: "vote", round: 0, open: false, question: "", options: [], seats, names });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host.canOpen]);
  // 換 iPad 接上已經開著的房間時，把題目帶回來
  useEffect(() => {
    if (!st) return;
    setMode(st.mode); if (st.question) setQuestion(st.question); if (st.options.length) setOptions(st.options);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host.room?.id]);

  const round = st?.round ?? 0;
  const fresh = round === 0 || round === clearedRound;
  const collecting = !!st?.open;
  useEffect(() => setFast(collecting), [collecting]);
  const cleanOptions = options.map((o) => o.trim()).filter(Boolean);
  const canStart = !!host.room && (mode !== "vote" || cleanOptions.length >= 2);
  const startCollect = async () => {
    if (!host.room) return;
    unlock(); chime(); setHiddenList([]);
    await host.setState({ mode, round: round + 1, open: true, question: question.trim(), options: mode === "vote" ? cleanOptions : [], seats, names }, 0);
  };
  const stopCollect = async () => { if (st) await host.setState({ ...st, open: false }); };
  const reset = async () => {
    setAskReset(false); setQuestion(""); setOptions(["", ""]); setHiddenList([]);
    if (st) { await host.setState({ ...st, round: round + 1, open: false, question: "", options: [] }); setClearedRound(round + 1); }
  };
  const label = (seat: number) => `${pad2(seat)}${showNames && nameOf.get(seat) ? ` ${nameOf.get(seat)}` : ""}`;
  const online = onlineSeats(host.events, host.serverNow());
  const rMode = st && st.round > 0 ? st.mode : mode;

  return (
    <ToolFrame title="討論雲" icon={<CloudIcon size={34} />}
      actions={<>
        <button type="button" className="chip px-3! py-2!" disabled={fresh && !question && !options.some(Boolean)} onClick={() => setAskReset(true)}>重置</button>
        <button type="button" className={`${showNames ? "chip-on" : "chip"} px-3! py-2!`} onClick={() => setShowNames(!showNames)}>{showNames ? "顯示姓名" : "只顯示座號"}</button>
      </>}>
      {askReset && (
        <div className="card mb-3 flex flex-wrap items-center gap-3 border-2 border-rose p-4">
          <p className="flex-1 text-lg font-black">要重置嗎？題目、選項和畫面上的結果會清空，回到還沒開始的樣子（學生不用重新加入）。</p>
          <button type="button" className="btn px-5! py-2! text-lg" onClick={() => setAskReset(false)}>不要</button>
          <button type="button" className="btn-primary bg-rose-ink px-5! py-2! text-lg" onClick={() => void reset()}>確定重置</button>
        </div>
      )}
      <JoinPanel code={host.room?.code} status={host.status} online={online} onRenew={async () => { await host.close(); }} />

      <div className="card mt-3 grid gap-3 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <Segmented label="玩法" value={mode} onChange={(m) => { if (!collecting) setMode(m); }}
            options={[{ value: "vote", label: "投票", icon: <MiniVote /> }, { value: "answer", label: "答題（依速度）", icon: <MiniBolt /> }, { value: "idea", label: "集思廣益", icon: <MiniCloud /> }]} />
          <div className="ml-auto flex gap-2">
            {collecting ? <button type="button" className="btn px-6! py-3! text-xl" onClick={() => void stopCollect()}>停止收集</button>
              : <button type="button" className="btn-primary px-8! py-3! text-xl" disabled={!canStart} onClick={() => void startCollect()}>{!fresh ? "出下一題" : "開始收集"}</button>}
          </div>
        </div>
        {!collecting && (
          <>
            <input className="input text-xl" maxLength={80} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="題目（可以不填，直接口頭說明）" />
            {mode === "vote" && (
              <div className="grid gap-2 @xl:grid-cols-2">
                {options.map((o, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="w-8 text-center text-xl font-black">{String.fromCharCode(65 + i)}</span>
                    <input className="input flex-1 text-lg" maxLength={40} value={o} placeholder={`選項 ${String.fromCharCode(65 + i)}`} onChange={(e) => setOptions((x) => x.map((y, j) => (j === i ? e.target.value : y)))} />
                    {options.length > 2 && <button type="button" className="btn px-3!" aria-label="刪除這個選項" onClick={() => setOptions((x) => x.filter((_, j) => j !== i))}>✕</button>}
                  </div>
                ))}
                {options.length < 6 && <button type="button" className="btn justify-self-start" onClick={() => setOptions((x) => [...x, ""])}>＋ 加一個選項</button>}
              </div>
            )}
          </>
        )}
        {collecting && <p className="text-2xl font-black">{st?.question || (rMode === "vote" ? "請投票" : rMode === "answer" ? "請作答" : "請提出你的想法")}<span className="ml-3 text-base font-bold text-sage">● 收集中</span></p>}
      </div>

      <div className="mt-3 flex-1">
        {fresh ? <p className="card p-8 text-center text-2xl font-bold text-muted">寫好題目（投票要寫選項），按「開始收集」。學生的回應會出現在這裡。</p>
          : rMode === "vote" ? <VoteView events={host.events} round={round} options={st?.options ?? []} />
          : rMode === "answer" ? <AnswerView events={host.events} round={round} startAt={st?.go_at ?? null} label={label} hidden={hidden} onHide={(id) => setHidden((h) => new Set(h).add(id))} />
          : <IdeaView events={host.events} round={round} hidden={hidden} onHide={(id) => setHidden((h) => new Set(h).add(id))} />}
      </div>
    </ToolFrame>
  );
}

type Events = ReturnType<typeof useRoomHost>["events"];

function VoteView({ events, round, options }: { events: Events; round: number; options: string[] }) {
  const { counts, voters } = voteCounts(events, round, options.length);
  const max = Math.max(1, ...counts);
  return (
    <div className="card grid gap-4 p-5">
      <p className="text-xl font-black text-muted">已投票 {voters} 人</p>
      {options.map((o, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,14rem)_1fr_auto] items-center gap-4">
          <span className="truncate text-3xl font-black">{String.fromCharCode(65 + i)}．{o}</span>
          <div className="h-14 overflow-hidden rounded-2xl bg-paper"><div className="h-full rounded-2xl transition-[width] duration-500" style={{ width: `${(counts[i] / max) * 100}%`, background: BAR[i % BAR.length] }} /></div>
          <span className="w-32 text-right text-3xl font-black tabular-nums">{counts[i]}<span className="text-lg text-muted"> 票{voters ? `・${Math.round((counts[i] / voters) * 100)}%` : ""}</span></span>
        </div>
      ))}
    </div>
  );
}

function AnswerView({ events, round, startAt, label, hidden, onHide }: { events: Events; round: number; startAt: number | null; label: (s: number) => string; hidden: Set<number>; onHide: (id: number) => void }) {
  const list = answerList(events, round, startAt).filter((a) => !hidden.has(a.id));
  if (!list.length) return <p className="card p-8 text-center text-2xl font-bold text-muted">等學生送出答案……</p>;
  return (
    <ol className="grid gap-2">
      {list.map((a, i) => (
        <li key={a.id} className={`tool-pop flex items-center gap-4 rounded-2xl border-2 p-3 ${i === 0 ? "border-sage bg-sage-soft" : "border-line bg-sheet"}`}>
          <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-2xl font-black ${i < 3 ? "bg-gold-soft" : "bg-paper"}`}>{i + 1}</span>
          <span className="w-36 shrink-0 text-xl font-black">{label(a.seat)}</span>
          <span className="min-w-0 flex-1 break-words text-3xl font-black">{a.body}</span>
          {a.secs !== null && <span className="shrink-0 text-lg font-bold text-muted tabular-nums">{a.secs.toFixed(1)} 秒</span>}
          <button type="button" className="shrink-0 text-sm font-bold text-muted underline" onClick={() => onHide(a.id)}>隱藏</button>
        </li>
      ))}
    </ol>
  );
}

function IdeaView({ events, round, hidden, onHide }: { events: Events; round: number; hidden: Set<number>; onHide: (id: number) => void }) {
  const ideas = events.filter((e) => e.kind === "idea" && e.round === round && !hidden.has(e.id)).map((e) => ({ id: e.id, body: e.body }));
  const clouds = ideaClouds(ideas);
  if (!clouds.length) return <p className="card p-8 text-center text-2xl font-bold text-muted">等學生送出想法……</p>;
  return (
    <div className="card flex min-h-[50vh] flex-wrap content-center items-center justify-center gap-x-6 gap-y-4 p-6">
      {clouds.map((c) => {
        const n = c.items.length;
        const h = hash(c.label);
        const scale = Math.min(2.4, 1 + 0.3 * (n - 1));
        const variants = [...new Set(c.items.map((x) => x.body.trim()))].filter((v) => v !== c.label).slice(0, 4);
        return (
          <div key={c.items[0].id} className={`tool-pop relative flex flex-col items-center justify-center rounded-[48%_52%_45%_55%/55%_45%_55%_45%] px-6 py-4 text-center shadow-sm ${CLOUD_BG[h % CLOUD_BG.length]}`}
            style={{ transform: `rotate(${(h % 7) - 3}deg) translateY(${(h % 5) * 4 - 8}px)`, minWidth: `${7 + scale * 4}rem` }}>
            <span className="font-black leading-tight" style={{ fontSize: `${1.4 * scale}rem` }}>{c.label}</span>
            {n > 1 && <span className="mt-1 rounded-full bg-white/70 px-2 text-sm font-black">{n} 人</span>}
            {variants.length > 0 && <span className="mt-1 text-sm font-bold text-ink/70">{variants.join("・")}</span>}
            <button type="button" className="absolute -right-1 -top-1 h-6 w-6 rounded-full bg-white/80 text-xs font-black text-muted shadow" aria-label="隱藏這朵雲" onClick={() => c.items.forEach((x) => onHide(x.id))}>✕</button>
          </div>
        );
      })}
    </div>
  );
}
