// Today's targets (BRIEF §5 "Logging and progression"): the rolling order,
// double progression with calibration, pull-ups, reps-only progression and
// warm-up weights. The log stores what was lifted, never the targets, so
// every target is worked out again from the logged sets alone. Progression is
// per exercise across days; the range and set count come from today's block.

import { countingSessions, isLogged, isNumber, normalize } from "./log.js";
import { kindOf, roundDown, stepAbove, stepBelow, weightSteps } from "./loading.js";

function validRange(reps) {
  return Array.isArray(reps) && reps.length === 2 && isNumber(reps[0]) && isNumber(reps[1]) && reps[0] <= reps[1];
}

// Every exercise a day plans, in order: { exercise, sets, range, warmup }.
export function dayExercises(data, dayId) {
  const day = Array.isArray(data?.days) ? data.days.find((d) => d?.id === dayId) : null;
  const out = [];
  for (const block of Array.isArray(day?.blocks) ? day.blocks : []) {
    if (block?.kind === "superset" && Array.isArray(block.slots)) {
      for (const slot of block.slots) {
        if (validRange(slot?.reps)) out.push({ exercise: slot.exercise, sets: block.rounds, range: slot.reps, warmup: null });
      }
    } else if (validRange(block?.reps)) {
      out.push({ exercise: block.exercise, sets: block.sets, range: block.reps, warmup: block.kind === "main" ? block.warmup ?? null : null });
    }
  }
  return out.filter((e) => typeof e.exercise === "string" && Number.isInteger(e.sets) && e.sets > 0);
}

// R1-10: the day after the most recent counting session; Upper (the first day) with none.
export function nextDay(data, log) {
  const days = Array.isArray(data?.days) ? data.days.filter((d) => typeof d?.id === "string") : [];
  if (days.length === 0) return null;
  const done = countingSessions(normalize(log));
  const last = done[done.length - 1];
  const index = last ? days.findIndex((d) => d.id === last.day) : -1;
  return index === -1 ? days[0].id : days[(index + 1) % days.length].id;
}

// An exercise's history: each session that logged it (so a counting one),
// oldest first, with its sets for that exercise in set order.
export function historyOf(log, exerciseId) {
  const out = [];
  for (const session of log.sessions) {
    const sets = session.sets.filter((s) => s.exercise === exerciseId).sort((a, b) => a.set - b.set);
    if (sets.some(isLogged)) out.push({ session, sets });
  }
  return out;
}

const planned = (entry) => entry.sets.filter((s) => !s.extra);

// The weight a session worked at: the first-line weight most of its planned
// sets used, the heavier on a tie (extra sets only if nothing else was logged).
export function workingWeight(entry) {
  let sets = planned(entry).filter(isLogged);
  if (sets.length === 0) sets = entry.sets.filter(isLogged);
  const tally = new Map();
  for (const set of sets) tally.set(set.lines[0].weight, (tally.get(set.lines[0].weight) ?? 0) + 1);
  let best = null;
  for (const [weight, n] of tally) {
    if (best === null || n > tally.get(best) || (n === tally.get(best) && weight > best)) best = weight;
  }
  return best;
}

function plannedSetsOn(data, dayId, exerciseId) {
  return dayExercises(data, dayId).find((e) => e.exercise === exerciseId)?.sets ?? null;
}

// Every planned set reached the top of the range at the working weight. A
// session that skipped a set or ended before its last one never goes up.
function reachedTop(data, entry, weight, item) {
  const { exercise, sets, range } = item;
  const needed = plannedSetsOn(data, entry.session.day, exercise) ?? sets;
  const good = planned(entry).filter((s) => isLogged(s) && s.lines[0].weight >= weight && s.lines[0].reps >= range[1]);
  return planned(entry).every(isLogged) && good.length >= needed;
}

const belowRange = (entry, range) => planned(entry).some((s) => isLogged(s) && s.lines[0].reps < range[0]);

// Each set's target: last time's reps on that set plus one, kept inside the
// range (or with no top, past the top of the equipment). A set with nothing
// logged last time starts at the bottom of the range.
function repsFromLast(entry, sets, range, capped) {
  const out = [];
  for (let n = 1; n <= sets; n += 1) {
    const set = entry.sets.find((s) => s.set === n && !s.extra);
    const next = set && isLogged(set) ? set.lines[0].reps + 1 : range[0];
    out.push(Math.max(range[0], capped ? Math.min(range[1], next) : next));
  }
  return out;
}

// Last time's sets as logged: each with its set number (a skipped set leaves
// a gap, an added set is marked extra), its first line as weight and reps,
// and every line, drops included, so a screen can set each beside today's.
function lastOf(entry) {
  if (!entry) return null;
  return {
    at: entry.session.startedAt,
    sets: entry.sets.filter(isLogged).map((s) => ({
      set: s.set,
      extra: s.extra === true,
      weight: s.lines[0].weight,
      reps: s.lines[0].reps,
      lines: s.lines.map((line) => ({ weight: line.weight, reps: line.reps })),
    })),
  };
}

// Reps-only progression: a set that reached its target asks for one more rep
// than it did next time, with no upper limit; a set that fell short keeps its
// target. Replayed from the first session, since targets aren't stored.
function repsOnly(history, sets, range) {
  const targets = [];
  for (const entry of history) {
    for (const set of planned(entry)) {
      if (!isLogged(set)) continue;
      const target = targets[set.set] ?? range[0];
      targets[set.set] = set.lines[0].reps >= target ? set.lines[0].reps + 1 : target;
    }
  }
  return Array.from({ length: sets }, (_, i) => targets[i + 1] ?? range[0]);
}

function weighted(data, history, item, steps, kind) {
  const { sets, range } = item;
  const last = history[history.length - 1];
  if (!last) {
    // Calibration: no target weight, he picks it. Pull-ups start at bodyweight.
    return { weight: kind === "bodyweight" ? 0 : null, reps: Array(sets).fill(range[0]), change: "new" };
  }
  const weight = workingWeight(last);
  if (reachedTop(data, last, weight, item)) {
    const up = stepAbove(steps, weight);
    if (up !== null) return { weight: up, reps: Array(sets).fill(range[0]), change: "up" };
    // Past the top of the equipment: the weight stays and only the reps rise.
    return { weight, reps: repsFromLast(last, sets, range, false), change: "hold" };
  }
  const previous = history[history.length - 2];
  if (previous && workingWeight(previous) === weight && belowRange(last, range) && belowRange(previous, range)) {
    const down = stepBelow(steps, weight);
    if (down !== null) return { weight: down, reps: repsFromLast(last, sets, range, true), change: "down" };
  }
  // A hold keeps the weight as logged, one typed in off the steps included:
  // he made it last time, so he can make it again (2026-12-07).
  return { weight, reps: repsFromLast(last, sets, range, true), change: "hold" };
}

function warmupsFor(data, item, weight, steps, kind) {
  const scheme = item.warmup ? data?.warmups?.[item.warmup] : null;
  if (!Array.isArray(scheme)) return [];
  return scheme
    .filter((w) => w && isNumber(w.percent) && isNumber(w.reps))
    .map((w) => {
      if (kind === "reps") return { weight: 0, reps: w.reps };
      if (weight === null) return { weight: null, reps: w.reps };
      return { weight: roundDown(steps, (weight * w.percent) / 100), reps: w.reps };
    });
}

export function plan(data, log, dayId) {
  const clean = normalize(log);
  const out = {};
  for (const item of dayExercises(data, dayId)) {
    const kind = kindOf(data, item.exercise);
    const steps = weightSteps(data, item.exercise);
    const history = historyOf(clean, item.exercise);
    const target =
      kind === "reps"
        ? { weight: 0, reps: repsOnly(history, item.sets, item.range), change: history.length ? "hold" : "new" }
        : weighted(data, history, item, steps, kind);
    out[item.exercise] = {
      weight: target.weight,
      reps: target.reps,
      range: [item.range[0], item.range[1]],
      change: target.change,
      last: lastOf(history[history.length - 1]),
      warmups: warmupsFor(data, item, target.weight, steps, kind),
    };
  }
  return out;
}
