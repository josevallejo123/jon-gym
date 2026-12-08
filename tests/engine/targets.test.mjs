import test from "node:test";
import assert from "node:assert/strict";
import { addSession, emptyLog, nextDay, plan } from "../../app/js/engine/index.js";
import { DAY, MONDAY, data, dayPlan, session, set, sets, logOf } from "./helpers.mjs";

const bench = (list) => sets("barbell-bench-press", list);
const target = (log, day, id) => plan(data, log, day)[id];

test("nextDay: Upper with no log, then Lower, Push, Pull, Legs and round again", () => {
  assert.equal(nextDay(data, emptyLog()), "upper");
  let log = emptyLog();
  const order = ["upper", "lower", "push", "pull", "legs", "upper"];
  for (let i = 0; i < 5; i += 1) {
    assert.equal(nextDay(data, log), order[i]);
    log = addSession(log, session(MONDAY + i * DAY, order[i]));
  }
  assert.equal(nextDay(data, log), "upper");
});

test("nextDay: a different day carries the order on from the day he did", () => {
  const log = logOf(session(MONDAY, "upper"), session(MONDAY + DAY, "pull"));
  assert.equal(nextDay(data, log), "legs");
});

test("nextDay: a session with nothing logged doesn't count (R1-10); one ended early does", () => {
  const empty = session(MONDAY + DAY, "lower", [{ exercise: "trap-bar-deadlift", set: 1, lines: [], skipped: true }]);
  assert.equal(nextDay(data, logOf(session(MONDAY, "upper"), empty)), "lower");
  const early = session(MONDAY + DAY, "lower", sets("trap-bar-deadlift", [[225, 8]]), { finished: false });
  assert.equal(nextDay(data, logOf(session(MONDAY, "upper"), early)), "push");
});

test("plan covers every exercise of the day with its range and set count", () => {
  for (const day of data.days) {
    const p = plan(data, emptyLog(), day.id);
    const expected = dayPlan(day.id);
    assert.deepEqual(Object.keys(p), expected.map((e) => e.exercise));
    for (const e of expected) {
      assert.deepEqual(p[e.exercise].range, e.reps);
      assert.equal(p[e.exercise].reps.length, e.sets);
    }
  }
  assert.deepEqual(plan(data, emptyLog(), "nope"), {});
});

test("calibration: no target weight, warm-ups show reps only, reps at the bottom of the range", () => {
  const t = target(emptyLog(), "upper", "barbell-bench-press");
  assert.deepEqual(t, {
    weight: null,
    reps: [6, 6, 6, 6],
    range: [6, 10],
    change: "new",
    last: null,
    warmups: [{ weight: null, reps: 8 }, { weight: null, reps: 5 }, { weight: null, reps: 3 }],
  });
  const row = target(emptyLog(), "upper", "barbell-bent-over-row");
  assert.deepEqual(row.warmups, [{ weight: null, reps: 5 }]);
  assert.deepEqual(target(emptyLog(), "upper", "lat-pulldown").warmups, []);
});

test("after calibration the weight holds and each set asks for last time plus one", () => {
  const log = logOf(session(MONDAY, "upper", bench([[185, 8], [185, 8], [185, 7], [185, 6]])));
  const t = target(log, "upper", "barbell-bench-press");
  assert.equal(t.weight, 185);
  assert.equal(t.change, "hold");
  assert.deepEqual(t.reps, [9, 9, 8, 7]);
  const lastSet = (n, reps) => ({ set: n, extra: false, weight: 185, reps, lines: [{ weight: 185, reps }] });
  assert.deepEqual(t.last, { at: MONDAY, sets: [lastSet(1, 8), lastSet(2, 8), lastSet(3, 7), lastSet(4, 6)] });
});

test("last time keeps each set's number, every line of a drop, and marks an added set", () => {
  const sets = [
    set("barbell-bench-press", 1, [[185, 8], [165, 4]]),
    { exercise: "barbell-bench-press", set: 2, lines: [], skipped: true },
    set("barbell-bench-press", 3, [[185, 7]]),
    set("barbell-bench-press", 4, [[185, 6]]),
    set("barbell-bench-press", 5, [[175, 9]], { extra: true }),
  ];
  const { last } = target(logOf(session(MONDAY, "upper", sets)), "upper", "barbell-bench-press");
  assert.deepEqual(
    last.sets.map((s) => [s.set, s.extra, s.weight, s.reps, s.lines.length]),
    [[1, false, 185, 8, 2], [3, false, 185, 7, 1], [4, false, 185, 6, 1], [5, true, 175, 9, 1]],
  );
  assert.deepEqual(last.sets[0].lines, [{ weight: 185, reps: 8 }, { weight: 165, reps: 4 }]);
});

test("hold keeps each set's target inside the range", () => {
  const log = logOf(session(MONDAY, "upper", bench([[185, 10], [185, 10], [185, 10], [185, 4]])));
  const t = target(log, "upper", "barbell-bench-press");
  assert.deepEqual(t.reps, [10, 10, 10, 6]);
  assert.equal(t.change, "hold");
});

test("up: every planned set at the top of the range goes up one real step and back to the bottom", () => {
  const log = logOf(session(MONDAY, "upper", bench([[185, 10], [185, 10], [185, 11], [185, 10]])));
  const t = target(log, "upper", "barbell-bench-press");
  assert.equal(t.weight, 195);
  assert.deepEqual(t.reps, [6, 6, 6, 6]);
  assert.equal(t.change, "up");
  // Warm-ups: 40, 60 and 80% of 195, rounded down to what the bar can make.
  assert.deepEqual(t.warmups, [{ weight: 75, reps: 8 }, { weight: 115, reps: 5 }, { weight: 155, reps: 3 }]);
});

test("up skips totals the plates can't make: 165 → 185, 235 → 255, 305 → 325", () => {
  for (const [from, to] of [[165, 185], [235, 255], [305, 325], [355, 375]]) {
    const log = logOf(session(MONDAY, "upper", bench(Array(4).fill([from, 10]))));
    assert.equal(target(log, "upper", "barbell-bench-press").weight, to, `${from}`);
  }
});

test("past the top of the equipment the weight stays and only the reps target rises", () => {
  const log = logOf(session(MONDAY, "upper", bench(Array(4).fill([375, 10]))));
  const t = target(log, "upper", "barbell-bench-press");
  assert.equal(t.weight, 375);
  assert.equal(t.change, "hold");
  assert.deepEqual(t.reps, [11, 11, 11, 11]);
});

test("no up when a set was skipped, the workout ended early, or a set dropped weight", () => {
  const skipped = [...bench([[185, 10], [185, 10], [185, 10]]), { exercise: "barbell-bench-press", set: 4, lines: [], skipped: true }];
  assert.equal(target(logOf(session(MONDAY, "upper", skipped)), "upper", "barbell-bench-press").change, "hold");
  const early = bench([[185, 10], [185, 10]]);
  assert.equal(target(logOf(session(MONDAY, "upper", early, { finished: false })), "upper", "barbell-bench-press").change, "hold");
  const lighter = bench([[185, 10], [185, 10], [185, 10], [165, 12]]);
  const t = target(logOf(session(MONDAY, "upper", lighter)), "upper", "barbell-bench-press");
  assert.equal(t.change, "hold");
  assert.equal(t.weight, 185);
});

test("extra sets don't count toward going up, and a drop line doesn't spoil the first", () => {
  const withExtra = [...bench(Array(4).fill([185, 10])), set("barbell-bench-press", 5, [[185, 4]], { extra: true })];
  assert.equal(target(logOf(session(MONDAY, "upper", withExtra)), "upper", "barbell-bench-press").weight, 195);
  const withDrop = [...bench(Array(3).fill([185, 10])), set("barbell-bench-press", 4, [[185, 10], [135, 5]])];
  assert.equal(target(logOf(session(MONDAY, "upper", withDrop)), "upper", "barbell-bench-press").weight, 195);
});

test("the working weight is the one most planned sets used, the heavier on a tie", () => {
  const most = bench([[185, 8], [195, 6], [195, 6], [195, 5]]);
  assert.equal(target(logOf(session(MONDAY, "upper", most)), "upper", "barbell-bench-press").weight, 195);
  const tie = bench([[185, 8], [185, 8], [195, 6], [195, 6]]);
  assert.equal(target(logOf(session(MONDAY, "upper", tie)), "upper", "barbell-bench-press").weight, 195);
});

test("down: two sessions in a row at one weight with a set below the range drop one step", () => {
  const low = bench([[225, 6], [225, 5], [225, 5], [225, 4]]);
  const once = logOf(session(MONDAY, "upper", low));
  assert.equal(target(once, "upper", "barbell-bench-press").change, "hold");
  const twice = addSession(once, session(MONDAY + 7 * DAY, "upper", low));
  const t = target(twice, "upper", "barbell-bench-press");
  assert.equal(t.weight, 215);
  assert.equal(t.change, "down");
  assert.deepEqual(t.reps, [7, 6, 6, 6]);
});

test("down needs both sessions at the same weight, so it never drops twice running", () => {
  const log = logOf(
    session(MONDAY, "upper", bench(Array(4).fill([225, 5]))),
    session(MONDAY + 7 * DAY, "upper", bench(Array(4).fill([225, 5]))),
    session(MONDAY + 14 * DAY, "upper", bench(Array(4).fill([215, 5]))),
  );
  const t = target(log, "upper", "barbell-bench-press");
  assert.equal(t.weight, 215);
  assert.equal(t.change, "hold");
});

test("a weight typed in off the steps holds as logged, and goes up or down to the next real step", () => {
  const crossover = (list) => sets("cable-crossover", list);
  const once = logOf(session(MONDAY, "push", crossover([[50, 5], [30, 6], [30, 9]])));
  const held = target(once, "push", "cable-crossover");
  assert.equal(held.weight, 30);
  assert.equal(held.change, "hold");
  assert.deepEqual(held.reps, [12, 12, 12]);
  const top = logOf(session(MONDAY, "push", crossover([[30, 15], [30, 15], [30, 15]])));
  assert.equal(target(top, "push", "cable-crossover").weight, 35);
  const low = crossover([[30, 6], [30, 6], [30, 6]]);
  const twice = logOf(session(MONDAY, "push", low), session(MONDAY + 7 * DAY, "push", low));
  assert.equal(target(twice, "push", "cable-crossover").weight, 25);
});

test("down skips unloadable totals and stops at the bar", () => {
  const at = (w) => logOf(session(MONDAY, "upper", bench(Array(4).fill([w, 4]))), session(MONDAY + 7 * DAY, "upper", bench(Array(4).fill([w, 4]))));
  assert.equal(target(at(185), "upper", "barbell-bench-press").weight, 165);
  const bar = target(at(45), "upper", "barbell-bench-press");
  assert.equal(bar.weight, 45);
  assert.equal(bar.change, "hold");
});

test("progression is per exercise across days, with today's range and set count", () => {
  // The swing-arm lateral raise: the Upper finisher, then Push's superset.
  const log = logOf(session(MONDAY, "upper", sets("swing-arm-lateral-raise", [[25, 20], [25, 20], [25, 20]])));
  const push = target(log, "push", "swing-arm-lateral-raise");
  assert.equal(push.weight, 30);
  assert.equal(push.change, "up");
  assert.deepEqual(push.reps, [12, 12, 12]);
  // The seated leg curl: Lower, then Legs.
  const curl = logOf(session(MONDAY, "lower", sets("seated-leg-curl", [[60, 11], [60, 10], [60, 9]])));
  const legs = target(curl, "legs", "seated-leg-curl");
  assert.deepEqual([legs.weight, legs.reps, legs.change], [60, [12, 11, 10], "hold"]);
});

test("horn, pair and dumbbell steps go up by what the equipment can make", () => {
  const log = logOf(session(MONDAY, "push", [
    ...sets("cable-crossover", [[40, 15], [40, 15], [40, 15]]),
    ...sets("dumbbell-skull-crusher", [[25, 12], [25, 12], [25, 12]]),
  ]), session(MONDAY + DAY, "upper", sets("lat-pulldown", [[95, 12], [95, 12], [95, 12]])));
  assert.equal(target(log, "push", "cable-crossover").weight, 45);
  assert.equal(target(log, "push", "dumbbell-skull-crusher").weight, 30);
  assert.equal(target(log, "upper", "lat-pulldown").weight, 100);
});

test("warm-ups round down to what the equipment can make, and never below the lightest", () => {
  const log = logOf(session(MONDAY, "upper", [...bench(Array(4).fill([95, 8])), ...sets("barbell-bent-over-row", Array(4).fill([135, 8]))]));
  // 40% of 95 is 38: below the bar, so the bar alone.
  assert.deepEqual(plan(data, log, "upper")["barbell-bench-press"].warmups.map((w) => w.weight), [45, 45, 75]);
  // 70% of 135 is 94.5: 75.
  assert.deepEqual(plan(data, log, "upper")["barbell-bent-over-row"].warmups, [{ weight: 75, reps: 5 }]);
  const landmine = logOf(session(MONDAY, "pull", sets("landmine-one-arm-row", [[35, 10], [35, 10], [35, 10]])));
  // 70% of 35 is 24.5 on one horn: 20.
  assert.deepEqual(plan(data, landmine, "pull")["landmine-one-arm-row"].warmups, [{ weight: 20, reps: 5 }]);
});

test("pull-ups start at bodyweight with an easy set, and add 5 lb once all four sets reach 10", () => {
  const first = target(emptyLog(), "pull", "pull-up");
  assert.equal(first.weight, 0);
  assert.equal(first.change, "new");
  assert.deepEqual(first.warmups, [{ weight: 0, reps: 5 }]);
  const close = logOf(session(MONDAY, "pull", sets("pull-up", [[0, 10], [0, 10], [0, 10], [0, 9]])));
  assert.equal(target(close, "pull", "pull-up").weight, 0);
  assert.deepEqual(target(close, "pull", "pull-up").reps, [10, 10, 10, 10]);
  const there = logOf(session(MONDAY, "pull", sets("pull-up", Array(4).fill([0, 10]))));
  const t = target(there, "pull", "pull-up");
  assert.equal(t.weight, 5);
  assert.equal(t.change, "up");
  assert.deepEqual(t.warmups, [{ weight: 0, reps: 5 }]);
  const later = logOf(session(MONDAY, "pull", sets("pull-up", Array(4).fill([25, 10]))));
  assert.equal(target(later, "pull", "pull-up").weight, 30);
});

test("reps-only: a set that reached its target asks for one more next time, with no upper limit", () => {
  assert.deepEqual(target(emptyLog(), "lower", "ab-wheel-rollout"), {
    weight: 0, reps: [8, 8, 8], range: [8, 12], change: "new", last: null, warmups: [],
  });
  let log = logOf(session(MONDAY, "lower", sets("ab-wheel-rollout", [[0, 12], [0, 10], [0, 7]])));
  assert.deepEqual(target(log, "lower", "ab-wheel-rollout").reps, [13, 11, 8]);
  // Next time: set 1 reached 13 → 14; set 2 fell short of 11 → stays 11; set 3 did 15 → 16.
  log = addSession(log, session(MONDAY + 7 * DAY, "lower", sets("ab-wheel-rollout", [[0, 13], [0, 10], [0, 15]])));
  const t = target(log, "lower", "ab-wheel-rollout");
  assert.deepEqual(t.reps, [14, 11, 16]);
  assert.equal(t.weight, 0);
  assert.equal(t.change, "hold");
  // Far past the top of the range.
  log = addSession(log, session(MONDAY + 14 * DAY, "lower", sets("ab-wheel-rollout", [[0, 30], [0, 30], [0, 30]])));
  assert.deepEqual(target(log, "lower", "ab-wheel-rollout").reps, [31, 31, 31]);
});

test("plan never throws on a malformed log", () => {
  for (const bad of [null, "x", { sessions: [{ id: "1", day: "upper", startedAt: 1, sets: [{ exercise: "barbell-bench-press", set: 1, lines: [{ weight: -5, reps: 8 }] }] }] }]) {
    assert.equal(plan(data, bad, "upper")["barbell-bench-press"].weight, null);
  }
});
