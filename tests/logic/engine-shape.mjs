// What the app relies on from the engine (§3.6), as checks any engine can be
// put through: the export names, and the shape of what each returns on the
// fixture data and a made-up history. It checks shapes and the few values
// the screens depend on, not the engine's sums: those are the engine's own
// tests (tests/engine/).
//
//   checkEngineShape(engine, data, now) → a list of problems; empty is good

import { fixtureHistory } from "../fixtures/history.mjs";
import { memoryStorage } from "./helpers.mjs";

const EXPORTS = [
  "createLogStore", "emptyLog", "addSession", "addWeighIn", "mergeLogs",
  "weightSteps", "loading", "nextDay", "plan", "recordsFor", "summary",
  "progress", "exercise", "createBackup",
];

const LOADING_KINDS = { barbell: ["perSide"], horn: ["plates"], pair: ["plates"], dumbbell: ["dial"], bodyweight: ["added"], reps: [] };
const CHANGES = ["new", "up", "down", "hold"];
const STATES = ["unavailable", "no-key", "saved", "unsaved", "saving", "offline", "refused", "failed"];
const BADGE_GROUPS = ["plates", "total", "workouts", "volume", "streak", "records", "block"];

const isNumber = Number.isFinite;
const has = (object, keys) => object !== null && typeof object === "object" && keys.every((key) => key in object);

export async function checkEngineShape(engine, data, now) {
  const problems = [];
  const expect = (ok, problem) => ok || problems.push(problem);

  for (const name of EXPORTS) expect(typeof engine[name] === "function", `${name} is not exported`);
  if (problems.length) return problems;

  const log = fixtureHistory(data, now);
  const store = engine.createLogStore(memoryStorage());
  expect(has(store.load(), ["schema", "sessions", "weighIns"]), "an empty log store does not load a log");
  store.save(log);
  expect(store.load().sessions.length === log.sessions.length, "the log store does not keep what it saves");
  expect(engine.addWeighIn(engine.emptyLog(), { at: now, pounds: 180 }).weighIns.length === 1, "addWeighIn does not add");
  expect(engine.mergeLogs(log, engine.emptyLog()).sessions.length === log.sessions.length, "mergeLogs loses sessions");

  for (const [id, exercise] of Object.entries(data.exercises)) {
    const kind = data.equipment[exercise.equipment].kind;
    const steps = engine.weightSteps(data, id);
    expect(Array.isArray(steps) && steps.every(isNumber), `${id}: weightSteps is not a list of numbers`);
    expect(kind !== "reps" || steps.length === 0, `${id}: a reps-only exercise has weight steps`);
    expect(steps.every((step, index) => index === 0 || step > steps[index - 1]), `${id}: weightSteps is not ascending`);
    if (steps.length) {
      const load = engine.loading(data, id, steps[Math.floor(steps.length / 2)]);
      expect(load && load.kind === kind && has(load, LOADING_KINDS[kind]), `${id}: loading has the wrong shape`);
    }
  }

  expect(data.days.some((day) => day.id === engine.nextDay(data, log)), "nextDay is not a day of the data");
  expect(engine.nextDay(data, engine.emptyLog()) === data.days[0].id, "nextDay with no history is not the first day");
  for (const day of data.days) {
    const plan = engine.plan(data, log, day.id);
    for (const [id, target] of Object.entries(plan)) {
      const ok = has(target, ["weight", "reps", "range", "change", "last", "warmups"]) && Array.isArray(target.reps) && CHANGES.includes(target.change);
      expect(ok, `${day.id}/${id}: the target has the wrong shape`);
    }
  }

  const session = log.sessions.at(-1);
  const records = engine.recordsFor(data, log, { ...session, sets: [] }, session.sets[0].exercise, { weight: 999, reps: 20 });
  expect(Array.isArray(records) && records.every((kind) => ["weight", "reps", "e1rm"].includes(kind)), "recordsFor does not return record kinds");

  const before = { ...log, sessions: log.sessions.slice(0, -1) };
  const summary = engine.summary(data, before, session, now);
  expect(has(summary, ["volume", "sets", "xp", "records", "level", "xpBar", "week", "streak", "badges"]), "summary has the wrong shape");
  expect(has(summary.level, ["before", "after", "title", "titleChanged"]), "summary.level has the wrong shape");
  expect(has(summary.streak, ["weeks", "change"]), "summary.streak has the wrong shape");

  const progress = engine.progress(data, log, now);
  expect(has(progress, ["level", "title", "nextTitle", "xp", "streak", "week", "totals", "calendar", "muscles", "bodyweight", "block", "exercises", "badges"]), "progress has the wrong shape");
  expect(progress.muscles.length === 9, "progress.muscles is not 9 weeks");
  expect(has(progress.week, ["done", "goal", "dayIds"]), "progress.week has the wrong shape");
  expect(has(progress.block, ["id", "name", "week", "weeks", "done"]), "progress.block has the wrong shape");
  expect(progress.badges.every((badge) => BADGE_GROUPS.includes(badge.group) && has(badge, ["id", "exerciseId", "value", "earnedAt", "progress"])), "a badge has the wrong shape");
  expect(typeof progress.title === "string" && !progress.title.includes(" "), "the title is not an id");

  const history = engine.exercise(data, log, session.sets[0].exercise);
  expect(has(history, ["points", "records", "sessions"]) && has(history.records, ["weight", "e1rm", "reps"]), "exercise has the wrong shape");
  expect(history.points.every((point) => has(point, ["at", "e1rm", "weight", "reps"])), "an exercise point has the wrong shape");
  expect(history.sessions.every((entry, index, all) => index === 0 || entry.at <= all[index - 1].at), "exercise sessions are not newest first");

  const backup = engine.createBackup({ storage: memoryStorage(), fetch: async () => { throw new Error("no calls here"); }, location: new URL("http://localhost:4180/jon-gym/"), now: () => now });
  for (const method of ["status", "subscribe", "setKey", "removeKey", "save", "restore"]) expect(typeof backup[method] === "function", `backup.${method} is missing`);
  const status = backup.status();
  expect(has(status, ["state", "savedAt", "detail"]) && STATES.includes(status.state), "the backup status has the wrong shape");
  expect(status.state === "unavailable", "at a local address the backup is not unavailable");

  return problems;
}
