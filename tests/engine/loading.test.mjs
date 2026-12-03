import test from "node:test";
import assert from "node:assert/strict";
import { loading, weightSteps } from "../../app/js/engine/index.js";
import { data } from "./helpers.mjs";

// BRIEF §4, literally.
const PER_SIDE = [0, 10, 15, 25, 35, 40, 45, 50, 55, 60, 70, 75, 80, 85, 90, 95, 105, 110, 115, 120, 125, 130, 140, 150, 155, 165];
const BARBELL = [45, 65, 75, 95, 115, 125, 135, 145, 155, 165, 185, 195, 205, 215, 225, 235, 255, 265, 275, 285, 295, 305, 325, 345, 355, 375];
const UNLOADABLE = [55, 85, 105, 175, 245, 315, 335, 365];
const DIAL = [5, 7.5, 10, 12.5, 15, 17.5, 20, 22.5, 25, 30, 35, 40, 45, 50, 52.5];

const sum = (plates) => plates.reduce((a, b) => a + b, 0);

test("barbell: the 26 totals of BRIEF §4", () => {
  assert.deepEqual(weightSteps(data, "barbell-bench-press"), BARBELL);
  for (const total of UNLOADABLE) assert.ok(!BARBELL.includes(total));
});

test("barbell: every total from 45 to 375, loadable or not", () => {
  for (let total = 45; total <= 375; total += 5) {
    const result = loading(data, "barbell-bench-press", total);
    if (BARBELL.includes(total)) {
      assert.equal(result.kind, "barbell", `${total}`);
      assert.equal(45 + 2 * sum(result.perSide), total, `${total}`);
      assert.deepEqual(result.perSide, [...result.perSide].sort((a, b) => b - a), `${total} heaviest first`);
    } else {
      assert.equal(result, null, `${total} can't be loaded`);
    }
  }
  for (const total of [40, 380, 400, 186, 185.5, NaN, null, "185"]) assert.equal(loading(data, "barbell-bench-press", total), null);
});

test("barbell: the plates for some totals, by search with the fewest plates", () => {
  assert.deepEqual(loading(data, "barbell-bench-press", 45), { kind: "barbell", perSide: [] });
  assert.deepEqual(loading(data, "barbell-bench-press", 145), { kind: "barbell", perSide: [35, 15] }); // 50 a side: 35 + 15 beats 25 + 15 + 10
  assert.deepEqual(loading(data, "barbell-bench-press", 185), { kind: "barbell", perSide: [45, 25] });
  assert.deepEqual(loading(data, "barbell-bench-press", 375), { kind: "barbell", perSide: [45, 35, 35, 25, 15, 10] });
  // A tie on plate count goes to the heaviest plates first: 60 a side is 45 + 15, not 35 + 25.
  assert.deepEqual(loading(data, "barbell-bench-press", 165), { kind: "barbell", perSide: [45, 15] });
  // 70 a side (185) is 45 + 25 or 35 + 35, two plates either way: heaviest first wins, as above.
});

test("trap bar: the per-side sums plus 40, up to 370", () => {
  assert.deepEqual(weightSteps(data, "trap-bar-deadlift"), PER_SIDE.map((s) => 40 + 2 * s));
  assert.deepEqual(loading(data, "trap-bar-deadlift", 40), { kind: "barbell", perSide: [] });
  assert.deepEqual(loading(data, "trap-bar-deadlift", 140), { kind: "barbell", perSide: [35, 15] });
  assert.equal(loading(data, "trap-bar-deadlift", 45), null);
  assert.equal(Math.max(...weightSteps(data, "trap-bar-deadlift")), 370);
});

test("one horn: 0, then every 5 from 10 to 330 except 325", () => {
  const steps = weightSteps(data, "lat-pulldown");
  const expected = [0];
  for (let w = 10; w <= 330; w += 5) if (w !== 325) expected.push(w);
  assert.deepEqual(steps, expected);
  for (const id of ["landmine-one-arm-row", "swing-arm-lateral-raise", "leg-extension", "seated-leg-curl"]) assert.deepEqual(weightSteps(data, id), expected);
  assert.deepEqual(loading(data, "lat-pulldown", 0), { kind: "horn", plates: [] });
  assert.deepEqual(loading(data, "lat-pulldown", 45), { kind: "horn", plates: [45] });
  assert.deepEqual(loading(data, "lat-pulldown", 50), { kind: "horn", plates: [35, 15] });
  assert.deepEqual(loading(data, "lat-pulldown", 20), { kind: "horn", plates: [10, 10] });
  assert.deepEqual(loading(data, "lat-pulldown", 330), { kind: "horn", plates: [45, 45, 35, 35, 35, 35, 25, 25, 15, 15, 10, 10] });
  for (const w of [5, 325, 335, 12.5]) assert.equal(loading(data, "lat-pulldown", w), null);
  for (const w of expected) assert.equal(sum(loading(data, "lat-pulldown", w).plates), w);
});

test("both cables: the barbell's per-side sums on each horn", () => {
  assert.deepEqual(weightSteps(data, "cable-crossover"), PER_SIDE);
  assert.deepEqual(loading(data, "cable-crossover", 0), { kind: "pair", plates: [] });
  assert.deepEqual(loading(data, "cable-crossover", 25), { kind: "pair", plates: [25] });
  assert.deepEqual(loading(data, "cable-crossover", 50), { kind: "pair", plates: [35, 15] });
  assert.equal(loading(data, "cable-crossover", 20), null);
  assert.equal(loading(data, "cable-crossover", 170), null);
});

test("dumbbells: the dial steps", () => {
  assert.deepEqual(weightSteps(data, "dumbbell-curl"), DIAL);
  assert.deepEqual(loading(data, "dumbbell-curl", 37.5), null);
  assert.deepEqual(loading(data, "dumbbell-curl", 22.5), { kind: "dumbbell", dial: 22.5 });
  assert.deepEqual(loading(data, "dumbbell-curl", 52.5), { kind: "dumbbell", dial: 52.5 });
  assert.equal(loading(data, "dumbbell-curl", 55), null);
});

test("pull-ups: bodyweight, then a dumbbell's dial steps", () => {
  assert.deepEqual(weightSteps(data, "pull-up"), [0, ...DIAL]);
  assert.deepEqual(loading(data, "pull-up", 0), { kind: "bodyweight", added: 0 });
  assert.deepEqual(loading(data, "pull-up", 10), { kind: "bodyweight", added: 10 });
  assert.equal(loading(data, "pull-up", 2.5), null);
});

test("reps-only exercises have no steps and no weight", () => {
  assert.deepEqual(weightSteps(data, "ab-wheel-rollout"), []);
  assert.deepEqual(weightSteps(data, "hanging-knee-raise"), []);
  assert.deepEqual(loading(data, "ab-wheel-rollout", 0), { kind: "reps" });
});

test("an unknown exercise or broken data never throws", () => {
  assert.deepEqual(weightSteps(data, "nope"), []);
  assert.equal(loading(data, "nope", 45), null);
  assert.deepEqual(weightSteps(null, "barbell-bench-press"), []);
  assert.deepEqual(weightSteps({ exercises: { x: { equipment: "b" } }, equipment: { b: { kind: "barbell", bar: 45 } } }, "x"), [45]);
});

test("loadings are fresh arrays the caller may change", () => {
  loading(data, "barbell-bench-press", 185).perSide.push(99);
  assert.deepEqual(loading(data, "barbell-bench-press", 185).perSide, [45, 25]);
});
