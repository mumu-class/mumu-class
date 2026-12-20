import { C, Face, INK, Icon } from "../../shared/NavIcons";

/** 課堂工具箱的小圖示：沿用選單圖示的手繪風格（圓角、柔和填色、深灰綠描邊、小臉） */
type P = { size?: number };

export const TimerToolIcon = (p: P) => (
  <Icon {...p}>
    <path d="M10 2.6 H14 M12 2.6 V5" strokeWidth={1.6} />
    <circle cx={12} cy={13.5} r={8} fill={C.goldSoft} />
    <path d="M12 13.5 L12 8.6" stroke="#c08a57" strokeWidth={1.8} />
    <path d="M12 13.5 L15.2 15.4" stroke="#c08a57" strokeWidth={1.8} />
    <circle cx={12} cy={13.5} r={1} fill={INK} stroke="none" />
    <path d="M18.4 5.6 L19.8 7" strokeWidth={1.6} />
  </Icon>
);

export const StopwatchIcon = (p: P) => (
  <Icon {...p}>
    <rect x={10} y={1.8} width={4} height={2.6} rx={1} fill={C.rose} strokeWidth={1.2} />
    <circle cx={12} cy={13.5} r={8} fill={C.sageSoft} />
    <path d="M12 7.4 V8.6 M12 18.4 V19.6 M5.9 13.5 H7.1 M16.9 13.5 H18.1" strokeWidth={1.2} />
    <path d="M12 13.5 L15.4 10.1" stroke="#5f7a5e" strokeWidth={1.9} />
    <circle cx={12} cy={13.5} r={1.1} fill={INK} stroke="none" />
  </Icon>
);

export const LotteryIcon = (p: P) => (
  <Icon {...p}>
    <circle cx={12} cy={12} r={9} fill={C.cream} />
    <path d="M12 12 L12 3 A9 9 0 0 1 19.8 7.5 Z" fill={C.rose} strokeWidth={1.1} />
    <path d="M12 12 L19.8 7.5 A9 9 0 0 1 19.8 16.5 Z" fill={C.gold} strokeWidth={1.1} />
    <path d="M12 12 L19.8 16.5 A9 9 0 0 1 12 21 Z" fill={C.sage} strokeWidth={1.1} />
    <path d="M12 12 L12 21 A9 9 0 0 1 4.2 16.5 Z" fill={C.blue} strokeWidth={1.1} />
    <path d="M12 12 L4.2 16.5 A9 9 0 0 1 4.2 7.5 Z" fill={C.roseSoft} strokeWidth={1.1} />
    <path d="M12 12 L4.2 7.5 A9 9 0 0 1 12 3 Z" fill={C.goldSoft} strokeWidth={1.1} />
    <circle cx={12} cy={12} r={2.2} fill={C.cream} strokeWidth={1.2} />
    <path d="M12 0.8 L13.4 3.4 H10.6 Z" fill={INK} stroke="none" />
  </Icon>
);

export const VolumeLightIcon = (p: P) => (
  <Icon {...p}>
    <rect x={7} y={2.5} width={10} height={19} rx={4} fill={C.cream} />
    <circle cx={12} cy={7} r={2.2} fill={C.rose} strokeWidth={1.1} />
    <circle cx={12} cy={12} r={2.2} fill={C.gold} strokeWidth={1.1} />
    <circle cx={12} cy={17} r={2.2} fill={C.sage} strokeWidth={1.1} />
    <path d="M19.5 9 Q21 12 19.5 15 M4.5 9 Q3 12 4.5 15" strokeWidth={1.3} />
  </Icon>
);

export const CardsIcon = (p: P) => (
  <Icon {...p}>
    <rect x={2.8} y={6} width={10} height={14} rx={2.4} fill={C.blueSoft} transform="rotate(-12 7.8 13)" />
    <rect x={10} y={4} width={11} height={15} rx={2.6} fill={C.goldSoft} transform="rotate(8 15.5 11.5)" />
    <Face x={15.6} y={10.6} s={0.85} />
    <path d="M13.4 14.6 H18" strokeWidth={1.2} transform="rotate(8 15.5 11.5)" />
  </Icon>
);

export const BombIcon = (p: P) => (
  <Icon {...p}>
    <circle cx={10.5} cy={14} r={7.2} fill={C.blue} />
    <rect x={12.6} y={5.2} width={4} height={3.6} rx={1} fill={C.sage} strokeWidth={1.2} transform="rotate(40 14.6 7)" />
    <path d="M16.2 5.4 Q18 3 20 3.8" strokeWidth={1.4} />
    <path d="M20.6 1.6 L21 2.8 L22.2 3.2 L21 3.6 L20.6 4.8 L20.2 3.6 L19 3.2 L20.2 2.8 Z" fill={C.gold} strokeWidth={0.9} />
    <Face x={10.5} y={14} s={0.95} />
    <path d="M6.4 11 Q7 9.6 8.4 9" stroke="#fff" strokeWidth={1.3} />
  </Icon>
);

export const BuzzerIcon = (p: P) => (
  <Icon {...p}>
    <ellipse cx={12} cy={18.2} rx={9} ry={2.8} fill={C.sageSoft} />
    <path d="M5 17.6 V14.5 Q5 9.5 12 9.5 Q19 9.5 19 14.5 V17.6" fill={C.rose} />
    <ellipse cx={12} cy={14.4} rx={7} ry={2.2} fill={C.roseSoft} strokeWidth={1.1} />
    <path d="M12 2.2 V5 M6.4 4 L7.8 6.2 M17.6 4 L16.2 6.2" stroke="#c08a57" strokeWidth={1.5} />
  </Icon>
);

/** MUMU 撲滿：一隻小豬撲滿，背上投進一枚金幣 */
export const ScoreIcon = (p: P) => (
  <Icon {...p}>
    <circle cx={12.6} cy={3.6} r={2.2} fill={C.gold} strokeWidth={1.2} />
    <path d="M7.4 9.6 L6.6 6.4 L9.6 8" fill={C.rose} strokeWidth={1.3} />
    <ellipse cx={11.8} cy={13.4} rx={8.2} ry={6.2} fill={C.roseSoft} />
    <path d="M11 7.8 H14.4" strokeWidth={1.6} />
    <rect x={18.4} y={11.4} width={3.4} height={4} rx={1.6} fill={C.rose} strokeWidth={1.3} />
    <path d="M19.7 12.8 V14 M20.6 12.8 V14" strokeWidth={0.9} />
    <path d="M7.4 18.6 V21 M15.8 18.6 V21" strokeWidth={1.8} />
    <path d="M3.8 12.6 Q2.2 12.2 2.6 10.6" strokeWidth={1.3} />
    <circle cx={14.8} cy={11.8} r={0.9} fill={INK} stroke="none" />
    <circle cx={14.4} cy={14.8} r={0.9} fill={C.rose} stroke="none" />
  </Icon>
);

export const CloudIcon = (p: P) => (
  <Icon {...p}>
    <path d="M6.5 18.5 Q2.5 18.5 2.6 15 Q2.8 11.8 6.2 11.6 Q6.8 6.8 11.6 6.6 Q15.6 6.6 16.8 10.2 Q21.4 10.2 21.4 14.4 Q21.4 18.5 17.2 18.5 Z" fill={C.blueSoft} />
    <Face x={12} y={13.4} s={0.95} />
    <circle cx={8.4} cy={14.8} r={0.9} fill={C.rose} stroke="none" /><circle cx={15.6} cy={14.8} r={0.9} fill={C.rose} stroke="none" />
    <path d="M18.5 3.5 Q20.5 3.5 20.5 5.5 M20.5 5.5 Q20.5 3.5 22.5 3.5" stroke={C.gold} strokeWidth={1.4} />
  </Icon>
);

export const TOOL_ICONS = { cloud: CloudIcon, score: ScoreIcon, countdown: TimerToolIcon, stopwatch: StopwatchIcon, lottery: LotteryIcon, volume: VolumeLightIcon, cards: CardsIcon, bomb: BombIcon, buzzer: BuzzerIcon } as const;
