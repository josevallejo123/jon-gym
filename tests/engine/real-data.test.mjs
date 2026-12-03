// The engine on K1's real app/data/workouts.json (read, never written).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { addSession, emptyLog, loading, nextDay, plan, progress, summary, weightSteps } from "../../app/js/engine/index.js";
import { DAY, at } from "./helpers.mjs";

const data = JSON.parse(readFileSync(new URL("../../app/data/workouts.json", import.meta.url), "utf8"));
const DAYS = ["upper", "lower", "push", "pull", "legs"];

// A plausible weight for an exercise's first session: a step near the middle.
const startWeight = (id) => {
  const steps = weightSteps(data, id);
  return steps.length ? steps[Math.floor(steps.length / 3)] : 0;
};

// Two weeks, Monday to Friday, each day logged as planned, every set at the
// top of its range on the second week so targets go up.
function sampleLog() {
  let log = emptyLog();
  for (let week = 0; week < 2; week += 1) {
    DAYS.forEach((dayId, i) => {
      const startedAt = at(2026, 12, 7 + week * 7 + i);
      const targets = plan(data, log, dayId);
      const sets = [];
      for (const [id, target] of Object.entries(targets)) {
        const weight = target.weight ?? startWeight(id);
        target.reps.forEach((reps, n) => sets.push({ exercise: id, set: n + 1, lines: [{ weight, reps: week === 0 ? target.range[1] : reps }] }));
      }
      log = addSession(log, { id: String(startedAt), day: dayId, programme: data.programme.id, startedAt, endedAt: startedAt + 55 * 60000, finished: true, bodyweight: null, sets });
    });
  }
  return log;
}

test("the real data has the five days in order", () => {
  assert.deepEqual(data.days.map((d) => d.id), DAYS);
});

test("plan works for every day with an empty log: every exercise calibrates or starts at 0", () => {
  for (const dayId of DAYS) {
    const p = plan(data, emptyLog(), dayId);
    const day = data.days.find((d) => d.id === dayId);
    const planned = day.blocks.flatMap((b) => (b.slots ? b.slots.map((slot) => slot.exercise) : [b.exercise]));
    assert.deepEqual(Object.keys(p), planned, dayId);
    for (const [id, t] of Object.entries(p)) {
      assert.equal(t.change, "new", id);
      assert.equal(t.last, null, id);
      assert.ok(t.reps.every((r) => r === t.range[0]), id);
      const kind = data.equipment[data.exercises[id].equipment].kind;
      assert.equal(t.weight, kind === "reps" || kind === "bodyweight" ? 0 : null, id);
    }
  }
});

test("plan works for every day after a two-week sample log, with loadable targets", () => {
  const log = sampleLog();
  for (const dayId of DAYS) {
    for (const [id, t] of Object.entries(plan(data, log, dayId))) {
      assert.notEqual(t.change, "new", `${dayId} ${id}`);
      assert.ok(t.last && t.last.sets.length > 0, `${dayId} ${id}`);
      assert.notEqual(loading(data, id, t.weight), null, `${dayId} ${id} ${t.weight} must be loadable`);
      for (const w of t.warmups) assert.notEqual(loading(data, id, w.weight), null, `${dayId} ${id} warm-up ${w.weight}`);
    }
  }
  // Every set reached the top in week 1, so week 2 went up a step and holds there.
  const bench = plan(data, log, "upper")["barbell-bench-press"];
  assert.ok(bench.weight > startWeight("barbell-bench-press"));
  assert.equal(bench.change, "hold");
});

test("every exercise has weight steps, except the reps-only ones", () => {
  for (const [id, exercise] of Object.entries(data.exercises)) {
    const kind = data.equipment[exercise.equipment]?.kind;
    assert.ok(kind, `${id} has equipment with a kind`);
    if (kind === "reps") assert.deepEqual(weightSteps(data, id), [], id);
    else assert.ok(weightSteps(data, id).length > 0, id);
  }
});

test("nextDay cycles Upper, Lower, Push, Pull, Legs", () => {
  let log = emptyLog();
  for (let i = 0; i < 11; i += 1) {
    const dayId = nextDay(data, log);
    assert.equal(dayId, DAYS[i % 5]);
    const startedAt = at(2026, 12, 7) + i * DAY;
    const first = Object.keys(plan(data, log, dayId))[0];
    log = addSession(log, { id: String(startedAt), day: dayId, startedAt, sets: [{ exercise: first, set: 1, lines: [{ weight: startWeight(first), reps: 8 }] }] });
  }
});

test("a two-week log makes a full Progress and Finish without throwing", () => {
  const log = sampleLog();
  const p = progress(data, log, at(2026, 12, 19));
  assert.equal(p.totals.workouts, 10);
  assert.equal(p.streak.weeks, 2);
  assert.equal(p.exercises.length, Object.keys(data.exercises).length);
  const last = log.sessions[log.sessions.length - 1];
  const before = { ...log, sessions: log.sessions.slice(0, -1) };
  const s = summary(data, before, last, last.endedAt);
  assert.equal(s.streak.change, "up");
  assert.deepEqual(s.week, { done: 5, goal: data.weeklyGoal });
});
