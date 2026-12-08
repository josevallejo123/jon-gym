// Changing a workout already in the log (asked for 2026-12-07): any set's
// weight, reps and drops, or whether it was skipped, from the Past workouts
// screen. Pure, so it runs in Node.
//
// A changed workout keeps its id, start, end and every one of its sets, and
// only the set changed is new. Saving it goes through the engine's
// addSession(), which replaces the workout with the same id. Its number of
// sets never changes, so the merge with the backup (which keeps the copy with
// more sets, and the phone's on a tie) keeps the change. Records, XP, levels,
// the streak and badges are all worked out again from the log, so they follow.

import { findDay, slotsOf } from "./sequence.js";

const isLogged = (set) => !set.skipped && set.lines.length > 0;

// A workout's sets grouped by exercise, in the order each first comes up,
// each set with its place in the workout. Sets of an exercise the workouts no
// longer have are left out: there is nothing to say what they were.
export function exerciseGroups(data, workout) {
  const groups = new Map();
  workout.sets.forEach((set, index) => {
    if (!data.exercises[set.exercise]) return;
    if (!groups.has(set.exercise)) groups.set(set.exercise, []);
    groups.get(set.exercise).push({ index, set });
  });
  return [...groups].map(([exercise, sets]) => ({ exercise, sets }));
}

// The slot that plans an exercise on the workout's day, or null.
function slotFor(data, workout, exerciseId) {
  const day = findDay(data, workout.day);
  if (!day) return null;
  for (const block of day.blocks) {
    const slot = slotsOf(block).find((s) => s.exercise === exerciseId);
    if (slot) return { block, slot };
  }
  return null;
}

// Whether an exercise was a superset slot that day, so its sets are rounds.
export const inSuperset = (data, workout, exerciseId) => slotFor(data, workout, exerciseId)?.block.kind === "superset";

// What a skipped set opens on when it is brought back: the first line of the
// nearest set of the same exercise logged that day (the one before it first),
// or else no weight yet and the bottom of the day's rep range.
export function openingFor(data, workout, index, fallbackReps) {
  const { exercise } = workout.sets[index];
  const same = workout.sets.map((set, at) => ({ set, at })).filter(({ set, at }) => at !== index && set.exercise === exercise && isLogged(set));
  const near = same.filter(({ at }) => at < index).at(-1) ?? same[0];
  if (near) return { weight: near.set.lines[0].weight, reps: near.set.lines[0].reps };
  return { weight: null, reps: slotFor(data, workout, exercise)?.slot.reps[0] ?? fallbackReps };
}

// The workout with one set changed to what the adjust sheet saved: its lines,
// or skipped. The set keeps its exercise, number and whether it was extra.
export function changeSet(workout, index, entry) {
  const sets = workout.sets.map((set, at) => {
    if (at !== index) return set;
    const changed = { exercise: set.exercise, set: set.set, lines: entry.skipped ? [] : entry.lines.map((line) => ({ weight: line.weight, reps: line.reps })) };
    if (entry.skipped) changed.skipped = true;
    if (set.extra) changed.extra = true;
    return changed;
  });
  return { ...workout, sets };
}
