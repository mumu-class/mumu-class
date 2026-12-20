import { Navigate, useParams } from "react-router-dom";
import { BombMan } from "./BombMan";
import { Buzzer } from "./Buzzer";
import { Countdown } from "./Countdown";
import { Lottery } from "./Lottery";
import { ReadingCards } from "./ReadingCards";
import { Stopwatch } from "./Stopwatch";
import { VolumeLight } from "./VolumeLight";
import { Scoreboard } from "./Scoreboard";
import { DiscussionCloud } from "./DiscussionCloud";

const PAGES = { countdown: Countdown, stopwatch: Stopwatch, lottery: Lottery, volume: VolumeLight, cards: ReadingCards, bomb: BombMan, buzzer: Buzzer, score: Scoreboard, cloud: DiscussionCloud } as const;

export function ToolPage() {
  const { tool } = useParams();
  const Page = tool && tool in PAGES ? PAGES[tool as keyof typeof PAGES] : null;
  return Page ? <Page /> : <Navigate to="/tools" replace />;
}
