// The state of a workout in progress, and every way it can change. Pure
// functions over a plain object that can be saved as JSON: no DOM, no storage,
// no engine and no clock of their own. Every function that depends on time is
// handed `now` (milliseconds since the epoch), so times stay right however
// long the app was in the background, and tests can move the clock.
//
// The state carries the session being logged, in the log's own shape
// (PROMPTS §3.5), so committing it at the end is a copy, not a translation.

import { AWAY_NOTE_MIN_MS, DROP_AFTER_MS, STATE_SCHEMA } from "../config.js";
import { buildSteps } from "./sequence.js";

// `plan` is the engine's plan for the day, kept as it was at Start so the
// steps stay the same however the log changes. `askBodyweight` is true when
// pull-ups should ask once for his bodyweight (R1-8).
export function begin({ dayId, plan, programme, bodyweight, askBodyweight }, now) {
  return {
    schema: STATE_SCHEMA,
    dayId,
    plan,
    added: {},
    stepIndex: 0,
    phase: "set",
    rest: null,
    startedAt: now,
    pausedAt: null,
    pausedMs: 0,
    touchedAt: now,
    note: null,
    records: null,
    askBodyweight,
    session: {
      id: String(now),
      day: dayId,
      programme,
      startedAt: now,
      endedAt: null,
      finished: false,
      bodyweight,
      sets: [],
    },
  };
}

export const stepsOf = (data, state) => buildSteps(data, state.dayId, state.plan, state.added);

export const isPaused = (state) => state.pausedAt !== null;

// While paused, time stands still at the moment Pause was tapped.
const effectiveNow = (state, now) => state.pausedAt ?? now;

export const elapsedMs = (state, now) => Math.max(0, effectiveNow(state, now) - state.startedAt - state.pausedMs);

export const restLengthMs = (state) => (state.phase === "rest" ? state.rest.endsAt - state.rest.startedAt : 0);

export function restRemainingMs(state, now) {
  if (state.phase !== "rest") return 0;
  return Math.min(restLengthMs(state), Math.max(0, state.rest.endsAt - effectiveNow(state, now)));
}

const isStep = (step) => (set) => set.exercise === step.exercise && set.set === step.set;

// What was logged on a working step, if anything.
export const loggedOn = (state, step) => (step.kind === "work" ? state.session.sets.find(isStep(step)) : undefined);

// The weight a set opens on: for a working set, the weight he last used on
// that exercise in this workout, or else today's target; for a warm-up, its
// own. Null while an exercise is calibrating and nothing has been logged.
export function weightFor(state, step) {
  if (step.kind !== "work") return step.weight;
  const used = state.session.sets.filter((set) => set.exercise === step.exercise && !set.skipped && set.lines[0]);
  return used.at(-1)?.lines[0].weight ?? step.weight;
}

// The last working set of its exercise in the day as it now stands, which is
// where a set can be added.
export const isLastOfExercise = (steps, index) =>
  steps[index].kind === "work" && !steps.slice(index + 1).some((step) => step.exercise === steps[index].exercise);

// True when the session holds at least one working set that was done, which
// is what makes it count (R1-10) and what makes it worth keeping in the log.
export const hasWork = (session) => session.sets.some((set) => !set.skipped && set.lines.length > 0);

function toSet(state, stepIndex, now, note = null) {
  return { ...state, stepIndex, phase: "set", rest: null, touchedAt: now, note, records: null };
}

function startRest(state, step, now) {
  return {
    ...state,
    phase: "rest",
    rest: { kind: step.restAfter.kind, startedAt: now, endsAt: now + step.restAfter.seconds * 1000 },
    touchedAt: now,
    note: null,
  };
}

const ended = (state, endedAt, finished) => ({ ...state.session, endedAt, finished });

// The set on screen is done. `entry` says how it went, for a working set:
//   { lines: [{ weight, reps }, ...] }   logged (Done logs the target)
//   { skipped: true }                    skipped
//   addSet: true                         and add one more set after it
//   records: ["weight", ...]             records the first line set
// Returns the next state, or `finished` with the session as logged and the
// total time when that was the last step.
export function completeSet(data, state, now, entry = {}) {
  if (state.phase !== "set" || isPaused(state)) return { state };
  const steps = stepsOf(data, state);
  const step = steps[state.stepIndex];
  let next = state;

  if (step.kind === "work") {
    // Skipping a set that was added only takes it away again.
    if (entry.skipped && step.extra) return dropAddedSet(data, state, step, now);

    const logged = {
      exercise: step.exercise,
      set: step.set,
      lines: entry.skipped ? [] : entry.lines,
      ...(entry.skipped && { skipped: true }),
      ...(step.extra && { extra: true }),
    };
    const sets = [...state.session.sets.filter((set) => !isStep(step)(set)), logged];
    const records = entry.records?.length ? { exercise: step.exercise, kinds: entry.records, ...entry.lines[0] } : null;
    const canAdd = entry.addSet && isLastOfExercise(steps, state.stepIndex);
    const added = canAdd ? { ...state.added, [step.exercise]: (state.added[step.exercise] ?? 0) + 1 } : state.added;
    next = { ...state, added, records, session: { ...state.session, sets } };
  }

  const nextSteps = stepsOf(data, next);
  const isLast = state.stepIndex === nextSteps.length - 1;
  if (isLast) return finishedAt(next, state, now);
  return { state: startRest(next, nextSteps[state.stepIndex], now) };
}

// The workout over, its last set logged: no state left, and the session to keep.
const finishedAt = (next, state, now) => ({ state: null, finished: { session: ended(next, now, true), elapsedMs: elapsedMs(state, now) } });

function dropAddedSet(data, state, step, now) {
  const added = { ...state.added, [step.exercise]: state.added[step.exercise] - 1 };
  const next = { ...state, added };
  if (state.stepIndex >= stepsOf(data, next).length) return finishedAt(next, state, now);
  return { state: toSet(next, state.stepIndex, now) };
}

export function skipRest(state, now) {
  if (state.phase !== "rest" || isPaused(state)) return state;
  return toSet(state, state.stepIndex + 1, now);
}

export function addRest(state, seconds, now) {
  if (state.phase !== "rest" || isPaused(state)) return state;
  return { ...state, rest: { ...state.rest, endsAt: state.rest.endsAt + seconds * 1000 }, touchedAt: now };
}

export const canStepBack = (state) => !isPaused(state) && (state.phase === "rest" || state.stepIndex > 0);

// Undo a mis-tap: a rest in progress is cancelled and the set before it is
// not yet done again, so what was logged on it is taken off. The total time
// is not rewound.
export function stepBack(data, state, now) {
  if (!canStepBack(state)) return state;
  const stepIndex = state.phase === "rest" ? state.stepIndex : state.stepIndex - 1;
  const step = stepsOf(data, state)[stepIndex];
  const sets = state.session.sets.filter((set) => !(step.kind === "work" && isStep(step)(set)));
  return toSet({ ...state, session: { ...state.session, sets } }, stepIndex, now);
}

export function pause(state, now) {
  if (isPaused(state)) return state;
  return { ...state, pausedAt: now, touchedAt: now };
}

// Resuming moves the rest's window forward by the length of the pause, so the
// countdown picks up exactly where it stopped.
export function resume(state, now) {
  if (!isPaused(state)) return state;
  const pausedFor = Math.max(0, now - state.pausedAt);
  const rest = state.rest && { ...state.rest, startedAt: state.rest.startedAt + pausedFor, endsAt: state.rest.endsAt + pausedFor };
  return { ...state, rest, pausedAt: null, pausedMs: state.pausedMs + pausedFor, touchedAt: now };
}

// His bodyweight was entered on the once-only ask before pull-ups, or the
// ask was passed over.
export function answerBodyweight(state, pounds, now) {
  const bodyweight = pounds ?? state.session.bodyweight;
  return { ...state, askBodyweight: false, touchedAt: now, session: { ...state.session, bodyweight } };
}

// He ended the workout: what was logged is kept, as an unfinished session.
export const endNow = (state, now) => ended(state, now, false);

// Catches the state up with the clock. Called on every repaint, on
// launch and whenever the app comes back to the screen. Three hours after his
// last tap the workout is dropped, and what was logged is kept as a session
// that ended at that last tap.
export function sync(state, now) {
  if (now - state.touchedAt >= DROP_AFTER_MS) {
    return { state: null, event: "dropped", session: ended(state, state.touchedAt, false) };
  }
  const restIsOver = state.phase === "rest" && !isPaused(state) && now >= state.rest.endsAt;
  if (!restIsOver) return { state, event: null };

  const endedAt = state.rest.endsAt;
  const away = now - endedAt >= AWAY_NOTE_MIN_MS;
  return {
    // The rest ending is the clock's doing, not his, so `touchedAt` stays.
    state: toSet(state, state.stepIndex + 1, state.touchedAt, away ? { restEndedAt: endedAt } : null),
    event: away ? "rest-ended-away" : "rest-ended",
  };
}

const isObject = (value) => value !== null && typeof value === "object";

// True when a saved state can be used with today's data file. A save from an
// older shape, or one that no longer fits the workout (the file changed in an
// update), is not.
export function fits(data, state) {
  if (!isObject(state) || state.schema !== STATE_SCHEMA || !isObject(state.plan) || !isObject(state.added)) return false;
  if (!isObject(state.session) || !Array.isArray(state.session.sets)) return false;
  const steps = buildSteps(data, state.dayId, state.plan, state.added);
  if (!steps) return false;

  const timesAreNumbers = [state.startedAt, state.pausedMs, state.touchedAt].every(Number.isFinite);
  const pauseIsValid = state.pausedAt === null || Number.isFinite(state.pausedAt);
  const stepExists = Number.isInteger(state.stepIndex) && state.stepIndex >= 0 && state.stepIndex < steps.length;
  const noteIsValid = state.note === null || Number.isFinite(state.note?.restEndedAt);
  if (!timesAreNumbers || !pauseIsValid || !stepExists || !noteIsValid) return false;

  if (state.phase === "set") return true;
  const restIsWhole = Number.isFinite(state.rest?.startedAt) && Number.isFinite(state.rest?.endsAt);
  return state.phase === "rest" && restIsWhole && state.stepIndex < steps.length - 1;
}
