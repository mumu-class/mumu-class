/**
 * 看板上「要補」的簡短名稱（老師回饋 2026-12-22：「國習訂正」寫「國習」就好）：
 * 用作業清單的項目名稱比對，名稱裡含有的最長項目名稱（至少 2 個字）；比對不到就用原本的名稱。
 */
export function shortLabel(label: string, itemNames: string[]): string {
  const hit = itemNames.map((n) => n.trim()).filter((n) => n.length >= 2 && label.includes(n)).sort((a, b) => b.length - a.length)[0];
  return hit ?? label.trim();
}

/** 要補的項目：只列還有人沒完成的，同名的只寫一次 */
export function oweList(options: { label: string; missing: number; short?: string }[]): { label: string; missing: number }[] {
  const seen = new Set<string>();
  const out: { label: string; missing: number }[] = [];
  for (const o of options) {
    if (o.missing <= 0) continue;
    const l = o.short ?? o.label;
    if (seen.has(l)) continue;
    seen.add(l); out.push({ label: l, missing: o.missing });
  }
  return out;
}
