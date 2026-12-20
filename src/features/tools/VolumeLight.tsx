import { useEffect, useRef, useState } from "react";
import { C, INK } from "../../shared/NavIcons";
import { levelLight, rmsToLevel, type Light } from "./logic/tools";
import { shh, unlock } from "./sound";
import { ToolFrame } from "./ToolFrame";
import { VolumeLightIcon } from "./ToolIcons";

const KEY = "mumu.tools.volume";
function load() {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "{}"); return { yellow: Number(v.yellow) || 55, red: Number(v.red) || 70, gain: Number(v.gain) || 3 }; } catch { return { yellow: 55, red: 70, gain: 3 }; }
}

/**
 * 音量紅綠燈：用 iPad 麥克風偵測教室音量，太吵亮紅燈（連續 1 秒才算，避免一聲咳嗽就亮）。
 * 聲音只在這台 iPad 上即時計算，不錄音、不上傳。
 */
export function VolumeLight() {
  const init = load();
  const [yellowAt, setYellow] = useState(init.yellow);
  const [redAt, setRed] = useState(init.red);
  // 靈敏度（老師回饋：iPad 收到的聲音偏小）：把收到的音量放大幾倍再判斷
  const [gain, setGain] = useState(init.gain);
  const [silent, setSilent] = useState(false);
  const [level, setLevel] = useState(0);
  const [light, setLight] = useState<Light>("green");
  const [on, setOn] = useState(false);
  const [error, setError] = useState("");
  const [redCount, setRedCount] = useState(0);
  const stop = useRef<() => void>(() => {}) as React.MutableRefObject<() => void> & { running?: boolean };
  const th = useRef({ yellowAt, redAt, gain });
  th.current = { yellowAt, redAt, gain };
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify({ yellow: yellowAt, red: redAt, gain })); } catch { /* */ } }, [yellowAt, redAt, gain]);
  useEffect(() => () => stop.current(), []);
  // 切到其他 App（例如電子書）時 iPad 會關掉麥克風；回來時自動重新開始偵測（不行的話請老師再按一次）
  const wanted = useRef(false);
  useEffect(() => {
    const f = () => { if (!document.hidden && wanted.current && !stop.running) void start(true); };
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const start = async (auto = false) => {
    setError(""); wanted.current = true;
    const ctx = unlock();
    if (!ctx || !navigator.mediaDevices?.getUserMedia) { setError("這台裝置的瀏覽器不支援麥克風偵測。"); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      // iPad 的 Safari：取得麥克風後要再喚醒一次音訊，而且分析器要接到輸出（音量 0）才會一直收到聲音
      if (ctx.state !== "running") await ctx.resume().catch(() => {});
      const src = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser(); an.fftSize = 2048; src.connect(an);
      const mute = ctx.createGain(); mute.gain.value = 0; an.connect(mute); mute.connect(ctx.destination);
      const buf = new Float32Array(an.fftSize);
      let smooth = 0, raf = 0, aboveSince = 0, lastShh = 0, lastLight: Light = "green", heardAt = performance.now(), quiet = false;
      const loop = () => {
        an.getFloatTimeDomainData(buf);
        let sum = 0; for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        const rms = Math.sqrt(sum / buf.length);
        // 5 秒都完全沒收到聲音：多半是麥克風沒有真的打開，提示老師
        if (rms > 0.0005) heardAt = performance.now();
        const q = performance.now() - heardAt > 5000;
        if (q !== quiet) { quiet = q; setSilent(q); }
        const lv = rmsToLevel(Math.min(1, rms * th.current.gain));
        smooth = smooth * 0.85 + lv * 0.15;
        const v = Math.round(smooth);
        setLevel(v);
        const now = performance.now();
        let l = levelLight(v, th.current.yellowAt, th.current.redAt);
        if (l === "red") { if (!aboveSince) aboveSince = now; if (now - aboveSince < 1000) l = "yellow"; } else aboveSince = 0;
        if (l !== lastLight) {
          if (l === "red") { setRedCount((c) => c + 1); if (now - lastShh > 6000) { shh(); lastShh = now; } }
          lastLight = l; setLight(l);
        }
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
      const end = () => { cancelAnimationFrame(raf); stream.getTracks().forEach((t) => t.stop()); src.disconnect(); an.disconnect(); mute.disconnect(); stop.running = false; setOn(false); setLevel(0); setLight("green"); setSilent(false); };
      stop.current = () => { wanted.current = false; end(); };
      // 系統把麥克風關掉時（切到其他 App），停止畫面更新，回來再自動開
      stream.getTracks().forEach((t) => { t.onended = end; });
      stop.running = true;
      setOn(true);
    } catch {
      if (auto) { setError("切換畫面時偵測暫停了，請按「開始偵測」繼續。"); return; }
      setError("沒有取得麥克風權限。請在 iPad 的「設定 → Safari → 麥克風」允許，或在網址列左邊的「大小」選單允許麥克風。");
    }
  };

  const words = { green: "很好！保持安靜", yellow: "有點大聲囉", red: "太吵了！" };
  return (
    <ToolFrame title="音量紅綠燈" icon={<VolumeLightIcon size={34} />}>
      <div className="grid flex-1 items-center gap-6 @4xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="mx-auto h-full max-h-[70vh] w-full max-w-[300px]">
          <svg viewBox="0 0 120 300" className="h-full w-full" role="img" aria-label={`目前是${light === "red" ? "紅燈" : light === "yellow" ? "黃燈" : "綠燈"}`}>
            <rect x={10} y={6} width={100} height={288} rx={34} fill={C.cream} stroke={INK} strokeWidth={4} />
            {(["red", "yellow", "green"] as Light[]).map((l, i) => {
              const lit = on && light === l;
              const fill = { red: lit ? "#e0786a" : C.roseSoft, yellow: lit ? "#f0c35a" : C.goldSoft, green: lit ? "#7fb07a" : C.sageSoft }[l];
              return (
                <g key={l}>
                  {lit && <circle cx={60} cy={58 + i * 92} r={44} fill={fill} opacity={0.35} className="tool-flicker" />}
                  <circle cx={60} cy={58 + i * 92} r={36} fill={fill} stroke={INK} strokeWidth={3.5} />
                  {lit && <g transform={`translate(60 ${58 + i * 92})`} stroke={INK} strokeWidth={3} fill="none" strokeLinecap="round">
                    <circle cx={-10} cy={-4} r={3.4} fill={INK} stroke="none" /><circle cx={10} cy={-4} r={3.4} fill={INK} stroke="none" />
                    {l === "red" ? <ellipse cx={0} cy={11} rx={6} ry={7} fill={C.cream} /> : l === "yellow" ? <path d="M-8 10 H8" /> : <path d="M-9 8 Q0 17 9 8" />}
                  </g>}
                </g>
              );
            })}
          </svg>
        </div>
        <div className="flex flex-col items-center gap-5">
          <div className={`text-center font-black ${light === "red" && on ? "text-rose-ink" : "text-ink"}`} style={{ fontSize: "clamp(36px, 6.0cqi, 76px)" }}>{on ? words[light] : "按開始偵測"}</div>
          <div className="w-full max-w-xl">
            <div className="relative h-8 overflow-hidden rounded-full border-2 border-line bg-paper" aria-label={`音量 ${level}`}>
              <div className="h-full transition-[width] duration-100" style={{ width: `${level}%`, background: light === "red" ? "#e0786a" : light === "yellow" ? "#f0c35a" : "#7fb07a" }} />
              <div className="absolute inset-y-0 border-l-4 border-dashed border-gold-ink/60" style={{ left: `${yellowAt}%` }} />
              <div className="absolute inset-y-0 border-l-4 border-dashed border-rose-ink/70" style={{ left: `${redAt}%` }} />
            </div>
            <div className="mt-1 flex justify-between text-sm font-bold text-muted"><span>音量 {level}</span><span>今天亮紅燈 {redCount} 次</span></div>
          </div>
          {on ? <button type="button" className="btn px-10! py-4! text-2xl" onClick={() => stop.current()}>停止偵測</button>
            : <button type="button" className="btn-primary px-12! py-4! text-2xl" onClick={() => void start(false)}>開始偵測</button>}
          {error && <p className="max-w-xl text-center font-bold text-rose-ink">{error}</p>}
          {on && silent && <p className="max-w-xl text-center font-bold text-rose-ink">麥克風好像沒有收到聲音。請按「停止偵測」再按「開始偵測」；如果還是不行，請到 iPad「設定 → Safari → 麥克風」確認是「允許」。</p>}
          <div className="card grid w-full max-w-xl gap-3 p-4">
            <label className="grid gap-1 font-bold">黃燈：音量超過 {yellowAt}
              <input type="range" min={10} max={95} value={yellowAt} onChange={(e) => { const v = Number(e.target.value); setYellow(v); if (v >= redAt) setRed(Math.min(100, v + 5)); }} className="accent-[#c08a57]" />
            </label>
            <label className="grid gap-1 font-bold">紅燈：音量超過 {redAt}（持續 1 秒）
              <input type="range" min={15} max={100} value={redAt} onChange={(e) => { const v = Number(e.target.value); setRed(v); if (v <= yellowAt) setYellow(Math.max(5, v - 5)); }} className="accent-[#94483f]" />
            </label>
            <label className="grid gap-1 font-bold">靈敏度：放大 {gain} 倍（音量條動得太少就調高）
              <input type="range" min={1} max={10} value={gain} onChange={(e) => setGain(Number(e.target.value))} className="accent-[#5f7a5c]" />
            </label>
            <p className="text-sm text-muted">聲音只在這台 iPad 上即時計算，不會錄音或上傳。每間教室不同，先讓全班安靜、再正常討論，看音量條調整兩條線。</p>
          </div>
        </div>
      </div>
    </ToolFrame>
  );
}
