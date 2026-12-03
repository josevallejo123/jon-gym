// The workout's state on its own, with no session or storage around it: the
// shape a new workout starts in, and the edges of its clock.

import assert from "node:assert/strict";
import { test } from "node:test";

import { DROP_AFTER_MS } from "../../app/js/config.js";
import * as workout from "../../app/js/logic/workout.js";
import { SECOND, T0, fixtureData } from "./helpers.mjs";

const data = fixtureData();
const begun = () => workout.begin({ dayId: "upper", plan: {}, programme: "block-1", bodyweight: 182, askBodyweight: false }, T0);

test("a new workout opens on its first step, with a session ready for the log (§3.5)", () => {
  const state = begun();
  assert.equal(state.stepIndex, 0);
  assert.equal(state.phase, "set");
  assert.deepEqual(state.session, { id: String(T0), day: "upper", programme: "block-1", startedAt: T0, endedAt: null, finished: false, bodyweight: 182, sets: [] });
});

test("a rest's time left is worked out from timestamps and never goes below zero", () => {
  const { state } = workout.completeSet(data, begun(), T0);
  assert.equal(workout.restRemainingMs(state, T0 + 10 * SECOND), 50 * SECOND);
  assert.equal(workout.restRemainingMs(state, T0 + 10 * 60 * SECOND), 0);
});

test("the drop comes exactly three hours after the last tap, not a moment before", () => {
  const { state } = workout.completeSet(data, begun(), T0);
  assert.notEqual(workout.sync(state, T0 + DROP_AFTER_MS - 1).event, "dropped");
  const dropped = workout.sync(state, T0 + DROP_AFTER_MS);
  assert.equal(dropped.event, "dropped");
  assert.equal(dropped.session.endedAt, T0);
});

test("a rest ending on its own does not count as a tap", () => {
  const { state } = workout.completeSet(data, begun(), T0);
  const { state: after } = workout.sync(state, T0 + 61 * SECOND);
  assert.equal(after.touchedAt, T0);
});

test("a saved workout fits only data that still has its day and steps", () => {
  assert.equal(workout.fits(data, begun()), true);
  assert.equal(workout.fits(data, { ...begun(), dayId: "gone" }), false);
  assert.equal(workout.fits(data, { ...begun(), stepIndex: 999 }), false);
});

test("a session with only skipped sets has no work in it", () => {
  assert.equal(workout.hasWork({ sets: [{ exercise: "x", set: 1, lines: [], skipped: true }] }), false);
  assert.equal(workout.hasWork({ sets: [{ exercise: "x", set: 1, lines: [{ weight: 0, reps: 8 }] }] }), true);
});
