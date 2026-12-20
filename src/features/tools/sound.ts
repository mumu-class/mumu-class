import { useEffect, useState } from "react";

/**
 * 課堂工具箱的音效（老師需求：要有聲音，但可以手動開關）。全部用 Web Audio 即時合成，不下載音檔。
 * iPad Safari 要在使用者點擊後才能出聲，所以每次按鈕操作都會先呼叫 unlock()。
 */
const KEY = "mumu.tools.sound";
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const listeners = new Set<(on: boolean) => void>();

export function soundOn(): boolean {
  try { return localStorage.getItem(KEY) !== "off"; } catch { return true; }
}
export function setSoundOn(on: boolean) {
  try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* 私密瀏覽 */ }
  listeners.forEach((f) => f(on));
}
export function useSoundOn(): [boolean, (on: boolean) => void] {
  const [on, set] = useState(soundOn);
  useEffect(() => { listeners.add(set); return () => { listeners.delete(set); }; }, []);
  return [on, (v: boolean) => { setSoundOn(v); if (v) { unlock(); chime(); } }];
}

export function unlock(): AudioContext | null {
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      master = ctx.createGain(); master.gain.value = 0.9;
      master.connect(comp); comp.connect(ctx.destination);
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch { return null; }
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = "triangle", vol = 0.5, slideTo?: number) {
  const c = unlock(); if (!c || !master || !soundOn()) return;
  const t = c.currentTime + start;
  const o = c.createOscillator(); const g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}

function noise(start: number, dur: number, vol = 0.6, lowpass = 900) {
  const c = unlock(); if (!c || !master || !soundOn()) return;
  const t = c.currentTime + start;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const src = c.createBufferSource(); src.buffer = buf;
  const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = lowpass;
  const g = c.createGain(); g.gain.value = vol;
  src.connect(f); f.connect(g); g.connect(master); src.start(t);
}

/** 短促的滴答（倒數最後幾秒、轉盤經過） */
export const tick = (hi = false) => tone(hi ? 1320 : 990, 0, 0.06, "square", 0.18);
/** 輕快的叮 */
export const chime = () => { tone(1047, 0, 0.35, "sine", 0.45); tone(1568, 0.08, 0.45, "sine", 0.3); };
/** 抽中、搶答成功：上揚的小號角 */
export const fanfare = () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.32, "triangle", 0.5)); tone(1047, 0.4, 0.6, "triangle", 0.45); };
/** 犯規、錯誤 */
export const buzz = () => tone(180, 0, 0.45, "sawtooth", 0.35, 120);
/** 炸彈倒數結束：爆炸 */
export const boom = () => { noise(0, 1.2, 0.9, 700); tone(90, 0, 0.8, "sine", 0.7, 40); };
/** 沙漏倒數結束：溫和的三聲鈴 */
export const softBell = () => [0, 0.5, 1].forEach((s) => { tone(880, s, 0.9, "sine", 0.4); tone(1320, s, 0.7, "sine", 0.15); });
/** 開花倒數結束：緩和的上行琶音 */
export const bloom = () => [523, 659, 784, 988, 1175, 1568].forEach((f, i) => tone(f, i * 0.12, 1.1, "sine", 0.3));
/** 太吵提醒 */
export const shh = () => { noise(0, 0.9, 0.35, 5000); };
/** 鼓聲（抽籤進行中） */
export const drum = () => { tone(140, 0, 0.12, "sine", 0.6, 70); noise(0, 0.05, 0.25, 2000); };
/** 搶答倒數的「逼」（3、2、1 各一聲；最後一聲高一點） */
export const BEEP_MS = 250;
export const beep = (last = false) => tone(last ? 1175 : 880, 0, BEEP_MS / 1000, "square", 0.32);
