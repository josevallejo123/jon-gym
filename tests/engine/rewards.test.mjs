import test from "node:test";
import assert from "node:assert/strict";
import { addSession, addWeighIn, emptyLog, progress, summary } from "../../app/js/engine/index.js";
import { levelCost, levelFor, nextTitle, titleFor } from "../../app/js/engine/rewards.js";
import { DAY, MONDAY, at, data, session, set, sets, logOf, PLATE_LIFTS } from "./helpers.mjs";

const badge = (list, id) => list.find((b) => b.id === id);
const earnedIds = (p) => p.badges.filter((b) => b.earnedAt !== null).map((b) => b.id);

// `count` sessions in the week starting `monday`, one a day from Monday.
const week = (monday, count) => Array.from({ length: count }, (_, i) => session(monday + i * DAY + i, "upper"));

test("XP: 10 per working set, 1 per 100 lb of volume, 50 per record", () => {
  const first = session(MONDAY, "upper", sets("barbell-bench-press", Array(4).fill([185, 8])));
  const a = summary(data, emptyLog(), first, first.endedAt);
  assert.equal(a.volume, 5920);
  assert.equal(a.sets, 4);
  assert.equal(a.xp, 4 * 10 + 59);
  // Next week: 195 × 7 is a weight and a 1-rep max record; then a drop line adds volume only.
  const second = session(MONDAY + 7 * DAY, "upper", [
    set("barbell-bench-press", 1, [[195, 7], [135, 5]]),
    { exercise: "barbell-bench-press", set: 2, lines: [], skipped: true },
  ]);
  const b = summary(data, logOf(first), second, second.endedAt);
  assert.equal(b.volume, 195 * 7 + 135 * 5);
  assert.equal(b.sets, 1);
  assert.equal(b.records.length, 2);
  assert.equal(b.xp, 10 + Math.floor((195 * 7 + 135 * 5) / 100) + 2 * 50);
});

test("R1-8 volume: pull-ups add the latest weigh-in, reps-only adds nothing", () => {
  let log = addWeighIn(emptyLog(), { at: MONDAY - DAY, pounds: 180 });
  const s = session(MONDAY, "pull", [...sets("pull-up", [[10, 8]]), ...sets("hanging-knee-raise", [[0, 15]])]);
  assert.equal(summary(data, log, s, s.endedAt).volume, 190 * 8);
  // With no weigh-in at all, pull-ups count the added weight only.
  assert.equal(summary(data, emptyLog(), s, s.endedAt).volume, 10 * 8);
  // A weigh-in made mid-session (the first-time ask) counts.
  log = addWeighIn(emptyLog(), { at: MONDAY + 60000, pounds: 175 });
  assert.equal(summary(data, log, s, s.endedAt).volume, 185 * 8);
  // The session's own bodyweight wins.
  assert.equal(summary(data, log, { ...s, bodyweight: 200 }, s.endedAt).volume, 210 * 8);
});

test("R1-9 levels: level n to n + 1 costs 500 + 50 × (n − 1)", () => {
  assert.equal(levelCost(1), 500);
  assert.equal(levelCost(2), 550);
  assert.equal(levelCost(10), 950);
  assert.deepEqual(levelFor(0), { level: 1, into: 0, needed: 500 });
  assert.deepEqual(levelFor(499), { level: 1, into: 499, needed: 500 });
  assert.deepEqual(levelFor(500), { level: 2, into: 0, needed: 550 });
  assert.deepEqual(levelFor(1050), { level: 3, into: 0, needed: 600 });
  let total = 0;
  for (let n = 1; n < 100; n += 1) total += levelCost(n);
  assert.equal(total, 292050);
  assert.equal(levelFor(total).level, 100);
  assert.equal(levelFor(total - 1).level, 99);
  for (const junk of [NaN, -5, Infinity]) assert.equal(levelFor(junk).level, 1);
});

test("R1-9 titles every 10 levels", () => {
  const expected = { 1: "starter", 9: "starter", 10: "regular", 20: "grinder", 30: "workhorse", 40: "iron", 50: "steel", 60: "titan", 70: "machine", 80: "monster", 90: "legend", 99: "legend", 100: "hall-of-fame", 150: "hall-of-fame" };
  for (const [level, title] of Object.entries(expected)) assert.equal(titleFor(Number(level)), title, level);
  assert.deepEqual(nextTitle(1), { level: 10, title: "regular" });
  assert.deepEqual(nextTitle(95), { level: 100, title: "hall-of-fame" });
  assert.equal(nextTitle(100), null);
});

test("summary reports a level-up and a title change", () => {
  // 29 sets of 375 × 10: 290 + 1087 = 1377 XP, from level 1 to level 3.
  const big = session(MONDAY, "upper", sets("barbell-bench-press", Array(29).fill([375, 10])));
  const result = summary(data, emptyLog(), big, big.endedAt);
  assert.deepEqual(result.level, { before: 1, after: 3, title: "starter", titleChanged: false });
  assert.deepEqual(result.xpBar, { into: 1377 - 1050, needed: 600 });
});

test("streak: a week of 5 adds one, 4 holds, 3 or fewer resets", () => {
  const w = (n) => MONDAY + n * 7 * DAY;
  const log5 = logOf(...week(w(0), 5));
  assert.equal(progress(data, log5, w(1) + DAY).streak.weeks, 1);
  // During the week itself, once it reaches 5.
  assert.equal(progress(data, log5, w(0) + 5 * DAY).streak.weeks, 1);
  assert.equal(progress(data, logOf(...week(w(0), 4)), w(0) + 5 * DAY).streak.weeks, 0);
  const log54 = logOf(...week(w(0), 5), ...week(w(1), 4));
  assert.equal(progress(data, log54, w(2) + DAY).streak.weeks, 1);
  const log545 = logOf(...week(w(0), 5), ...week(w(1), 4), ...week(w(2), 5));
  assert.equal(progress(data, log545, w(3)).streak.weeks, 2);
  const log5453 = logOf(...week(w(0), 5), ...week(w(1), 4), ...week(w(2), 5), ...week(w(3), 3));
  assert.equal(progress(data, log5453, w(4)).streak.weeks, 0);
  // An unfinished week below 5 doesn't reset anything yet.
  assert.equal(progress(data, log5453, w(3) + 6 * DAY).streak.weeks, 2);
  // A week with no sessions at all resets.
  assert.equal(progress(data, log545, w(4) + DAY).streak.weeks, 0);
});

test("weeks run Monday to Sunday in local time", () => {
  const sunday = at(2026, 12, 13, 23, 30);
  const monday = at(2026, 12, 14, 0, 30);
  const log = logOf(session(sunday, "upper"), session(monday, "lower"));
  const p = progress(data, log, monday + 1000);
  assert.deepEqual(p.week, { done: 1, goal: 5, dayIds: ["lower"] });
  assert.deepEqual(p.calendar, [{ date: "2026-12-13", dayId: "upper" }, { date: "2026-12-14", dayId: "lower" }]);
});

test("summary's streak change: up on the 5th session, then held or reset on the next week's first", () => {
  const w = (n) => MONDAY + n * 7 * DAY;
  const four = week(w(0), 4);
  const fifth = session(w(0) + 4 * DAY + 4, "upper");
  const up = summary(data, logOf(...four), fifth, fifth.endedAt);
  assert.deepEqual(up.streak, { weeks: 1, change: "up" });
  assert.deepEqual(up.week, { done: 5, goal: 5 });
  const sixth = session(w(0) + 5 * DAY, "upper");
  assert.equal(summary(data, logOf(...four, fifth), sixth, sixth.endedAt).streak.change, "none");

  // Week 1 closes on 4: the first session of week 2 says it held.
  const base = [...week(w(0), 5), ...week(w(1), 4)];
  const held = session(w(2), "upper");
  assert.deepEqual(summary(data, logOf(...base), held, held.endedAt).streak, { weeks: 1, change: "held" });
  // Week 1 closes on 3: reset.
  const reset = session(w(2), "upper");
  assert.deepEqual(summary(data, logOf(...week(w(0), 5), ...week(w(1), 3)), reset, reset.endedAt).streak, { weeks: 0, change: "reset" });
  // With no streak running, nothing to report.
  assert.equal(summary(data, logOf(...week(w(0), 2)), session(w(1), "upper"), w(1) + 1).streak.change, "none");
});

test("a session ended early counts with what was logged; one with nothing logged doesn't", () => {
  const early = session(MONDAY, "upper", sets("barbell-bench-press", [[185, 8], [185, 8]]), { finished: false });
  const result = summary(data, emptyLog(), early, early.endedAt);
  assert.equal(result.sets, 2);
  assert.equal(result.xp, 20 + Math.floor(2960 / 100));
  assert.deepEqual(result.week, { done: 1, goal: 5 });
  const nothing = session(MONDAY, "upper", [{ exercise: "barbell-bench-press", set: 1, lines: [], skipped: true }], { finished: false });
  const empty = summary(data, emptyLog(), nothing, nothing.endedAt);
  assert.deepEqual([empty.sets, empty.xp, empty.volume, empty.week.done, empty.streak.change], [0, 0, 0, 0, "none"]);
  assert.equal(progress(data, logOf(nothing), MONDAY + DAY).totals.workouts, 0);
});

test("a week of 3, 4 and 5 sessions shows on Progress as done of goal", () => {
  for (const n of [3, 4, 5]) {
    const p = progress(data, logOf(...week(MONDAY, n)), MONDAY + 6 * DAY);
    assert.deepEqual(p.week, { done: n, goal: 5, dayIds: Array(n).fill("upper") });
  }
});

test("badges: plate milestones at or above the number, on barbell and trap bar main lifts", () => {
  const s = session(MONDAY, "upper", [
    ...sets("barbell-bench-press", [[225, 5]]),
    ...sets("trap-bar-deadlift", [[370, 3]]),
    ...sets("lat-pulldown", [[330, 10]]),
  ]);
  const p = progress(data, logOf(s), MONDAY + DAY);
  const plates = earnedIds(p).filter((id) => id.startsWith("plates:"));
  assert.deepEqual(plates, [
    "plates:barbell-bench-press:135", "plates:barbell-bench-press:185", "plates:barbell-bench-press:225",
    "plates:trap-bar-deadlift:135", "plates:trap-bar-deadlift:185", "plates:trap-bar-deadlift:225",
    "plates:trap-bar-deadlift:275", "plates:trap-bar-deadlift:315", "plates:trap-bar-deadlift:365",
  ]);
  const lifts = [...new Set(p.badges.filter((b) => b.group === "plates").map((b) => b.exerciseId))];
  assert.deepEqual(lifts, PLATE_LIFTS);
  assert.deepEqual(badge(p.badges, "plates:barbell-bench-press:275"), {
    id: "plates:barbell-bench-press:275", group: "plates", exerciseId: "barbell-bench-press", value: 275, earnedAt: null, progress: { value: 225, target: 275 },
  });
  assert.equal(badge(p.badges, "plates:barbell-bench-press:225").earnedAt, MONDAY);
  // A drop line's weight doesn't count, nor does a line of 0 reps.
  const drop = session(MONDAY, "upper", [set("barbell-bench-press", 1, [[135, 5], [225, 1]]), set("barbell-bench-press", 2, [[275, 0]])]);
  assert.deepEqual(earnedIds(progress(data, logOf(drop), MONDAY)), ["plates:barbell-bench-press:135"]);
});

test("badges: the bench + trap bar deadlift + overhead press total", () => {
  const s = session(MONDAY, "upper", [
    ...sets("barbell-bench-press", [[295, 1]]),
    ...sets("trap-bar-deadlift", [[370, 1]]),
    ...sets("standing-barbell-overhead-press", [[135, 1]]),
  ]);
  const p = progress(data, logOf(s), MONDAY);
  assert.ok(badge(p.badges, "total:600").earnedAt);
  assert.ok(badge(p.badges, "total:800").earnedAt);
  assert.deepEqual(badge(p.badges, "total:1000").progress, { value: 800, target: 1000 });
});

test("badges: workouts, volume, streaks and records", () => {
  // 20 weeks of 5 sessions, the bench rising 10 lb a week: 100 workouts, a 20-week streak, many records.
  const list = [];
  for (let w = 0; w < 20; w += 1) {
    for (let i = 0; i < 5; i += 1) list.push(session(MONDAY + w * 7 * DAY + i * DAY, "upper", sets("barbell-bench-press", Array(4).fill([45 + 10 * w, 8]))));
  }
  const p = progress(data, logOf(...list), MONDAY + 140 * DAY);
  const ids = earnedIds(p);
  for (const id of ["workouts:10", "workouts:50", "workouts:100", "streak:4", "streak:12", "records:10"]) assert.ok(ids.includes(id), id);
  for (const id of ["workouts:250", "streak:26", "streak:52"]) assert.ok(!ids.includes(id), id);
  assert.equal(badge(p.badges, "workouts:10").earnedAt, list[9].startedAt);
  // The streak badge lands on the 5th session of the 4th week.
  assert.equal(badge(p.badges, "streak:4").earnedAt, list[19].startedAt);
  assert.deepEqual(badge(p.badges, "streak:26").progress, { value: 20, target: 26 });
  assert.equal(p.totals.records, 38); // two a week (weight and 1-rep max) for 19 weeks
  assert.ok(ids.includes("records:10"));
  const volume = p.totals.volume;
  assert.equal(volume, list.reduce((sum, s) => sum + 4 * 8 * s.sets[0].lines[0].weight, 0));
  assert.equal(volume, 448000);
  assert.ok(ids.includes("volume:100000") && !ids.includes("volume:500000"));
  assert.deepEqual(badge(p.badges, "volume:500000").progress, { value: 448000, target: 500000 });
});

test("badges: a block is completed by logging a session in its eighth week (R1-7)", () => {
  const start = session(MONDAY + 2 * DAY, "upper");
  const week7 = session(MONDAY + 2 * DAY + 48 * DAY, "lower");
  const week8 = session(MONDAY + 2 * DAY + 49 * DAY, "push");
  let p = progress(data, logOf(start, week7), week7.startedAt + DAY);
  assert.equal(badge(p.badges, "block:block-1").earnedAt, null);
  assert.deepEqual(badge(p.badges, "block:block-1").progress, { value: 7, target: 8 });
  assert.deepEqual(p.block, { id: "block-1", name: "Block 1", week: 8, weeks: 8, done: false });
  p = progress(data, logOf(start, week7, week8), week8.startedAt);
  assert.equal(badge(p.badges, "block:block-1").earnedAt, week8.startedAt);
  assert.equal(badge(p.badges, "block:block-1").value, "block-1");
  // Done once the eighth week is over.
  assert.equal(progress(data, logOf(start), MONDAY + 2 * DAY + 56 * DAY).block.done, true);
  assert.deepEqual(progress(data, emptyLog(), MONDAY).block, { id: "block-1", name: "Block 1", week: 1, weeks: 8, done: false });
});

test("summary lists only the badges this session earned", () => {
  const nine = Array.from({ length: 9 }, (_, i) => session(MONDAY + i * DAY, "upper"));
  const tenth = session(MONDAY + 9 * DAY, "upper");
  const result = summary(data, logOf(...nine), tenth, tenth.endedAt);
  assert.deepEqual(result.badges.map((b) => b.id), ["workouts:10"]);
  assert.equal(result.badges[0].earnedAt, tenth.startedAt);
});

test("summary and progress never disagree", () => {
  const list = [];
  for (let i = 0; i < 12; i += 1) {
    const day = ["upper", "lower", "push", "pull", "legs"][i % 5];
    list.push(session(MONDAY + i * DAY, day, sets("barbell-bench-press", [[135 + 10 * i, 8], [135 + 10 * i, 7]])));
  }
  const before = logOf(...list.slice(0, -1));
  const last = list[list.length - 1];
  const now = last.endedAt;
  const s = summary(data, before, last, now);
  const pBefore = progress(data, before, now);
  const pAfter = progress(data, addSession(before, last), now);
  assert.equal(pAfter.xp.total, pBefore.xp.total + s.xp);
  assert.equal(pAfter.level, s.level.after);
  assert.equal(pBefore.level, s.level.before);
  assert.equal(pAfter.title, s.level.title);
  assert.deepEqual(pAfter.xp.into, s.xpBar.into);
  assert.equal(pAfter.streak.weeks, s.streak.weeks);
  assert.equal(pAfter.week.done, s.week.done);
  assert.equal(pAfter.totals.records, pBefore.totals.records + s.records.length);
  assert.equal(pAfter.totals.volume, pBefore.totals.volume + s.volume);
  // And if the app adds the session before asking for the summary, nothing changes.
  assert.deepEqual(summary(data, addSession(before, last), last, now), s);
});
