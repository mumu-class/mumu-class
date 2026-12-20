/** 房間狀態（老師放進去、學生平板看得到的內容；不放姓名） */
export type BuzzRoomState = {
  who: "group" | "class"; phase: "idle" | "ready"; round: number; seats: number[]; groupOf: Record<number, number>;
  go_at?: number; order: string[]; fouls: string[];
};
export type CloudMode = "vote" | "answer" | "idea";
export type CloudRoomState = {
  mode: CloudMode; round: number; open: boolean; question: string; options: string[]; seats: number[]; go_at?: number;
};
export const IDEA_LIMIT = 5;
