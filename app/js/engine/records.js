// Records (BRIEF §5): per exercise, from the first line of working sets only:
// the heaviest weight, the most reps at a weight, and the best estimated
// 1-rep max (Epley). A record needs an earlier best to beat, so calibration
// sets none: no set of the first session an exercise is logged in, even one
// that beats an earlier set of that same session. For pull-ups the estimate adds the
// bodyweight, and the weight record is kept on the added weight.
//
// One "best" structure holds everything known about an exercise's first
// lines; the rest screen, the Finish summary, Progress and the Exercise
// screen all read from it, so their rules can't drift apart.

import { bodyweightFor, isLogged, isNumber, normalize, normalizeSession } from "./log.js";
import { kindOf } from "./loading.js";

// The weight a line moves: pull-ups add the bodyweight; reps-only moves none.
export function moved(kind, line, bodyweight) {
  if (kind === "reps") return 0;
  return kind === "bodyweight" ? line.weight + bodyweight : line.weight;
}

export const e1rm = (kind, line, bodyweight) => moved(kind, line, bodyweight) * (1 + line.reps / 30);

// The bests so far for one exercise: heaviest weight, best estimate, the
// most reps at each weight (with when), and the best set (by estimate, or
// by reps for reps-only exercises), and when the first of them was set.
export function emptyBest() {
  return { weight: 0, e1rm: 0, repsAt: new Map(), top: null, since: null };
}

// A line with no reps lifted nothing, so it can't set or hold a record.
const counted = (line) => line.reps >= 1;

// The records `line`, from the session started `at`, sets against `best`, in
// the order weight, reps, e1rm. None while the exercise calibrates: a best
// first set in this same session is nothing earlier to beat.
export function beats(best, line, estimate, at) {
  if (best.since === null || best.since >= at || !counted(line)) return [];
  const out = [];
  if (line.weight > best.weight) out.push("weight");
  if (best.repsAt.has(line.weight) && line.reps > best.repsAt.get(line.weight).reps) out.push("reps");
  if (estimate > best.e1rm) out.push("e1rm");
  return out;
}

export function addToBest(best, kind, line, estimate, at) {
  if (!counted(line)) return;
  best.since ??= at;
  best.weight = Math.max(best.weight, line.weight);
  best.e1rm = Math.max(best.e1rm, estimate);
  const held = best.repsAt.get(line.weight);
  if (!held || line.reps > held.reps) best.repsAt.set(line.weight, { weight: line.weight, reps: line.reps, at });
  const top = best.top;
  if (!top || (kind === "reps" ? line.reps > top.reps : estimate > top.e1rm)) {
    best.top = { weight: line.weight, reps: line.reps, e1rm: estimate };
  }
}

// Adds a session's first lines of one exercise to `best`.
export function addSessionToBest(best, kind, session, bodyweight, exerciseId) {
  for (const set of session.sets) {
    if (set.exercise !== exerciseId || !isLogged(set)) continue;
    const line = set.lines[0];
    addToBest(best, kind, line, e1rm(kind, line, bodyweight), session.startedAt);
  }
}

// The records this first line sets against the log and the session's earlier
// sets. `session` is the workout as it stood before this set was added; if it
// already holds the set (the same line object), that set and any after it
// are left out of the comparison.
export function recordsFor(data, log, session, exerciseId, line) {
  const clean = normalize(log);
  const current = normalizeSession(session);
  if (!current || !isNumber(line?.weight) || !isNumber(line?.reps)) return [];

  const rawSets = Array.isArray(session.sets) ? session.sets : [];
  const cut = rawSets.findIndex((s) => Array.isArray(s?.lines) && s.lines[0] === line);
  const earlier = cut === -1 ? current : normalizeSession({ ...session, sets: rawSets.slice(0, cut) });

  const kind = kindOf(data, exerciseId);
  const best = emptyBest();
  for (const past of clean.sessions) {
    if (past.id !== current.id) addSessionToBest(best, kind, past, bodyweightFor(clean, past), exerciseId);
  }
  const bodyweight = bodyweightFor(clean, current);
  addSessionToBest(best, kind, earlier, bodyweight, exerciseId);
  return beats(best, line, e1rm(kind, line, bodyweight), current.startedAt);
}
