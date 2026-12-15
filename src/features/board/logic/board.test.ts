// 移植自看板 V2 tests/board.test.mjs，案例與邊界不變
import { assert, test } from "vitest";
import {
  activeSchedule, autoCountdownStatus, CORE_MODES, ongoingSchedule, scheduleLayout, displayDuration, examSession, fillExpected, initialState, remainingSeconds, scheduleError,
  taipeiClock, upgradeState, validState, type Board, type ExamConfig,
} from "./board";

const rows = [
  { id: "lunch", start: "12:00", end: "12:30", text: "午餐" },
  { id: "rest", start: "12:40", end: "13:00", text: "休息" },
];
const kind = (s: ReturnType<typeof initialState>, k: Board["kind"]) => s.boards.find((b) => b.kind === k)!;

test("highlight uses inclusive start, exclusive end, and leaves gaps empty", () => {
  const cases: [number, string | null][] = [[719, null], [720, "lunch"], [749, "lunch"], [750, null], [759, null], [760, "rest"], [780, null], [900, null]];
  for (const [time, expected] of cases) assert.equal(activeSchedule(rows, time), expected);
});

test("schedule validates overlaps and accepts adjacent periods", () => {
  assert.equal(scheduleError(rows), null);
  assert.equal(scheduleError([{ ...rows[0] }, { ...rows[1], start: "12:30" }]), null);
  assert.ok(scheduleError([{ ...rows[0] }, { ...rows[1], start: "12:25" }]));
  assert.ok(scheduleError([{ ...rows[0], end: "12:00" }]));
  assert.ok(scheduleError([{ ...rows[0], start: "25:00" }]));
});

test("Taipei clock stays correct at UTC midnight boundaries", () => {
  assert.deepEqual(taipeiClock(Date.parse("2026-12-11T16:05:09Z")), { hour: "00", minute: "05", second: "09", minutes: 5 });
});

test("countdown uses absolute end time, including after sleeping or reopening", () => {
  const t = { ...initialState().timer, running: true, endAt: 100000, remaining: 300 };
  assert.equal(remainingSeconds(t, 95001), 5);
  assert.equal(remainingSeconds(t, 100001), 0);
  assert.equal(remainingSeconds({ ...t, running: false, remaining: 45 }, 999999), 45);
  assert.equal(displayDuration(3600), "60:00");
  assert.equal(initialState().timer.duration, 240, "倒數預設 4 分鐘");
});

test("valid default and rejected malformed state", () => {
  assert.equal(validState(initialState()), true);
  assert.equal(validState(null), false);
  const s = initialState(); s.activeId = "missing"; assert.equal(validState(s), false);
  const bad = initialState(); kind(bad, "noon").schedule[0].end = "11:00"; assert.equal(validState(bad), false);
  const badTimer = initialState(); badTimer.timer.running = true; assert.equal(validState(badTimer), false);
});

test("legacy migration preserves all saved text and dismissal board", () => {
  const d = initialState();
  const old = {
    activeId: "afternoon",
    boards: [{ ...d.boards[0], title: "老師修改的大標題" }, { ...kind(d, "noon") }, { ...d.boards[0], id: "afternoon", name: "放學", note: "原本放學內容" }],
    timer: d.timer,
  } as { activeId: string; boards: Partial<Board>[]; timer: typeof d.timer };
  old.boards.forEach((b) => delete b.kind);
  const copy = JSON.stringify(old);
  const next = upgradeState(old);
  assert.equal(next.schemaVersion, 2);
  assert.equal(validState(next), true);
  assert.deepEqual(next.boards.slice(0, 6).map((b) => b.kind), [...CORE_MODES]);
  assert.equal(next.boards[0].title, "老師修改的大標題");
  assert.equal(next.boards.find((b) => b.id === "afternoon")!.note, "原本放學內容");
  assert.equal(next.activeId, "afternoon");
  assert.equal(JSON.stringify(old), copy);
  assert.deepEqual(upgradeState(next), next);
});

const exam: ExamConfig = {
  date: "2026-12-11",
  subjects: [
    { id: "chinese", text: "國語", start: "08:40", end: "09:20", expected: 30, actual: 29 },
    { id: "math", text: "數學", start: "09:40", end: "10:20", expected: 30, actual: null },
  ],
};
const at = (t: string) => Date.parse(`2026-12-11T${t}+08:00`);

test("exam selects active subject, handles break, next course and final end", () => {
  assert.equal(examSession(exam, at("08:39:59")).phase, "upcoming");
  assert.equal(examSession(exam, at("08:40:00")).remaining, 2400);
  assert.equal(examSession(exam, at("08:40:00")).activeId, "chinese");
  const gap = examSession(exam, at("09:20:00"));
  assert.equal(gap.phase, "break"); assert.equal(gap.activeId, null); assert.equal(gap.subject?.id, "math"); assert.equal(gap.remaining, 0);
  assert.equal(examSession(exam, at("09:40:00")).activeId, "math");
  const end = examSession(exam, at("10:20:00"));
  assert.equal(end.phase, "finished"); assert.equal(end.warning, "normal"); assert.equal(end.progress, 1);
});

test("visual warning boundaries are exactly ten and five minutes", () => {
  assert.equal(examSession(exam, at("09:09:59")).warning, "normal");
  assert.equal(examSession(exam, at("09:10:00")).warning, "ten");
  assert.equal(examSession(exam, at("09:14:59")).warning, "ten");
  assert.equal(examSession(exam, at("09:15:00")).warning, "five");
  assert.equal(examSession(exam, at("09:19:59")).remaining, 1);
  assert.equal(examSession(exam, at("09:20:00")).warning, "normal");
});

test("exam never automatically runs on the wrong date or before configuration", () => {
  assert.equal(examSession({ ...exam, date: "" }, at("09:00:00")).phase, "unconfigured");
  assert.equal(examSession({ ...exam, date: "2026-12-12" }, at("09:00:00")).activeId, null);
  assert.equal(examSession({ ...exam, subjects: [] }, at("09:00:00")).phase, "empty");
});

test("exam attendance, dates and overlap validation", () => {
  const s = initialState();
  const b = kind(s, "exam");
  b.exam = structuredClone(exam);
  const e = b.exam;
  assert.equal(validState(s), true);
  e.subjects[0].actual = 31; assert.equal(validState(s), false);
  e.subjects[0].actual = null; assert.equal(validState(s), true);
  e.date = "2026-99-99"; assert.equal(validState(s), false);
  e.date = "2026-02-30"; assert.equal(validState(s), false);
  e.date = "2026-12-11"; e.subjects[1].start = "09:00"; assert.equal(validState(s), false);
});

test("exam headcount defaults to the class roster and can be refilled", () => {
  const s = initialState(28);
  const e = kind(s, "exam").exam!;
  assert.deepEqual(e.subjects.map((x) => x.expected), [28, 28, 28]);
  assert.equal(validState(s), true);
  e.subjects[0].expected = 30; e.subjects[0].actual = 29; e.subjects[1].actual = 25;
  fillExpected(e, 27);
  assert.deepEqual(e.subjects.map((x) => x.expected), [27, 27, 27]);
  assert.equal(e.subjects[0].actual, null, "實到超過新的應到人數就清空");
  assert.equal(e.subjects[1].actual, 25, "沒超過的實到保留");
  assert.equal(validState(s), true);
  assert.deepEqual(kind(initialState(), "exam").exam!.subjects.map((x) => x.expected), [30, 30, 30], "沒傳人數時維持 30");
});

test("board schedules may overlap: nested rows indent and the innermost lights up", () => {
  const noon = [
    { id: "lunch", start: "12:15", end: "12:45", text: "午餐時間" },
    { id: "club", start: "12:30", end: "12:35", text: "社團加餐" },
    { id: "task", start: "12:40", end: "12:50", text: "個人任務" },
    { id: "nap", start: "12:50", end: "13:25", text: "安靜午休" },
  ];
  assert.ok(scheduleError(noon), "期考等預設情況仍不允許重疊");
  assert.equal(scheduleError(noon, true), null);
  assert.deepEqual(scheduleLayout(noon).map((x) => [x.row.id, x.depth]), [["lunch", 0], ["club", 1], ["task", 1], ["nap", 0]]);
  const at = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  assert.equal(activeSchedule(noon, at("12:20")), "lunch");
  assert.equal(activeSchedule(noon, at("12:30")), "club");
  assert.deepEqual([...ongoingSchedule(noon, at("12:30"))], ["lunch"]);
  assert.equal(activeSchedule(noon, at("12:35")), "lunch");
  assert.equal(activeSchedule(noon, at("12:44")), "task");
  assert.equal(activeSchedule(noon, at("12:50")), "nap");
  const s = initialState();
  kind(s, "noon").schedule = noon;
  assert.equal(validState(s), true, "看板行程重疊可以儲存");
  const e = kind(s, "exam").exam!;
  e.subjects[1].start = "09:00";
  assert.equal(validState(s), false, "期考考程重疊仍不能儲存");
});

test("timer box and noon auto countdown defaults are filled once and stay valid", () => {
  const s = upgradeState(initialState());
  assert.equal(kind(s, "morning").timerBox, true);
  assert.equal(kind(s, "cleaning").timerBox, true);
  assert.equal(kind(s, "snack").timerBox, true);
  assert.equal(kind(s, "break").timerBox, undefined);
  assert.deepEqual(kind(s, "noon").autoCountdown, { on: true, target: "12:50", from: "", label: "完成任務" });
  assert.equal(validState(s), true);
  kind(s, "morning").timerBox = false;
  assert.equal(kind(upgradeState(s), "morning").timerBox, false, "老師關掉的不會被打開");
  kind(s, "noon").autoCountdown!.from = "13:00";
  assert.equal(validState(s), false, "開始顯示時間要早於目標時間");
});

test("auto countdown runs from the first schedule start to the target, then glows for 10 minutes", () => {
  const a = { on: true, target: "12:50", from: "", label: "完成任務" };
  const rows = [{ id: "a", start: "12:15", end: "12:45", text: "午餐" }, { id: "b", start: "12:50", end: "13:00", text: "安靜" }];
  const at = (t: string) => Date.parse(`2026-12-16T${t}+08:00`);
  assert.equal(autoCountdownStatus(a, rows, at("12:14:59")).phase, "hidden");
  const r = autoCountdownStatus(a, rows, at("12:15:00"));
  assert.equal(r.phase, "running"); assert.equal(r.remaining, 35 * 60); assert.equal(r.total, 35 * 60);
  assert.equal(autoCountdownStatus(a, rows, at("12:49:59")).remaining, 1);
  assert.equal(autoCountdownStatus(a, rows, at("12:50:00")).phase, "done");
  assert.equal(autoCountdownStatus(a, rows, at("12:59:59")).phase, "done");
  assert.equal(autoCountdownStatus(a, rows, at("13:00:00")).phase, "hidden");
  assert.equal(autoCountdownStatus({ ...a, from: "12:40" }, rows, at("12:39:59")).phase, "hidden");
  assert.equal(autoCountdownStatus({ ...a, on: false }, rows, at("12:30:00")).phase, "hidden");
  assert.equal(autoCountdownStatus(a, [], at("12:20:00")).phase, "running", "沒有行程時從目標前 30 分鐘開始");
});
