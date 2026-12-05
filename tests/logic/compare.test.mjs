// Today beside last time, set by set (app/js/ui/compare.js): which of last
// time's sets goes beside which of today's.
import test from "node:test";
import assert from "node:assert/strict";
import { compareRows, lastBySet } from "../../app/js/ui/compare.js";

const line = (weight, reps) => ({ weight, reps });
const lastSet = (set, weight, reps, extra = false) => ({ set, extra, weight, reps, lines: [line(weight, reps)] });

test("last time's sets are matched by their own number, so a skipped set leaves a gap", () => {
  const last = { at: 1, sets: [lastSet(1, 45, 10), lastSet(3, 45, 8)] };
  const rows = compareRows([1, 2, 3].map((set) => ({ set, lines: [line(50, 12)] })), last);
  assert.deepEqual(rows.map((row) => [row.set, row.last?.[0].reps ?? null]), [[1, 10], [2, null], [3, 8]]);
});

test("a set last time had beyond today's comes after them, with nothing today", () => {
  const last = { at: 1, sets: [lastSet(1, 45, 10), lastSet(2, 45, 9), lastSet(3, 40, 12, true)] };
  const rows = compareRows([1, 2].map((set) => ({ set, lines: [line(50, 12)] })), last);
  assert.deepEqual(rows.map((row) => [row.set, row.lines === null, row.last[0].weight]), [[1, false, 45], [2, false, 45], [3, true, 40]]);
});

test("every line of a drop set is kept beside today's", () => {
  const last = { at: 1, sets: [{ set: 1, extra: false, weight: 185, reps: 8, lines: [line(185, 8), line(165, 4)] }] };
  assert.deepEqual(lastBySet(last).get(1).lines, [line(185, 8), line(165, 4)]);
});

test("a plan saved before sets carried a number counts them in order, from the first line", () => {
  const last = { at: 1, sets: [{ weight: 45, reps: 10 }, { weight: 50, reps: 8 }] };
  const sets = lastBySet(last);
  assert.deepEqual([...sets.keys()], [1, 2]);
  assert.deepEqual(sets.get(2).lines, [line(50, 8)]);
});

test("no last time gives today alone", () => {
  assert.deepEqual(compareRows([{ set: 1, lines: [line(20, 12)] }], null), [{ set: 1, lines: [line(20, 12)], last: null }]);
});
