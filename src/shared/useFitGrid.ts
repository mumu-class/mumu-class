import { useLayoutEffect, useState } from "react";

/**
 * 正方形格子自動縮放（12/23 老師回饋：作業小管家不用往下滑就看得到全班）。
 * 依容器寬度和「容器頂端到視窗底部（扣掉 reserve）」的高度，找出放得下 n 格的最大正方形。
 */
export function useFitGrid(n: number, { gap = 8, min = 52, max = 120, reserve = 72 } = {}) {
  const [el, ref] = useState<HTMLDivElement | null>(null);
  const [fit, setFit] = useState({ cols: 8, size: max });
  useLayoutEffect(() => {
    if (!el || n === 0) return;
    const calc = () => {
      const w = el.clientWidth;
      const top = el.getBoundingClientRect().top + window.scrollY;
      const h = Math.max(window.innerHeight - top - reserve, min * 2);
      let best = { cols: Math.max(1, Math.floor((w + gap) / (min + gap))), size: min };
      for (let s = max; s >= min; s -= 2) {
        const cols = Math.max(1, Math.floor((w + gap) / (s + gap)));
        const rows = Math.ceil(n / cols);
        if (rows * (s + gap) - gap <= h) { best = { cols, size: s }; break; }
      }
      // 欄數決定後，格子盡量撐滿寬度，但高度仍要放得下
      const rows = Math.ceil(n / best.cols);
      const size = Math.max(min, Math.min(max, Math.floor((w - gap * (best.cols - 1)) / best.cols), Math.floor((h + gap) / rows) - gap));
      setFit((f) => (f.cols === best.cols && f.size === size ? f : { cols: best.cols, size }));
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(el);
    window.addEventListener("resize", calc);
    return () => { ro.disconnect(); window.removeEventListener("resize", calc); };
  }, [el, n, gap, min, max, reserve]);
  return { ref, cols: fit.cols, size: fit.size, gap };
}
