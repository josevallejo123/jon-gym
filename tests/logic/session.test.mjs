// The workout being done and logged, through the same session the app uses,
// on the fixture data and the stand-in engine. Every case of BRIEF §11's
// first point that belongs to the app: the clock jumping forward, closing
// and reopening mid-set and mid-rest, a rest that ended while away, the
// three-hour drop; and Done, Adjust, a drop, a skip, an added set,
// calibration, the bodyweight ask, Finish and ending early.

import assert from "node:assert/strict";
import { test } from "node:test";

import { STORAGE_KEYS } from "../../app/js/config.js";
import { HOUR, MINUTE, SECOND, T0, newSession } from "./helpers.mjs";

// The workout as saved on the phone, and the sets logged in it so far.
const saved = (t) => JSON.parse(t.storage.getItem(STORAGE_KEYS.workout));
const sets = (t) => saved(t).session.sets;

// Done on the set, then Skip on the rest: `count` times.
function doneAndSkip(session, count = 1) {
  for (let turn = 0; turn < count; turn += 1) {
    session.done();
    session.skipRest();
  }
}

// One step forward whatever the step asks: a weight picked where it is
// calibrating, the bodyweight ask passed over, then the rest skipped.
function forward(session) {
  const view = session.view();
  if (view.askBodyweight) session.answerBodyweight(null);
  if (view.step.kind === "work" && view.weight === null) session.log({ lines: [{ weight: 40, reps: view.step.reps }] });
  else session.done();
  session.skipRest();
}

// From Start to the first working set of a day that opens on three warm-ups.
async function atFirstWorkingSet(options = {}) {
  const t = await newSession(options);
  t.session.start(options.day ?? "upper");
  for (let turn = 0; turn < 3; turn += 1) {
    t.session.log({});
    t.session.skipRest();
  }
  return t;
}

test("Start opens on the first warm-up, and Done on it starts its rest", async () => {
  const t = await newSession();
  t.session.start("upper");
  const view = t.session.view();
  assert.equal(view.step.kind, "warmup");
  assert.equal(view.phase, "set");
  t.session.done();
  const rest = t.session.view().rest;
  assert.equal(rest.kind, "rest");
  assert.equal(rest.remainingMs, 60 * SECOND);
  assert.deepEqual(t.events, ["started", "set-done"]);
});

test("warm-ups are tapped through but never logged", async () => {
  const t = await atFirstWorkingSet();
  assert.deepEqual(sets(t), []);
  assert.equal(t.session.view().step.kind, "work");
});

test("Done logs the target as the set's one line", async () => {
  const t = await atFirstWorkingSet();
  const { weight, step } = t.session.view();
  t.session.done();
  assert.deepEqual(sets(t), [{ exercise: "barbell-bench-press", set: 1, lines: [{ weight, reps: step.reps }] }]);
});

test("the clock jumping forward ends a rest by its timestamps, and says how long ago", async () => {
  const t = await atFirstWorkingSet();
  t.session.done();
  t.clock.advance(10 * MINUTE);
  t.session.sync();
  const view = t.session.view();
  assert.equal(view.phase, "set");
  assert.equal(view.step.set, 2);
  assert.equal(view.restEndedAgoMs, 10 * MINUTE - 150 * SECOND);
  assert.equal(t.events.at(-1), "rest-ended-away");
});

test("a rest that ends while he watches is not noted as away", async () => {
  const t = await atFirstWorkingSet();
  t.session.done();
  t.clock.advance(150 * SECOND);
  t.session.sync();
  assert.equal(t.events.at(-1), "rest-ended");
  assert.equal(t.session.view().restEndedAgoMs, null);
});

test("closing and reopening mid-set comes back to the same set", async () => {
  const t = await atFirstWorkingSet();
  const before = t.session.view();
  t.clock.advance(5 * MINUTE);
  const again = t.reopen();
  again.restore();
  assert.equal(again.active, true);
  assert.equal(again.view().stepIndex, before.stepIndex);
  assert.equal(again.view().phase, "set");
  assert.equal(again.view().elapsedMs, before.elapsedMs + 5 * MINUTE);
});

test("closing and reopening mid-rest keeps the countdown where the clock says", async () => {
  const t = await atFirstWorkingSet();
  t.session.done();
  t.clock.advance(30 * SECOND);
  const again = t.reopen();
  again.restore();
  assert.equal(again.view().phase, "rest");
  assert.equal(again.view().rest.remainingMs, 120 * SECOND);
});

test("a rest that ended while the app was closed opens on the next set, with a note", async () => {
  const t = await atFirstWorkingSet();
  t.session.done();
  t.clock.advance(200 * SECOND);
  const again = t.reopen();
  again.restore();
  assert.equal(again.view().phase, "set");
  assert.equal(again.view().step.set, 2);
  assert.equal(again.view().restEndedAgoMs, 50 * SECOND);
});

test("three hours after the last tap the workout is dropped, and what was logged is kept", async () => {
  const t = await atFirstWorkingSet();
  t.session.done();
  const lastTap = t.clock.now();
  t.clock.advance(3 * HOUR);
  const again = t.reopen();
  again.restore();
  assert.equal(again.active, false);
  assert.equal(saved(t), null);
  const [session] = t.logStore.load().sessions;
  assert.equal(session.finished, false);
  assert.equal(session.endedAt, lastTap);
  assert.equal(session.sets.length, 1);
});

test("the drop also happens while the app is open, through sync", async () => {
  const t = await atFirstWorkingSet();
  t.session.done();
  t.clock.advance(3 * HOUR);
  t.session.sync();
  assert.equal(t.session.active, false);
  assert.equal(t.events.at(-1), "dropped");
  assert.equal(t.logStore.load().sessions.length, 1);
});

test("a workout dropped before any working set leaves nothing in the log", async () => {
  const t = await newSession();
  t.session.start("upper");
  t.clock.advance(3 * HOUR);
  t.session.sync();
  assert.equal(t.logStore.load().sessions.length, 0);
});

test("Adjust logs another weight and reps, and the sets after it follow the weight used", async () => {
  const t = await atFirstWorkingSet();
  t.session.log({ lines: [{ weight: 175, reps: 9 }] });
  t.session.skipRest();
  assert.deepEqual(sets(t)[0].lines, [{ weight: 175, reps: 9 }]);
  assert.equal(t.session.view().weight, 175);
});

test("a drop is logged as a second line under the first", async () => {
  const t = await atFirstWorkingSet();
  t.session.log({ lines: [{ weight: 150, reps: 9 }, { weight: 130, reps: 1 }] });
  assert.deepEqual(sets(t)[0].lines, [{ weight: 150, reps: 9 }, { weight: 130, reps: 1 }]);
});

test("a skipped set is logged as skipped, with no lines, and the weight after it is unchanged", async () => {
  const t = await atFirstWorkingSet();
  const { weight } = t.session.view();
  t.session.log({ skipped: true });
  t.session.skipRest();
  assert.deepEqual(sets(t)[0], { exercise: "barbell-bench-press", set: 1, lines: [], skipped: true });
  assert.equal(t.session.view().weight, weight);
});

test("after the last planned set an extra set can be added, and it is logged as extra", async () => {
  const t = await atFirstWorkingSet();
  doneAndSkip(t.session);
  assert.equal(t.session.view().canAddSet, true);
  const { weight } = t.session.view();
  t.session.log({ lines: [{ weight, reps: 6 }], addSet: true });
  t.session.skipRest();
  const view = t.session.view();
  assert.equal(view.step.exercise, "barbell-bench-press");
  assert.equal(view.step.extra, true);
  t.session.done();
  assert.deepEqual(sets(t).at(-1), { exercise: "barbell-bench-press", set: 3, lines: [{ weight, reps: view.step.reps }], extra: true });
});

test("skipping a set that was added takes it away again", async () => {
  const t = await atFirstWorkingSet();
  doneAndSkip(t.session);
  const { weight } = t.session.view();
  t.session.log({ lines: [{ weight, reps: 6 }], addSet: true });
  t.session.skipRest();
  const length = t.session.view().steps.length;
  t.session.log({ skipped: true });
  assert.equal(t.session.view().steps.length, length - 1);
  assert.equal(sets(t).some((set) => set.extra), false);
  assert.equal(t.session.view().step.exercise, "pull-up");
});

test("calibrating: Done waits for a weight to be picked, and the next set follows it", async () => {
  // The stand-in has no history for the trap bar deadlift, so it calibrates.
  const t = await atFirstWorkingSet({ day: "lower" });
  const view = t.session.view();
  assert.equal(view.weight, null);
  t.session.done();
  assert.equal(t.session.view().stepIndex, view.stepIndex, "Done does nothing with no weight");
  t.session.log({ lines: [{ weight: 225, reps: 8 }] });
  t.session.skipRest();
  assert.equal(t.session.view().weight, 225);
});

test("calibrating warm-ups show no weight and are still tapped through", async () => {
  const t = await newSession();
  t.session.start("lower");
  assert.equal(t.session.view().step.kind, "warmup");
  assert.equal(t.session.view().weight, null);
  t.session.done();
  assert.equal(t.session.view().phase, "rest");
});

test("pull-ups ask for bodyweight once, on the first pull-up, and the answer is a weigh-in", async () => {
  const t = await atFirstWorkingSet();
  assert.equal(t.session.view().askBodyweight, false, "not asked before pull-ups");
  doneAndSkip(t.session, 2);
  assert.equal(t.session.view().step.exercise, "pull-up");
  assert.equal(t.session.view().askBodyweight, true);
  t.session.answerBodyweight(181.5);
  assert.equal(t.session.view().askBodyweight, false);
  assert.deepEqual(t.logStore.load().weighIns.map((entry) => entry.pounds), [181.5]);
  assert.equal(saved(t).session.bodyweight, 181.5);

  // The next workout with pull-ups does not ask again.
  t.session.end();
  t.session.start("upper");
  doneAndSkip(t.session, 5);
  assert.equal(t.session.view().step.exercise, "pull-up");
  assert.equal(t.session.view().askBodyweight, false);
});

test("not now to the bodyweight ask is kept for this workout only", async () => {
  const t = await atFirstWorkingSet();
  doneAndSkip(t.session, 2);
  t.session.answerBodyweight(null);
  assert.equal(t.session.view().askBodyweight, false);
  assert.deepEqual(t.logStore.load().weighIns, []);
});

test("a reps-only exercise is Done at its reps, with no weight to pick", async () => {
  const t = await newSession();
  t.session.start("upper");
  const steps = t.session.view().steps;
  const index = steps.findIndex((step) => step.exercise === "ab-wheel-rollout");
  while (t.session.view().stepIndex < index) forward(t.session);
  assert.equal(t.session.view().weight, 0);
  t.session.done();
  assert.deepEqual(sets(t).at(-1).lines, [{ weight: 0, reps: steps[index].reps }]);
});

test("Back one set returns to the set before and takes its log away", async () => {
  const t = await atFirstWorkingSet();
  t.session.done();
  t.session.stepBack();
  assert.equal(t.session.view().phase, "set");
  assert.equal(t.session.view().step.set, 1);
  assert.deepEqual(sets(t), []);
});

test("a pause stops the workout clock and the rest", async () => {
  const t = await atFirstWorkingSet();
  t.session.done();
  t.clock.advance(20 * SECOND);
  t.session.pause();
  const paused = t.session.view();
  t.clock.advance(10 * MINUTE);
  t.session.sync();
  assert.equal(t.session.view().rest.remainingMs, paused.rest.remainingMs);
  assert.equal(t.session.view().elapsedMs, paused.elapsedMs);
  t.session.resume();
  t.clock.advance(SECOND);
  assert.equal(t.session.view().rest.remainingMs, paused.rest.remainingMs - SECOND);
});

test("+15 s lengthens the rest by the data file's amount", async () => {
  const t = await atFirstWorkingSet();
  t.session.done();
  t.session.addRest();
  assert.equal(t.session.view().rest.remainingMs, (150 + 15) * SECOND);
});

test("the last Done finishes the workout: the session goes into the log, finished, with a summary", async () => {
  const t = await newSession();
  let finished = null;
  t.session.subscribe((event) => {
    if (event.type === "finished") finished = event;
  });
  t.session.start("upper");
  for (let turn = 0; turn < 100 && t.session.active; turn += 1) forward(t.session);
  assert.ok(finished);
  assert.ok(finished.summary.sets > 0);
  const [session] = t.logStore.load().sessions;
  assert.equal(session.finished, true);
  assert.equal(session.day, "upper");
  assert.equal(session.startedAt, T0);
  assert.equal(saved(t), null);
});

test("ending early keeps what was logged as an unfinished session ending now", async () => {
  const t = await atFirstWorkingSet();
  t.session.done();
  t.clock.advance(2 * MINUTE);
  t.session.end();
  assert.equal(t.session.active, false);
  const [session] = t.logStore.load().sessions;
  assert.equal(session.finished, false);
  assert.equal(session.endedAt, t.clock.now());
  assert.equal(t.events.at(-1), "ended");
});

test("ending before any working set keeps nothing", async () => {
  const t = await newSession();
  t.session.start("upper");
  t.session.end();
  assert.equal(t.logStore.load().sessions.length, 0);
});

test("a saved workout from a day the data no longer has is let go", async () => {
  const t = await atFirstWorkingSet();
  const state = saved(t);
  t.storage.setItem(STORAGE_KEYS.workout, JSON.stringify({ ...state, dayId: "gone" }));
  const again = t.reopen();
  again.restore();
  assert.equal(again.active, false);
});
