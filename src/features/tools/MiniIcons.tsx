import { C, Face, INK, Icon } from "../../shared/NavIcons";

/**
 * 小工具裡按鈕、選項用的小圖示（老師回饋 2026-12-22：表情符號換成手繪可愛風，跟選單圖示同一種畫法）。
 * 圓角、柔和填色、深灰綠描邊，大部分帶一張小臉。
 */
type P = { size?: number };
const S = 22;

export const MiniWheel = ({ size = S }: P) => (
  <Icon size={size}>
    <circle cx={12} cy={13} r={8.5} fill={C.cream} />
    <path d="M12 13 L12 4.5 A8.5 8.5 0 0 1 19.4 8.8 Z" fill={C.rose} strokeWidth={1.1} />
    <path d="M12 13 L19.4 8.8 A8.5 8.5 0 0 1 17.3 19.7 Z" fill={C.goldSoft} strokeWidth={1.1} />
    <path d="M12 13 L17.3 19.7 A8.5 8.5 0 0 1 4.6 17.2 Z" fill={C.sageSoft} strokeWidth={1.1} />
    <path d="M12 13 L4.6 17.2 A8.5 8.5 0 0 1 12 4.5 Z" fill={C.blueSoft} strokeWidth={1.1} />
    <circle cx={12} cy={13} r={2.2} fill={C.cream} />
    <path d="M12 3.6 L10.4 0.8 H13.6 Z" fill={C.rose} strokeWidth={1.1} />
  </Icon>
);

export const MiniTube = ({ size = S }: P) => (
  <Icon size={size}>
    <path d="M9.2 2.8 V9 M12 1.8 V9 M14.8 3.2 V9" strokeWidth={1.8} stroke={C.rose} />
    <path d="M9.2 2.8 V4.2 M12 1.8 V3.2 M14.8 3.2 V4.6" strokeWidth={1.8} />
    <path d="M6.4 9 H17.6 L16.4 21 H7.6 Z" fill={C.goldSoft} />
    <path d="M6.6 11 H17.4" strokeWidth={1.1} />
    <Face x={12} y={15.8} s={1.05} />
  </Icon>
);

export const MiniGift = ({ size = S }: P) => (
  <Icon size={size}>
    <rect x={4} y={10} width={16} height={11} rx={1.8} fill={C.rose} />
    <rect x={3} y={7} width={18} height={4} rx={1.4} fill={C.roseSoft} />
    <path d="M12 7 V21" strokeWidth={2.4} stroke={C.gold} />
    <path d="M12 7 V21" strokeWidth={0.9} />
    <path d="M12 7 C9 2.6 5.8 5.2 8 7 M12 7 C15 2.6 18.2 5.2 16 7" fill={C.gold} strokeWidth={1.3} />
  </Icon>
);

export const MiniBell = ({ size = S }: P) => (
  <Icon size={size}>
    <path d="M6 16.4 V11 A6 6 0 0 1 18 11 V16.4 L19.6 18.4 H4.4 Z" fill={C.goldSoft} />
    <path d="M10 20.4 A2.2 2.2 0 0 0 14 20.4" strokeWidth={1.4} />
    <path d="M12 3 V5" strokeWidth={1.6} />
    <Face x={12} y={12.4} s={1} />
    <path d="M20.6 7.6 Q22 9.6 21 12 M3.4 7.6 Q2 9.6 3 12" strokeWidth={1.2} />
  </Icon>
);

export const MiniBellOff = ({ size = S }: P) => (
  <Icon size={size}>
    <path d="M6 16.4 V11 A6 6 0 0 1 18 11 V16.4 L19.6 18.4 H4.4 Z" fill="#e9e6df" />
    <path d="M10 20.4 A2.2 2.2 0 0 0 14 20.4" strokeWidth={1.4} />
    <path d="M12 3 V5" strokeWidth={1.6} />
    <path d="M9.6 12.2 H10.8 M13.2 12.2 H14.4 M10.8 14.6 H13.2" strokeWidth={1.1} />
    <path d="M3.6 3.6 L20.4 20.4" strokeWidth={1.8} stroke="#b76f63" />
  </Icon>
);

export const MiniBomb = ({ size = S }: P) => (
  <Icon size={size}>
    <circle cx={10.5} cy={14} r={7} fill="#5c6a5b" />
    <rect x={13.4} y={5.6} width={4} height={3.6} rx={0.8} transform="rotate(40 15.4 7.4)" fill="#8a978a" />
    <path d="M17 5.4 Q18.6 2.6 21 3.4" strokeWidth={1.3} />
    <path d="M21.4 1.6 L21.8 2.8 L23 3.2 L21.8 3.6 L21.4 4.8 L21 3.6 L19.8 3.2 L21 2.8 Z" fill={C.gold} strokeWidth={0.8} />
    <g stroke={C.cream}><circle cx={8.2} cy={13.4} r={0.6} fill={C.cream} stroke="none" /><circle cx={12} cy={13.4} r={0.6} fill={C.cream} stroke="none" />
      <path d="M8.9 15.6 Q10.1 16.6 11.3 15.6" strokeWidth={1.1} /></g>
  </Icon>
);

export const MiniHourglass = ({ size = S }: P) => (
  <Icon size={size}>
    <path d="M6 2.6 H18 M6 21.4 H18" strokeWidth={1.8} />
    <path d="M7.4 2.6 C7.4 8 16.6 9 16.6 12 C16.6 15 7.4 16 7.4 21.4 H16.6 C16.6 16 7.4 15 7.4 12 C7.4 9 16.6 8 16.6 2.6 Z" fill={C.cream} />
    <path d="M9.4 6.2 H14.6 L12 9.6 Z" fill={C.gold} strokeWidth={0.9} />
    <path d="M8.8 20 Q12 16.6 15.2 20 Z" fill={C.gold} strokeWidth={0.9} />
  </Icon>
);

export const MiniFlower = ({ size = S }: P) => (
  <Icon size={size}>
    <path d="M12 15 V22" strokeWidth={1.6} stroke="#7d9a78" />
    <path d="M12 19 Q15.6 16.6 17.2 18.6 Q14.8 20.6 12 19" fill={C.sage} strokeWidth={1.1} />
    {[0, 72, 144, 216, 288].map((a) => (
      <ellipse key={a} cx={12} cy={5.4} rx={2.8} ry={3.6} fill={C.roseSoft} transform={`rotate(${a} 12 9.4)`} strokeWidth={1.1} />
    ))}
    <circle cx={12} cy={9.4} r={3} fill={C.gold} />
    <Face x={12} y={9.2} s={0.75} />
  </Icon>
);

export const MiniVote = ({ size = S }: P) => (
  <Icon size={size}>
    <rect x={3.6} y={12} width={4.2} height={8.4} rx={1} fill={C.sageSoft} />
    <rect x={9.9} y={5} width={4.2} height={15.4} rx={1} fill={C.gold} />
    <rect x={16.2} y={9} width={4.2} height={11.4} rx={1} fill={C.roseSoft} />
    <path d="M2.4 20.6 H21.6" strokeWidth={1.6} />
    <Face x={12} y={9.4} s={0.75} />
  </Icon>
);

export const MiniBolt = ({ size = S }: P) => (
  <Icon size={size}>
    <path d="M13.6 1.8 L5 13.4 H11 L9.6 22.2 L19 9.8 H12.8 Z" fill={C.gold} />
    <Face x={11.6} y={11.6} s={0.75} />
  </Icon>
);

export const MiniCloud = ({ size = S }: P) => (
  <Icon size={size}>
    <path d="M6.6 18.6 A4.2 4.2 0 0 1 6.2 10.2 A5.6 5.6 0 0 1 16.8 8.6 A4.6 4.6 0 0 1 17.6 18.6 Z" fill={C.blueSoft} />
    <Face x={12} y={13.6} s={1.05} />
    <circle cx={8.6} cy={15} r={0.9} fill={C.roseSoft} stroke="none" /><circle cx={15.4} cy={15} r={0.9} fill={C.roseSoft} stroke="none" />
  </Icon>
);

export const MiniParty = ({ size = S }: P) => (
  <Icon size={size}>
    <path d="M3.4 20.6 L8.8 6.6 L17.4 15.2 Z" fill={C.gold} />
    <path d="M6.2 13.4 L10.6 17.8 M7.6 10 L14 16.4" strokeWidth={1.1} stroke="#c08a57" />
    <path d="M13.4 3.4 Q14.6 6 12.6 7.2 M17.6 6.4 L20.6 4.6 M18.2 10.4 Q20.6 9.8 21.2 11.8" strokeWidth={1.3} stroke={C.rose} />
    <circle cx={16} cy={2.6} r={0.9} fill={C.sage} stroke="none" /><circle cx={21} cy={7.8} r={0.9} fill={C.rose} stroke="none" />
  </Icon>
);

export const MiniPuzzle = ({ size = S }: P) => (
  <Icon size={size}>
    <path d="M4 7 H9 A2.4 2.4 0 1 1 13.6 7 H18.6 V11.6 A2.4 2.4 0 1 1 18.6 16.2 V20.6 H4 Z" fill={C.sageSoft} />
    <path d="M11.2 7 V20.6 M4 13.6 H18.6" strokeWidth={1.1} />
    <Face x={7.6} y={10.4} s={0.7} />
  </Icon>
);

export const MiniScreen = ({ size = S }: P) => (
  <Icon size={size}>
    <rect x={2.6} y={4} width={18.8} height={12.6} rx={2} fill={C.blueSoft} />
    <path d="M9 20.6 H15 M12 16.6 V20.6" strokeWidth={1.6} />
    <Face x={12} y={10} s={1.05} />
  </Icon>
);

export const MiniPhone = ({ size = S }: P) => (
  <Icon size={size}>
    <rect x={6.4} y={2} width={11.2} height={20} rx={2.4} fill={C.goldSoft} />
    <path d="M10.4 4.6 H13.6" strokeWidth={1.3} />
    <circle cx={12} cy={18.8} r={0.9} fill={INK} stroke="none" />
    <Face x={12} y={11} s={1} />
  </Icon>
);

/** 獎牌：1 金、2 銀、3 銅 */
export const MiniMedal = ({ rank, size = S }: P & { rank: 1 | 2 | 3 }) => {
  const fill = rank === 1 ? C.gold : rank === 2 ? "#d6d9d4" : "#d9a77f";
  return (
    <Icon size={size}>
      <path d="M8 2.4 L12 10 L16 2.4" strokeWidth={2.2} stroke={C.rose} />
      <circle cx={12} cy={15} r={6.4} fill={fill} />
      <text x={12} y={17.6} textAnchor="middle" fontSize={7.6} fontWeight={900} fill={INK} stroke="none">{rank}</text>
    </Icon>
  );
};
