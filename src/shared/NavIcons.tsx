import type { ReactNode, SVGProps } from "react";

/**
 * 工作台選單的小圖示（老師需求：不要用系統表情符號，要清新可愛、像看板的小太陽）。
 * 全部是手繪風格的 SVG：圓角、柔和的粉彩填色、深灰綠描邊；不依賴字型，各平台看起來一樣。
 */
// 色系跟著工作台主視覺（index.css 的 sage／gold／rose／paper），只是填色略深一點讓小圖示看得清楚
export const INK = "#3f4a3f";
export const C = {
  sage: "#a9c0a4", sageSoft: "#e7efe3", gold: "#e8c47e", goldSoft: "#f5ead2", rose: "#e6aea4", roseSoft: "#f8dfd8",
  blue: "#b4c8cc", blueSoft: "#e3ecec", cream: "#fffdf9",
};

export function Icon({ children, size = 22, title, ...rest }: { children: ReactNode; size?: number; title?: string } & SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={INK} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round"
      aria-hidden={title ? undefined : true} role={title ? "img" : undefined} {...rest}>
      {title && <title>{title}</title>}
      {children}
    </svg>
  );
}

/** 小臉：兩個眼睛加微笑，讓圖示更可愛 */
export const Face = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} stroke={INK} strokeWidth={1.2}>
    <circle cx={-1.6} cy={0} r={0.45} fill={INK} stroke="none" />
    <circle cx={1.6} cy={0} r={0.45} fill={INK} stroke="none" />
    <path d="M-1 1.3 Q0 2.1 1 1.3" />
  </g>
);

export const PencilIcon = (p: { size?: number }) => (
  <Icon {...p}>
    <path d="M15.5 3.8 L20.2 8.5 L9.2 19.5 L4 20 L4.5 14.8 Z" fill={C.gold} />
    <path d="M15.5 3.8 L17.3 2.2 Q18.2 1.5 19.1 2.3 L21.7 4.9 Q22.5 5.8 21.8 6.7 L20.2 8.5 Z" fill={C.rose} />
    <path d="M4.5 14.8 L9.2 19.5" />
    <path d="M4.3 17.3 L6.7 19.7 L4 20 Z" fill={INK} stroke="none" />
    <path d="M13.6 5.7 L18.3 10.4" />
  </Icon>
);

export const CheckIcon = (p: { size?: number }) => (
  <Icon {...p}>
    <rect x={3} y={4} width={16} height={16} rx={5} fill={C.sageSoft} />
    <path d="M7.4 12.2 L10.4 15.2 L16 8.6" stroke="#5f7a5e" strokeWidth={2.2} />
    <path d="M19.8 2.6 L20.4 4 L21.8 4.6 L20.4 5.2 L19.8 6.6 L19.2 5.2 L17.8 4.6 L19.2 4 Z" fill={C.gold} strokeWidth={1} />
  </Icon>
);

export const NoteIcon = (p: { size?: number }) => (
  <Icon {...p}>
    <rect x={5} y={3} width={14} height={18} rx={3} fill={C.blueSoft} />
    <path d="M5 7 H3.5 M5 11 H3.5 M5 15 H3.5 M5 19 H3.5" strokeWidth={1.8} />
    <path d="M12 16.2 C9 14 8.6 12.4 9.6 11.4 C10.5 10.5 11.6 10.9 12 11.7 C12.4 10.9 13.5 10.5 14.4 11.4 C15.4 12.4 15 14 12 16.2 Z" fill={C.rose} strokeWidth={1.2} />
    <path d="M9 7 H15" />
  </Icon>
);

export const CoinIcon = (p: { size?: number }) => (
  <Icon {...p}>
    <circle cx={12} cy={12} r={8.6} fill={C.gold} />
    <circle cx={12} cy={12} r={6.2} fill={C.goldSoft} strokeWidth={1.1} />
    <Face x={12} y={11.4} s={0.95} />
    <circle cx={8.9} cy={13.1} r={0.9} fill={C.rose} stroke="none" />
    <circle cx={15.1} cy={13.1} r={0.9} fill={C.rose} stroke="none" />
    <path d="M17.2 5.6 Q18.6 6.6 19.2 8.2" stroke="#fff" strokeWidth={1.3} />
  </Icon>
);

export const ChairIcon = (p: { size?: number }) => (
  <Icon {...p}>
    <rect x={6} y={2.8} width={12} height={9} rx={3} fill={C.roseSoft} />
    <rect x={4.5} y={11.8} width={15} height={3.6} rx={1.8} fill={C.rose} />
    <path d="M7 15.4 L6 21 M17 15.4 L18 21" strokeWidth={1.8} />
    <Face x={12} y={6.8} s={0.85} />
  </Icon>
);

export const BooksIcon = (p: { size?: number }) => (
  <Icon {...p}>
    <rect x={3.5} y={15.5} width={17} height={4.5} rx={1.4} fill={C.blue} />
    <rect x={5} y={11} width={14} height={4.5} rx={1.4} fill={C.sage} />
    <rect x={4} y={6.5} width={15} height={4.5} rx={1.4} fill={C.rose} />
    <path d="M17 15.5 V20 M7 11 V15.5 M16 6.5 V11" strokeWidth={1.1} />
    <path d="M14.5 6.5 V3.2 L16 4.2 L17.5 3.2 V6.5" fill={C.gold} strokeWidth={1.1} />
  </Icon>
);

export const BoardIcon = (p: { size?: number }) => (
  <Icon {...p}>
    <rect x={2.8} y={4} width={18.4} height={13} rx={3} fill={C.cream} />
    <circle cx={12} cy={10.5} r={2.6} fill={C.gold} strokeWidth={1.2} />
    <path d="M12 5.9 V6.7 M12 14.3 V15.1 M7.4 10.5 H8.2 M15.8 10.5 H16.6 M8.8 7.3 L9.4 7.9 M14.6 13.1 L15.2 13.7 M15.2 7.3 L14.6 7.9 M9.4 13.1 L8.8 13.7" strokeWidth={1.2} stroke="#e0a43a" />
    <path d="M9 17 L7.5 20.5 M15 17 L16.5 20.5" strokeWidth={1.6} />
  </Icon>
);

export const GearIcon = (p: { size?: number }) => (
  <Icon {...p}>
    {Array.from({ length: 8 }, (_, i) => (
      <rect key={i} x={10.4} y={2.2} width={3.2} height={4.4} rx={1.3} fill={C.sage} strokeWidth={1.2} transform={`rotate(${i * 45} 12 12)`} />
    ))}
    <circle cx={12} cy={12} r={6.6} fill={C.sage} />
    <circle cx={12} cy={12} r={4} fill={C.sageSoft} strokeWidth={1.1} />
    <Face x={12} y={11.5} s={0.75} />
  </Icon>
);

export const ToolboxIcon = (p: { size?: number }) => (
  <Icon {...p}>
    <path d="M9 7 V5.2 Q9 4 10.2 4 H13.8 Q15 4 15 5.2 V7" strokeWidth={1.6} />
    <rect x={3} y={7} width={18} height={12.5} rx={3} fill={C.rose} />
    <path d="M3 12 H21" />
    <rect x={10} y={10.6} width={4} height={3} rx={1} fill={C.gold} strokeWidth={1.2} />
    <Face x={12} y={16.4} s={0.8} />
  </Icon>
);

/** 課堂小工具等之後新增的頁面可以沿用同一組風格 */
export const NAV_ICONS = {
  tools: ToolboxIcon, homework: PencilIcon, checkin: CheckIcon, logs: NoteIcon, coins: CoinIcon, seating: ChairIcon, planner: BooksIcon, board: BoardIcon, settings: GearIcon,
} as const;
export type NavIconKey = keyof typeof NAV_ICONS;
