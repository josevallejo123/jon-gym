// The log (PROMPTS §3.5): every saved session with its working sets, and
// every weigh-in. Pure functions over plain JSON. Every function that takes a
// log runs it through normalize() first, so anything malformed (a hand-edited
// backup, a half-written save) is dropped entry by entry instead of throwing.

import { LOG_KEY, LOG_SCHEMA } from "./constants.js";
import { correctSession } from "./corrections.js";

export const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
export const isNumber = (value) => typeof value === "number" && Number.isFinite(value);

// Web storage (getItem, setItem, removeItem), wrapped so a refusal (private browsing,
// a full disk) reads as nothing there and a write that fails is dropped:
// the app carries on with what it holds in memory for this launch.
export function safeStorage(storage) {
  const attempt = (fn, fallback) => {
    try {
      return fn();
    } catch {
      return fallback;
    }
  };
  return {
    get: (key) => attempt(() => storage.getItem(key) ?? null, null),
    set: (key, value) => attempt(() => storage.setItem(key, value), undefined),
    remove: (key) => attempt(() => storage.removeItem(key), undefined),
  };
}

export function emptyLog() {
  return { schema: LOG_SCHEMA, sessions: [], weighIns: [] };
}

function normalizeLine(line) {
  if (!isObject(line) || !isNumber(line.weight) || !isNumber(line.reps)) return null;
  if (line.weight < 0 || line.reps < 0) return null;
  return { weight: line.weight, reps: line.reps };
}

function normalizeSet(set) {
  if (!isObject(set) || typeof set.exercise !== "string" || set.exercise === "") return null;
  if (!Number.isInteger(set.set) || set.set < 1) return null;
  const out = { exercise: set.exercise, set: set.set, lines: [] };
  if (set.skipped === true) out.skipped = true;
  else if (Array.isArray(set.lines)) out.lines = set.lines.map(normalizeLine).filter(Boolean);
  if (set.extra === true) out.extra = true;
  return out;
}

// One session, with any correction to its sets applied (corrections.js), or
// null when it can't be one.
export function normalizeSession(session) {
  if (!isObject(session)) return null;
  const id = typeof session.id === "string" ? session.id : isNumber(session.id) ? String(session.id) : "";
  if (id === "" || typeof session.day !== "string" || !isNumber(session.startedAt)) return null;
  return correctSession({
    id,
    day: session.day,
    programme: typeof session.programme === "string" ? session.programme : null,
    startedAt: session.startedAt,
    endedAt: isNumber(session.endedAt) ? session.endedAt : null,
    finished: session.finished === true,
    bodyweight: isNumber(session.bodyweight) && session.bodyweight > 0 ? session.bodyweight : null,
    sets: Array.isArray(session.sets) ? session.sets.map(normalizeSet).filter(Boolean) : [],
  });
}

function normalizeWeighIn(entry) {
  if (!isObject(entry) || !isNumber(entry.at) || !isNumber(entry.pounds) || entry.pounds <= 0) return null;
  return { at: entry.at, pounds: entry.pounds };
}

const byStart = (a, b) => a.startedAt - b.startedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// On a clash between two sessions with one id, the one with more sets wins;
// on a tie, the first.
function pick(kept, other) {
  return other.sets.length > kept.sets.length ? other : kept;
}

function build(sessions, weighIns) {
  const byId = new Map();
  for (const session of sessions) {
    const kept = byId.get(session.id);
    byId.set(session.id, kept ? pick(kept, session) : session);
  }
  const byAt = new Map();
  for (const entry of weighIns) if (!byAt.has(entry.at)) byAt.set(entry.at, entry);
  return {
    schema: LOG_SCHEMA,
    sessions: [...byId.values()].sort(byStart),
    weighIns: [...byAt.values()].sort((a, b) => a.at - b.at),
  };
}

// A clean copy of any value: a log with only well-formed entries, sessions
// in start order, weigh-ins in time order, no duplicate ids or times.
export function normalize(log) {
  if (!isObject(log)) return emptyLog();
  const sessions = Array.isArray(log.sessions) ? log.sessions.map(normalizeSession).filter(Boolean) : [];
  const weighIns = Array.isArray(log.weighIns) ? log.weighIns.map(normalizeWeighIn).filter(Boolean) : [];
  return build(sessions, weighIns);
}

export function addSession(log, session) {
  const clean = normalize(log);
  const added = normalizeSession(session);
  if (!added) return clean;
  return build([...clean.sessions.filter((s) => s.id !== added.id), added], clean.weighIns);
}

export function addWeighIn(log, weighIn) {
  const clean = normalize(log);
  const added = normalizeWeighIn(weighIn);
  if (!added) return clean;
  // build() keeps the first weigh-in at each time, so this one replaces any other.
  return build(clean.sessions, [added, ...clean.weighIns]);
}

// For a restore: every session from both, by id, and every weigh-in, by time.
export function mergeLogs(a, b) {
  const left = normalize(a);
  const right = normalize(b);
  return build([...left.sessions, ...right.sessions], [...left.weighIns, ...right.weighIns]);
}

// A working set that was done: not skipped, with at least one line.
export function isLogged(set) {
  return !set.skipped && set.lines.length > 0;
}

// R1-10: a session counts once it has at least one working set logged.
export function counts(session) {
  return session.sets.some(isLogged);
}

export function countingSessions(log) {
  return log.sessions.filter(counts);
}

// The bodyweight a session's pull-ups add (R1-8): the one it carries, or else
// the latest weigh-in up to its end (the first-time ask happens mid-session),
// or else none.
export function bodyweightFor(log, session) {
  if (session.bodyweight !== null) return session.bodyweight;
  const until = session.endedAt ?? Infinity;
  let pounds = 0;
  for (const entry of log.weighIns) if (entry.at <= until) pounds = entry.pounds;
  return pounds;
}

export function createLogStore(storage) {
  const store = safeStorage(storage);
  return {
    // The saved log, or an empty one when there is none or it can't be read.
    load() {
      const saved = store.get(LOG_KEY);
      if (saved === null) return emptyLog();
      try {
        return normalize(JSON.parse(saved));
      } catch {
        return emptyLog();
      }
    },
    save(log) {
      store.set(LOG_KEY, JSON.stringify(normalize(log)));
    },
  };
}
