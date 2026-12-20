import { useMemo } from "react";
import qrcode from "qrcode-generator";

/** 在畫面上畫 QR code（不連外部服務） */
export function QrCode({ text, size }: { text: string; size: number }) {
  const path = useMemo(() => {
    const q = qrcode(0, "M"); q.addData(text); q.make();
    const n = q.getModuleCount();
    let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    return { d, n };
  }, [text]);
  return (
    <svg viewBox={`-2 -2 ${path.n + 4} ${path.n + 4}`} width={size} height={size} className="shrink-0 rounded-xl bg-white" role="img" aria-label="加入用的 QR code" shapeRendering="crispEdges">
      <path d={path.d} fill="#2f332f" />
    </svg>
  );
}
