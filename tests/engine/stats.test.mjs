import test from "node:test";
import assert from "node:assert/strict";
import { addSession, addWeighIn, emptyLog, exercise, progress, summary } from "../../app/js/engine/index.js";
import { DAY, MONDAY, data, session, set, sets, logOf, PLATE_LIFTS } from "./helpers.mjs";


test("progress on an empty log", () => {
  const p = progress(data, emptyLog(), MONDAY);
  assert.equal(p.level, 1);
  assert.equal(p.title, "starter");
  assert.deepEqual(p.nextTitle, { level: 10, title: "regular" });
  assert.deepEqual(p.xp, { total: 0, into: 0, needed: 500 });
  assert.deepEqual(p.streak, { weeks: 0 });
  assert.deepEqual(p.week, { done: 0, goal: 5, dayIds: [] });
  assert.deepEqual(p.totals, { workouts: 0, sets: 0, volume: 0, records: 0 });
  assert.deepEqual(p.calendar, []);
  assert.equal(p.muscles.length, 9);
  assert.deepEqual(p.bodyweight, []);
  assert.equal(p.exercises.length, 29);
  assert.ok(p.exercises.every((e) => e.best === null && e.lastAt === null));
  assert.ok(p.badges.every((b) => b.earnedAt === null));
});

test("every badge of BRIEF §5 is listed, with its group and milestone", () => {
  const ids = progress(data, emptyLog(), MONDAY).badges.map((b) => b.id);
  const expected = [
    ...PLATE_LIFTS.flatMap((lift) => [135, 185, 225, 275, 315, 365].map((m) => `plates:${lift}:${m}`)),
    "total:600", "total:800", "total:1000",
    "workouts:10", "workouts:50", "workouts:100", "workouts:250", "workouts:500",
    "volume:100000", "volume:500000", "volume:1000000", "volume:5000000",
    "streak:4", "streak:12", "streak:26", "streak:52",
    "records:10", "records:50", "records:100",
    "block:block-1",
  ];
  assert.deepEqual(ids, expected);
});

test("weekly sets per muscle: this week first, then the last 8", () => {
  const thisWeek = MONDAY + 21 * DAY;
  const log = logOf(
    session(thisWeek, "upper", [...sets("barbell-bench-press", [[185, 8], [185, 8]]), set("lat-pulldown", 1, [[100, 10]]), { exercise: "dumbbell-curl", set: 1, lines: [], skipped: true }]),
    session(MONDAY + 14 * DAY, "upper", sets("barbell-bench-press", [[185, 8]])),
    session(MONDAY - 60 * DAY, "upper", sets("barbell-bench-press", [[185, 8]])),
  );
  const { muscles } = progress(data, log, thisWeek + DAY);
  assert.deepEqual(muscles.map((m) => m.weekStart), ["2026-12-28", "2026-12-21", "2026-12-14", "2026-12-07", "2026-11-30", "2026-11-23", "2026-11-16", "2026-11-09", "2026-11-02"]);
  assert.equal(muscles[0].sets.chest, 2);
  assert.equal(muscles[0].sets.back, 1);
  assert.equal(muscles[0].sets.biceps, 0);
  assert.deepEqual(Object.keys(muscles[0].sets), Object.keys(data.muscles));
  assert.equal(muscles[1].sets.chest, 1);
  assert.equal(muscles.reduce((n, m) => n + m.sets.chest, 0), 3);
});

test("bodyweight, calendar, totals and each exercise's best", () => {
  let log = addWeighIn(emptyLog(), { at: MONDAY - DAY, pounds: 182 });
  log = addWeighIn(log, { at: MONDAY + 3 * DAY, pounds: 181.5 });
  log = addSession(log, session(MONDAY, "upper", [...sets("barbell-bench-press", [[185, 8], [205, 3]]), ...sets("dumbbell-curl", [[30, 12]])]));
  log = addSession(log, session(MONDAY + DAY, "lower", sets("ab-wheel-rollout", [[0, 12], [0, 15]])));
  log = addSession(log, session(MONDAY + 2 * DAY, "pull", sets("pull-up", [[0, 10], [10, 6]]), { bodyweight: 182 }));
  const p = progress(data, log, MONDAY + 4 * DAY);
  assert.deepEqual(p.bodyweight, [{ at: MONDAY - DAY, pounds: 182 }, { at: MONDAY + 3 * DAY, pounds: 181.5 }]);
  assert.deepEqual(p.calendar.map((c) => c.dayId), ["upper", "lower", "pull"]);
  assert.equal(p.totals.workouts, 3);
  assert.equal(p.totals.sets, 7);
  assert.equal(p.totals.volume, 185 * 8 + 205 * 3 + 30 * 12 + 182 * 10 + 192 * 6);
  const best = Object.fromEntries(p.exercises.map((e) => [e.id, e.best]));
  // Best by estimated 1-rep max: 185 × 8 = 234.3 beats 205 × 3 = 225.5.
  assert.deepEqual(best["barbell-bench-press"], { weight: 185, reps: 8, e1rm: 185 * (1 + 8 / 30) });
  // Reps-only: by reps.
  assert.deepEqual(best["ab-wheel-rollout"], { weight: 0, reps: 15, e1rm: 0 });
  // Pull-ups: 182 × 1.333 = 242.7 beats 192 × 1.2 = 230.4; the weight is the added weight.
  assert.deepEqual(best["pull-up"], { weight: 0, reps: 10, e1rm: 182 * (1 + 10 / 30) });
  assert.equal(p.exercises.find((e) => e.id === "pull-up").lastAt, MONDAY + 2 * DAY);
  assert.equal(best["lat-pulldown"], null);
});

test("exercise: points per session, records, and sessions newest first", () => {
  const log = logOf(
    session(MONDAY, "upper", [set("barbell-bench-press", 1, [[185, 8], [165, 4]]), set("barbell-bench-press", 2, [[185, 7]])]),
    session(MONDAY + 7 * DAY, "upper", [set("barbell-bench-press", 1, [[195, 6]]), { exercise: "barbell-bench-press", set: 2, lines: [], skipped: true }, set("barbell-bench-press", 3, [[185, 9]])]),
    session(MONDAY + 8 * DAY, "lower", sets("trap-bar-deadlift", [[225, 8]])),
  );
  const e = exercise(data, log, "barbell-bench-press");
  assert.deepEqual(e.points, [
    { at: MONDAY, e1rm: 185 * (1 + 8 / 30), weight: 185, reps: 8 },
    { at: MONDAY + 7 * DAY, e1rm: 185 * (1 + 9 / 30), weight: 185, reps: 9 },
  ]);
  assert.equal(e.records.weight, 195);
  assert.equal(e.records.e1rm, 185 * (1 + 9 / 30));
  assert.deepEqual(e.records.reps, [{ weight: 195, reps: 6, at: MONDAY + 7 * DAY }, { weight: 185, reps: 9, at: MONDAY + 7 * DAY }]);
  assert.deepEqual(e.sessions, [
    { at: MONDAY + 7 * DAY, sets: [{ set: 1, extra: false, lines: [{ weight: 195, reps: 6 }] }, { set: 3, extra: false, lines: [{ weight: 185, reps: 9 }] }] },
    { at: MONDAY, sets: [{ set: 1, extra: false, lines: [{ weight: 185, reps: 8 }, { weight: 165, reps: 4 }] }, { set: 2, extra: false, lines: [{ weight: 185, reps: 7 }] }] },
  ]);
  assert.deepEqual(exercise(data, log, "lat-pulldown"), { points: [], records: { weight: null, e1rm: null, reps: [] }, sessions: [] });
});

test("nothing throws on a malformed log or odd arguments", () => {
  for (const bad of [null, undefined, "x", 7, { sessions: [null, { id: "1" }], weighIns: "no" }]) {
    assert.equal(progress(data, bad, MONDAY).totals.workouts, 0);
    assert.deepEqual(exercise(data, bad, "barbell-bench-press").points, []);
    assert.equal(summary(data, bad, session(MONDAY), MONDAY).sets, 1);
    assert.equal(summary(data, bad, null, MONDAY).sets, 0);
  }
});
