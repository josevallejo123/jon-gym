import test from "node:test";
import assert from "node:assert/strict";
import { emptyLog, recordsFor, summary } from "../../app/js/engine/index.js";
import { DAY, MONDAY, data, session, set, sets, logOf } from "./helpers.mjs";

const line = (weight, reps) => ({ weight, reps });
const today = (list = []) => session(MONDAY + 7 * DAY, "upper", list);

test("no earlier best, no record: calibration sets none", () => {
  assert.deepEqual(recordsFor(data, emptyLog(), today(), "barbell-bench-press", line(185, 8)), []);
});

test("a first session calibrates: a set that beats an earlier set of it is still no record", () => {
  const s = today(sets("barbell-bench-press", [[135, 8]]));
  assert.deepEqual(recordsFor(data, emptyLog(), s, "barbell-bench-press", line(185, 8)), []);
  const first = session(MONDAY, "upper", sets("barbell-bench-press", [[135, 8], [185, 8], [185, 9]]));
  assert.deepEqual(summary(data, emptyLog(), first, first.endedAt).records, []);
});

test("heaviest weight, most reps at a weight, and best estimated 1-rep max", () => {
  const log = logOf(session(MONDAY, "upper", sets("barbell-bench-press", [[185, 8], [185, 7]])));
  const s = today();
  // The best so far: 185 × 8, an estimated 234.3.
  assert.deepEqual(recordsFor(data, log, s, "barbell-bench-press", line(195, 6)), ["weight"]); // 234.0
  assert.deepEqual(recordsFor(data, log, s, "barbell-bench-press", line(195, 7)), ["weight", "e1rm"]); // 240.5
  assert.deepEqual(recordsFor(data, log, s, "barbell-bench-press", line(185, 9)), ["reps", "e1rm"]);
  assert.deepEqual(recordsFor(data, log, s, "barbell-bench-press", line(185, 8)), []);
  assert.deepEqual(recordsFor(data, log, s, "barbell-bench-press", line(165, 12)), []); // 231.0
});

test("Epley decides the 1-rep max record", () => {
  // 185 × 8 → 234.33. 165 × 12 → 231: not a record. 165 × 13 → 236.5: a record.
  const log = logOf(session(MONDAY, "upper", sets("barbell-bench-press", [[185, 8]])));
  assert.deepEqual(recordsFor(data, log, today(), "barbell-bench-press", line(165, 13)), ["e1rm"]);
});

test("records count the session's earlier sets", () => {
  const log = logOf(session(MONDAY, "upper", sets("barbell-bench-press", [[185, 8]])));
  const s = today(sets("barbell-bench-press", [[195, 6]]));
  assert.deepEqual(recordsFor(data, log, s, "barbell-bench-press", line(195, 6)), []);
  assert.deepEqual(recordsFor(data, log, s, "barbell-bench-press", line(195, 7)), ["reps", "e1rm"]);
});

test("a session that already holds the set, as the same line, leaves it out", () => {
  const log = logOf(session(MONDAY, "upper", sets("barbell-bench-press", [[185, 8]])));
  const s = today(sets("barbell-bench-press", [[195, 6]]));
  assert.deepEqual(recordsFor(data, log, s, "barbell-bench-press", s.sets[0].lines[0]), ["weight"]);
});

test("only first lines count, and a line of 0 reps sets nothing", () => {
  const log = logOf(session(MONDAY, "upper", [set("barbell-bench-press", 1, [[185, 8], [225, 1]])]));
  assert.deepEqual(recordsFor(data, log, today(), "barbell-bench-press", line(195, 3)), ["weight"]);
  assert.deepEqual(recordsFor(data, log, today(), "barbell-bench-press", line(315, 0)), []);
});

test("pull-ups: the weight record is the added weight, the 1-rep max adds bodyweight", () => {
  const log = logOf(session(MONDAY, "pull", sets("pull-up", [[0, 10]]), { bodyweight: 180 }));
  const s = session(MONDAY + 7 * DAY, "pull", [], { bodyweight: 180 });
  assert.deepEqual(recordsFor(data, log, s, "pull-up", line(5, 8)), ["weight"]); // 185 × 1.267 = 234.3 < 180 × 1.333 = 240
  assert.deepEqual(recordsFor(data, log, s, "pull-up", line(5, 10)), ["weight", "e1rm"]);
  assert.deepEqual(recordsFor(data, log, s, "pull-up", line(0, 11)), ["reps", "e1rm"]);
});

test("reps-only exercises set only reps records", () => {
  const log = logOf(session(MONDAY, "lower", sets("ab-wheel-rollout", [[0, 10]])));
  assert.deepEqual(recordsFor(data, log, session(MONDAY + DAY, "lower"), "ab-wheel-rollout", line(0, 11)), ["reps"]);
});

test("summary lists one record per exercise and kind, the last one set", () => {
  const log = logOf(session(MONDAY, "upper", sets("barbell-bench-press", [[185, 8]])));
  const s = today(sets("barbell-bench-press", [[195, 6], [195, 7], [185, 8]])); // set 3 sets nothing
  const result = summary(data, log, s, s.endedAt);
  assert.deepEqual(result.records, [
    { exerciseId: "barbell-bench-press", kind: "weight", weight: 195, reps: 6 },
    { exerciseId: "barbell-bench-press", kind: "reps", weight: 195, reps: 7 },
    { exerciseId: "barbell-bench-press", kind: "e1rm", weight: 195, reps: 7 },
  ]);
});

test("recordsFor never throws on junk", () => {
  for (const bad of [null, "x", { sessions: "y" }]) assert.deepEqual(recordsFor(data, bad, today(), "barbell-bench-press", line(185, 8)), []);
  assert.deepEqual(recordsFor(data, emptyLog(), null, "barbell-bench-press", line(185, 8)), []);
  assert.deepEqual(recordsFor(data, emptyLog(), today(), "barbell-bench-press", null), []);
});
