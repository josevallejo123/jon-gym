// Changing a past workout (app/js/logic/past.js), with the engine's log
// functions around it as the app uses them, on the stand-in workouts so a
// change to the real programme never touches these.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { addSession, emptyLog, mergeLogs, progress } from "../../app/js/engine/index.js";
import { changeSet, exerciseGroups, inSuperset, openingFor } from "../../app/js/logic/past.js";

const data = JSON.parse(fs.readFileSync(new URL("../fixtures/data/workouts.json", import.meta.url), "utf8"));
const line = (weight, reps) => ({ weight, reps });
const set = (exercise, number, lines, extra = {}) => ({ exercise, set: number, lines, ...extra });
const STARTED = Date.UTC(2026, 11, 1, 18);

function upperDay() {
  return {
    id: String(STARTED),
    day: "upper",
    programme: "block-1",
    startedAt: STARTED,
    endedAt: STARTED + 3_600_000,
    finished: true,
    bodyweight: null,
    sets: [
      set("barbell-bench-press", 1, [line(95, 9)]),
      set("barbell-bench-press", 2, [line(95, 8), line(75, 4)]),
      set("cable-crossover", 1, [line(50, 5)]),
      set("swing-arm-lateral-raise", 1, [line(20, 8)]),
      set("cable-crossover", 2, [line(35, 6)]),
      set("ab-wheel-rollout", 1, [], { skipped: true }),
      set("old-exercise", 1, [line(10, 10)]),
      set("barbell-bench-press", 3, [line(95, 6)], { extra: true }),
    ],
  };
}

test("a workout's sets are grouped by exercise in the order they came up, without exercises the workouts no longer have", () => {
  const groups = exerciseGroups(data, upperDay());
  assert.deepEqual(groups.map((g) => g.exercise), ["barbell-bench-press", "cable-crossover", "swing-arm-lateral-raise", "ab-wheel-rollout"]);
  assert.deepEqual(groups[0].sets.map((s) => s.index), [0, 1, 7]);
  assert.deepEqual(groups[1].sets.map((s) => s.index), [2, 4]);
});

test("superset sets are rounds; main lifts are sets", () => {
  assert.equal(inSuperset(data, upperDay(), "cable-crossover"), true);
  assert.equal(inSuperset(data, upperDay(), "barbell-bench-press"), false);
});

test("changing a set changes that set alone, and keeps its exercise, number and extra mark", () => {
  const before = upperDay();
  const after = changeSet(before, 4, { lines: [line(30, 6)], addSet: false });
  assert.deepEqual(after.sets[4], set("cable-crossover", 2, [line(30, 6)]));
  assert.deepEqual(after.sets.filter((_, at) => at !== 4), before.sets.filter((_, at) => at !== 4));
  const { sets: _a, ...rest } = after;
  const { sets: _b, ...given } = before;
  assert.deepEqual(rest, given);
  const extra = changeSet(before, 7, { lines: [line(85, 8)] });
  assert.deepEqual(extra.sets[7], set("barbell-bench-press", 3, [line(85, 8)], { extra: true }));
});

test("a set can be skipped, and a skipped one brought back", () => {
  const skipped = changeSet(upperDay(), 0, { skipped: true });
  assert.deepEqual(skipped.sets[0], set("barbell-bench-press", 1, [], { skipped: true }));
  const back = changeSet(upperDay(), 5, { lines: [line(0, 20)] });
  assert.deepEqual(back.sets[5], set("ab-wheel-rollout", 1, [line(0, 20)]));
});

test("a skipped set opens on the nearest logged set of its exercise, or the day's rep range", () => {
  const workout = changeSet(upperDay(), 4, { skipped: true });
  assert.deepEqual(openingFor(data, workout, 4, 1), { weight: 50, reps: 5 });
  assert.deepEqual(openingFor(data, upperDay(), 5, 1), { weight: null, reps: data.days.find((d) => d.id === "upper").blocks[3].slots[1].reps[0] });
});

test("a change saved over the log replaces the workout, and survives the backup's merge either way round", () => {
  const log = addSession(emptyLog(), upperDay());
  const changed = addSession(log, changeSet(log.sessions[0], 4, { lines: [line(30, 6)] }));
  assert.equal(changed.sessions.length, 1);
  assert.deepEqual(changed.sessions[0].sets[4].lines, [line(30, 6)]);
  // The phone's copy is merged first and wins a tie; the set count never changes.
  assert.deepEqual(mergeLogs(changed, log), changed);
  assert.equal(changed.sessions[0].sets.length, log.sessions[0].sets.length);
});

test("XP and records are worked out again from the changed log", () => {
  const log = addSession(emptyLog(), upperDay());
  const lighter = addSession(log, changeSet(log.sessions[0], 0, { lines: [line(85, 9)] }));
  const now = STARTED + 86_400_000;
  assert.ok(progress(data, lighter, now).totals.volume < progress(data, log, now).totals.volume);
});
