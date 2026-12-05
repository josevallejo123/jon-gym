// One workout in progress: the state, the clock, the save, and the log it
// ends up in. Every change is saved before anyone is told about it, so
// closing the app at any moment loses nothing. No DOM.
//
// The engine is passed in (the app hands over js/engine/index.js; the logic
// tests a fake), and so is the log's store. The session being logged goes into
// the log with the engine's addSession when he finishes, when he ends the
// workout, and when it is dropped three hours after his last tap. That last
// can happen at launch, before any screen listens, so it is done here.

import { findDay, kindOf } from "./sequence.js";
import * as workout from "./workout.js";

// Pull-ups ask once for his bodyweight (R1-8): when the log has no weigh-in
// and no earlier session with pull-ups in it, which is what an ask that was
// passed over leaves behind. Nothing else needs remembering.
function needsBodyweight(data, log, steps) {
  const isBodyweight = (exerciseId) => kindOf(data, exerciseId) === "bodyweight";
  const today = steps.some((step) => isBodyweight(step.exercise));
  const before = log.sessions.some((session) => session.sets.some((set) => isBodyweight(set.exercise)));
  return today && log.weighIns.length === 0 && !before;
}

export const latestBodyweight = (log) => log.weighIns.at(-1)?.pounds ?? null;

export function createSession({ data, store, logStore, engine, clock }) {
  let state = null;
  const listeners = new Set();

  function tell(event) {
    listeners.forEach((listener) => listener(event));
  }

  function save(nextState, event) {
    state = nextState;
    store.saveWorkout(state);
    if (event) tell(event);
  }

  // Keeps what was logged. A session with no working set done is left out:
  // it would count for nothing (R1-10).
  function keep(session) {
    if (!workout.hasWork(session)) return null;
    const log = engine.addSession(logStore.load(), session);
    logStore.save(log);
    return log;
  }

  function finish(result) {
    const logBefore = logStore.load();
    const { session, elapsedMs } = result.finished;
    const summary = workout.hasWork(session) ? engine.summary(data, logBefore, session, clock.now()) : null;
    keep(session);
    save(null, { type: "finished", elapsedMs, summary });
  }

  function apply(result, type) {
    if (result.finished) finish(result);
    else if (result.state !== state) save(result.state, { type });
  }

  function act(change, type) {
    if (state === null) return;
    const next = change(state, clock.now());
    if (next !== state) save(next, { type });
  }

  // A working set's records are worked out against the log and the sets
  // already logged in this workout, before this one is added to them.
  function logSet(entry) {
    const steps = workout.stepsOf(data, state);
    const step = steps[state.stepIndex];
    const line = entry.lines?.[0];
    const records = step.kind === "work" && line ? engine.recordsFor(data, logStore.load(), state.session, step.exercise, line) : [];
    apply(workout.completeSet(data, state, clock.now(), { ...entry, records }), "set-done");
  }

  function sync() {
    if (state === null) return;
    const result = workout.sync(state, clock.now());
    if (result.event === "dropped") {
      keep(result.session);
      save(null, { type: "dropped" });
    } else if (result.event) {
      save(result.state, { type: result.event });
    }
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    get active() {
      return state !== null;
    },

    // Picks up a saved workout at launch. A save that no longer fits the data
    // file is discarded; one that does is brought up to date with the clock.
    restore() {
      const saved = store.loadWorkout();
      if (saved === null) return;
      if (!workout.fits(data, saved)) {
        store.saveWorkout(null);
        return;
      }
      state = saved;
      sync();
    },

    start(dayId) {
      if (state !== null || !findDay(data, dayId)) return;
      const log = logStore.load();
      const plan = engine.plan(data, log, dayId);
      const steps = workout.stepsOf(data, { dayId, plan, added: {} });
      const begun = workout.begin(
        {
          dayId,
          plan,
          programme: data.programme.id,
          bodyweight: latestBodyweight(log),
          askBodyweight: needsBodyweight(data, log, steps),
        },
        clock.now(),
      );
      save(begun, { type: "started" });
    },

    // Done: the set as planned. A working set with no weight yet (an exercise
    // calibrating) waits for one picked on the adjust sheet.
    done() {
      if (state === null || state.phase !== "set") return;
      const step = workout.stepsOf(data, state)[state.stepIndex];
      if (step.kind !== "work") {
        logSet({});
        return;
      }
      const weight = workout.weightFor(state, step);
      if (weight === null) return;
      logSet({ lines: [{ weight, reps: step.reps }] });
    },

    // Save on the adjust sheet: { lines } or { skipped: true }, and addSet.
    log(entry) {
      if (state === null || state.phase !== "set") return;
      logSet(entry);
    },

    // The once-only bodyweight ask: a number of pounds, or null when he
    // passes it over. A number is a weigh-in, kept in the log.
    answerBodyweight(pounds) {
      if (state === null || !state.askBodyweight) return;
      const now = clock.now();
      if (pounds !== null) logStore.save(engine.addWeighIn(logStore.load(), { at: now, pounds }));
      save(workout.answerBodyweight(state, pounds, now), { type: pounds === null ? "bodyweight-skipped" : "weighed-in" });
    },

    skipRest: () => act(workout.skipRest, "rest-skipped"),
    addRest: () => act((current, now) => workout.addRest(current, data.rests.addRestSeconds, now), "rest-extended"),
    stepBack: () => act((current, now) => workout.stepBack(data, current, now), "stepped-back"),
    pause: () => act(workout.pause, "paused"),
    resume: () => act(workout.resume, "resumed"),

    end() {
      if (state === null) return;
      keep(workout.endNow(state, clock.now()));
      save(null, { type: "ended" });
    },

    sync,

    // Everything the screen needs, worked out from the clock at this moment.
    view() {
      if (state === null) return null;
      const now = clock.now();
      const steps = workout.stepsOf(data, state);
      const step = steps[state.stepIndex];
      const nextStep = steps[state.stepIndex + 1] ?? null;
      const target = state.plan[step.exercise] ?? null;
      const kind = kindOf(data, step.exercise);
      return {
        dayId: state.dayId,
        steps,
        stepIndex: state.stepIndex,
        step,
        weight: workout.weightFor(state, step),
        target,
        canAddSet: workout.isLastOfExercise(steps, state.stepIndex),
        nextStep,
        nextWeight: nextStep && workout.weightFor(state, nextStep),
        logged: steps.map((candidate) => workout.loggedOn(state, candidate) ?? null),
        // The weight each step opens on, and the plan as it was at Start
        // (each exercise's last time among it), for the plan sheet.
        weights: steps.map((candidate) => workout.weightFor(state, candidate)),
        plan: state.plan,
        records: state.records,
        askBodyweight: state.askBodyweight && kind === "bodyweight" && state.phase === "set",
        bodyweight: state.session.bodyweight,
        phase: state.phase,
        paused: workout.isPaused(state),
        canStepBack: workout.canStepBack(state),
        elapsedMs: workout.elapsedMs(state, now),
        targetMs: data.targetSeconds * 1000,
        addRestSeconds: data.rests.addRestSeconds,
        rest:
          state.phase === "rest"
            ? { kind: state.rest.kind, remainingMs: workout.restRemainingMs(state, now), lengthMs: workout.restLengthMs(state) }
            : null,
        restEndedAgoMs: state.note ? Math.max(0, now - state.note.restEndedAt) : null,
      };
    },
  };
}
