// The order of a day's steps (§3.4) and its on-paper length (R1-6), from the
// data file alone. sequence.js imports nothing from the engine.

import assert from "node:assert/strict";
import { test } from "node:test";

import { buildSteps, middleOf, paperSeconds } from "../../app/js/logic/sequence.js";
import { fixtureData, readText } from "./helpers.mjs";

const data = fixtureData();
const brief = (steps) => steps.map((step) => `${step.kind}:${step.exercise}:${step.set}${step.restAfter ? `>${step.restAfter.kind}${step.restAfter.seconds}` : ""}`);

test("a day runs warm-ups, straight sets, supersets by round, then the finisher", () => {
  assert.deepEqual(brief(buildSteps(data, "upper")), [
    "warmup:barbell-bench-press:1>rest60",
    "warmup:barbell-bench-press:2>rest60",
    "warmup:barbell-bench-press:3>rest60",
    "work:barbell-bench-press:1>rest150",
    "work:barbell-bench-press:2>setup120",
    "warmup:pull-up:1>rest60",
    "work:pull-up:1>rest120",
    "work:pull-up:2>setup120",
    "work:incline-dumbbell-press:1>switch20",
    "work:lat-pulldown:1>rest90",
    "work:incline-dumbbell-press:2>switch20",
    "work:lat-pulldown:2>setup120",
    "work:cable-crossover:1>switch20",
    "work:ab-wheel-rollout:1>rest90",
    "work:cable-crossover:2>switch20",
    "work:ab-wheel-rollout:2>setup120",
    "work:swing-arm-lateral-raise:1>rest60",
    "work:swing-arm-lateral-raise:2",
  ]);
});

test("warm-ups and working sets are told apart, and each step knows its place", () => {
  const steps = buildSteps(data, "upper");
  assert.deepEqual(steps.slice(0, 5).map((step) => step.kind), ["warmup", "warmup", "warmup", "work", "work"]);
  const superset = steps.find((step) => step.blockKind === "superset");
  assert.equal(superset.place, 1);
  assert.equal(steps.findLast((step) => step.blockKind === "superset").place, 2);
  assert.equal(steps.at(-1).blockKind, "finisher");
  assert.equal(steps.at(-1).restAfter, null);
});

test("with no plan a working set aims for the middle of its range, at no weight", () => {
  const bench = buildSteps(data, "upper").find((step) => step.kind === "work");
  assert.equal(bench.reps, middleOf([6, 10]));
  assert.equal(bench.weight, null);
});

test("a plan sets each working set's reps and weight, and the warm-up weights", () => {
  const plan = {
    "barbell-bench-press": { weight: 185, reps: [7, 6], range: [6, 10], change: "up", last: null, warmups: [{ weight: 75, reps: 8 }, { weight: 110, reps: 5 }, { weight: 150, reps: 3 }] },
  };
  const steps = buildSteps(data, "upper", plan);
  assert.deepEqual(steps.slice(0, 3).map((step) => step.weight), [75, 110, 150]);
  assert.deepEqual(steps.slice(3, 5).map((step) => [step.weight, step.reps]), [[185, 7], [185, 6]]);
});

test("a set added through Adjust comes after the exercise's last planned set, with a rest before it", () => {
  const steps = buildSteps(data, "upper", {}, { "barbell-bench-press": 1 });
  const bench = steps.filter((step) => step.kind === "work" && step.exercise === "barbell-bench-press");
  assert.deepEqual(bench.map((step) => [step.set, Boolean(step.extra)]), [[1, false], [2, false], [3, true]]);
  assert.deepEqual(bench.map((step) => step.restAfter.kind), ["rest", "rest", "setup"]);
  assert.equal(steps.length, buildSteps(data, "upper").length + 1);
});

test("an unknown day has no steps", () => {
  assert.equal(buildSteps(data, "nowhere"), null);
});

test("the on-paper length adds the middle of each range at seconds per rep, doubled each side, and every rest", () => {
  // Upper, worked by hand: 175 reps of lifting at 3 s, and 1,310 s of rests.
  assert.equal(paperSeconds(data, "upper"), 175 * 3 + 1310);
  // Lower has two "each side" exercises, whose reps count twice.
  const lower = buildSteps(data, "lower");
  const lifting = lower.reduce((total, step) => total + (step.kind === "warmup" ? step.reps : middleOf(step.range)) * 3 * (step.each ? 2 : 1), 0);
  const rests = lower.reduce((total, step) => total + (step.restAfter?.seconds ?? 0), 0);
  assert.equal(paperSeconds(data, "lower"), lifting + rests);
  assert.ok(lower.some((step) => step.each === "side"));
});

test("sequence.js imports nothing from the engine", () => {
  assert.doesNotMatch(readText("app/js/logic/sequence.js"), /from\s+["'][^"']*engine/);
});
