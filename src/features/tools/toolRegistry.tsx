import { BombMan } from "./BombMan";
import { Buzzer } from "./Buzzer";
import { Countdown } from "./Countdown";
import { DiscussionCloud } from "./DiscussionCloud";
import { Lottery } from "./Lottery";
import { ReadingCards } from "./ReadingCards";
import { Scoreboard } from "./Scoreboard";
import { Stopwatch } from "./Stopwatch";
import { VolumeLight } from "./VolumeLight";

export const TOOL_PAGES = { countdown: Countdown, stopwatch: Stopwatch, lottery: Lottery, volume: VolumeLight, cards: ReadingCards, bomb: BombMan, buzzer: Buzzer, score: Scoreboard, cloud: DiscussionCloud } as const;
export type ToolPageKey = keyof typeof TOOL_PAGES;
