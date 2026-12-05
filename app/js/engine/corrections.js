// Corrections to sets already in the log (decisions §3, 2026-12-05), for a
// session logged before the app could record what was really done: the
// trap bar's real weight, and two exercises since replaced in the Lower day.
//
// The log lives on the phone and every save merges it into the backup with
// the phone's copy winning, so a fix made only in log.json would be written
// over. normalizeSession() applies these instead, on every path a log takes
// (load, save, merge, restore, the backup's own read). Each correction
// matches one set exactly, by exercise, set number and the single line as it
// was logged, and replaces it: once a set no longer matches, it is left as
// it is, so applying them twice changes nothing.

// [exercise, set, weight, reps] as logged → [exercise, weight, reps] as done.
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
]);

function matches(set, [exercise, number, weight, reps]) {
  if (set.exercise !== exercise || set.set !== number || set.skipped === true || set.lines.length !== 1) return false;
  return set.lines[0].weight === weight && set.lines[0].reps === reps;
}

// A normalized session with its corrections applied; the same object when it has none.
export function correctSession(session) {
  const fixes = BY_SESSION.get(session.id);
  if (!fixes) return session;
  const sets = session.sets.map((set) => {
    const fix = fixes.find(([was]) => matches(set, was));
    if (!fix) return set;
    const [exercise, weight, reps] = fix[1];
    return { ...set, exercise, lines: [{ weight, reps }] };
  });
  return { ...session, sets };
}
