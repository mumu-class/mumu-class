/** 房間狀態（老師放進去、學生平板看得到的內容）：座號與英文名（老師需求，方便學生認出自己），不放中文姓名 */
export type SeatNames = Record<number, string>;
export type BuzzRoomState = {
  who: "group" | "class"; phase: "idle" | "ready"; round: number; seats: number[]; groupOf: Record<number, number>;
  go_at?: number; order: string[]; fouls: string[]; names?: SeatNames;
};
export type CloudMode = "vote" | "answer" | "idea";
export type CloudRoomState = {
  mode: CloudMode; round: number; open: boolean; question: string; options: string[]; seats: number[]; go_at?: number; names?: SeatNames;
};
export const IDEA_LIMIT = 5;
/** 大風吹朗讀卡（手機遙控、iPad 投影）：covered＝先蓋住，revealed＝已揭曉 */
export type CardsRoomState = { picked: string[]; mode: "and" | "or"; covered: boolean; revealed: boolean };
