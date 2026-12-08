// Corrections to sets already in the log (decisions §3), for sessions logged
// before the app could record what was really done: the trap bar's real
// weight and two exercises since replaced in the Lower day (2026-12-05); a
// press weight and two crossover weights the steps could not make, and a
// superset slot since replaced in the Push day (2026-12-07).
//
// The log lives on the phone and every save merges it into the backup with
// the phone's copy winning, so a fix made only in log.json would be written
// over. normalizeSession() applies these instead, on every path a log takes
// (load, save, merge, restore, the backup's own read). Each correction
// matches one set exactly, by exercise, set number and the single line as it
// was logged (or its being skipped), and replaces it: once a set no longer
// matches, it is left as it is, so applying them twice changes nothing, and
// a set edited on the phone afterwards keeps the edit.

// A set logged as skipped, in place of its weight and reps.
const SKIPPED = "skipped";

// [exercise, set, weight, reps] as logged → [exercise, weight, reps] as done;
// [exercise, set, SKIPPED] → [exercise, SKIPPED] to move a skipped set.
const BY_SESSION = new Map([
  [
    "1796493936718",
    [
      [["trap-bar-deadlift", 1, 160, 8], ["trap-bar-deadlift", 165, 8]],
      [["trap-bar-deadlift", 2, 160, 9], ["trap-bar-deadlift", 165, 9]],
      [["trap-bar-deadlift", 3, 160, 10], ["trap-bar-deadlift", 165, 10]],
      [["trap-bar-deadlift", 4, 160, 10], ["trap-bar-deadlift", 165, 10]],
      [["barbell-split-squat", 1, 45, 12], ["dumbbell-lunge", 20, 12]],
      [["barbell-split-squat", 2, 65, 10], ["dumbbell-lunge", 25, 10]],
      [["barbell-split-squat", 3, 75, 6], ["dumbbell-lunge", 30, 6]],
      [["ab-wheel-rollout", 1, 0, 2], ["crunch", 0, 25]],
      [["ab-wheel-rollout", 2, 0, 25], ["crunch", 0, 25]],
      [["ab-wheel-rollout", 3, 0, 25], ["crunch", 0, 25]],
    ],
  ],
  [
    "1796688786302",
    [
      [["sitting-barbell-overhead-press", 1, 115, 9], ["sitting-barbell-overhead-press", 95, 9]],
      [["cable-crossover", 2, 35, 6], ["cable-crossover", 30, 6]],
      [["cable-crossover", 3, 35, 9], ["cable-crossover", 30, 9]],
      [["dumbbell-skull-crusher", 1, SKIPPED], ["push-up", SKIPPED]],
      [["dumbbell-skull-crusher", 2, SKIPPED], ["push-up", SKIPPED]],
      [["dumbbell-skull-crusher", 3, SKIPPED], ["push-up", SKIPPED]],
    ],
  ],
]);

function matches(set, [exercise, number, weight, reps]) {
  if (set.exercise !== exercise || set.set !== number) return false;
  if (weight === SKIPPED) return set.skipped === true;
  if (set.skipped === true || set.lines.length !== 1) return false;
  return set.lines[0].weight === weight && set.lines[0].reps === reps;
}

function corrected(set, [exercise, weight, reps]) {
  if (weight === SKIPPED) return { ...set, exercise };
  return { ...set, exercise, lines: [{ weight, reps }] };
}

// A normalized session with its corrections applied; the same object when it has none.
export function correctSession(session) {
  const fixes = BY_SESSION.get(session.id);
  if (!fixes) return session;
  const sets = session.sets.map((set) => {
    const fix = fixes.find(([was]) => matches(set, was));
    return fix ? corrected(set, fix[1]) : set;
  });
  return { ...session, sets };
}
