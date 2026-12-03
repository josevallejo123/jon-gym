// A made-up training history on the fixture workouts, for the tests and the
// screenshots that need Progress, Exercise and Badges to have something to
// show: `sessions` workouts, one every other day back from `now`, each with
// every planned set logged, the weights creeping up, and a weigh-in a week.

import { kindOf, plannedSets, slotsOf } from "../../app/js/logic/sequence.js";

// Where the fixture exercises start. Any other exercise (the real workouts
// have more) starts at a weight its equipment can make, from FIRST_WEIGHTS.
const START_WEIGHTS = {
  "barbell-bench-press": 165,
  "pull-up": 0,
  "incline-dumbbell-press": 50,
  "lat-pulldown": 90,
  "cable-crossover": 30,
  "ab-wheel-rollout": 0,
  "swing-arm-lateral-raise": 20,
  "trap-bar-deadlift": 225,
  "barbell-split-squat": 85,
  "leg-extension": 80,
  "seated-leg-curl": 60,
  "single-leg-dumbbell-calf-raise": 20,
  "hanging-knee-raise": 0,
};

// By equipment kind: none for reps only and pull-ups at bodyweight; every
// other one, and each 5 lb added to it, is a weight its equipment can make.
const FIRST_WEIGHTS = { barbell: 95, horn: 50, pair: 50, dumbbell: 20, bodyweight: 0, reps: 0 };

const DAY_MS = 24 * 60 * 60 * 1000;
const startOf = (data, exerciseId) => START_WEIGHTS[exerciseId] ?? FIRST_WEIGHTS[kindOf(data, exerciseId)] ?? 0;

export function fixtureHistory(data, now, { sessions = 10 } = {}) {
  const log = { schema: 1, sessions: [], weighIns: [] };
  for (let index = 0; index < sessions; index += 1) {
    const day = data.days[index % data.days.length];
    const startedAt = now - (sessions - index) * 2 * DAY_MS;
    // Every second time a day comes round, its weights go up a step.
    const steps = Math.floor(index / data.days.length / 2);
    const sets = day.blocks.flatMap((block) =>
      slotsOf(block).flatMap((slot) =>
        Array.from({ length: plannedSets(block) }, (_, set) => {
          const start = startOf(data, slot.exercise);
          const weight = start === 0 ? 0 : start + steps * 5;
          const reps = slot.reps[0] + ((index + set) % 3);
          return { exercise: slot.exercise, set: set + 1, lines: [{ weight, reps }] };
        }),
      ),
    );
    log.sessions.push({
      id: String(startedAt),
      day: day.id,
      programme: data.programme.id,
      startedAt,
      endedAt: startedAt + 52 * 60 * 1000,
      finished: true,
      bodyweight: 182,
      sets,
    });
    if (index % 3 === 0) log.weighIns.push({ at: startedAt - 60 * 60 * 1000, pounds: 183 - index * 0.25 });
  }
  return log;
}

// A few weeks of steady training, for the walk on a log that has history:
// five sessions in each of the `weeks` full weeks before `now`'s week, and
// one each day of `now`'s week before today, in the rolling order. Every set
// reaches the top of its range, one step heavier each time an exercise comes
// round, so the next targets go up and the walk can set records, and the
// full weeks give a streak. `weightSteps` is the engine's, so every weight is
// one the equipment can make.
export function weeksOfTraining(data, now, weightSteps, { weeks = 3 } = {}) {
  const log = { schema: 1, sessions: [], weighIns: [] };
  const today = new Date(now);
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7), 18);
  const days = [];
  for (let week = weeks; week >= 1; week -= 1) {
    for (let weekday = 0; weekday < 5; weekday += 1) days.push(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - week * 7 + weekday, 18));
  }
  for (let date = new Date(monday); date.toDateString() !== today.toDateString(); date.setDate(date.getDate() + 1)) days.push(new Date(date));

  const times = {};
  days.forEach((date, index) => {
    const day = data.days[index % data.days.length];
    const startedAt = date.getTime();
    const sets = day.blocks.flatMap((block) =>
      slotsOf(block).flatMap((slot) => {
        const steps = weightSteps(data, slot.exercise);
        const turn = (times[slot.exercise] = (times[slot.exercise] ?? -1) + 1);
        // Pull-ups stay at bodyweight; everything else climbs from a third of
        // the way up its steps.
        const weight = steps.length === 0 || kindOf(data, slot.exercise) === "bodyweight" ? 0 : steps[Math.min(steps.length - 1, Math.floor(steps.length / 3) + turn)];
        return Array.from({ length: plannedSets(block) }, (_, set) => ({ exercise: slot.exercise, set: set + 1, lines: [{ weight, reps: slot.reps[1] }] }));
      }),
    );
    log.sessions.push({ id: String(startedAt), day: day.id, programme: data.programme.id, startedAt, endedAt: startedAt + 55 * 60 * 1000, finished: true, bodyweight: 182, sets });
    if (index % 5 === 0) log.weighIns.push({ at: startedAt - 60 * 60 * 1000, pounds: 183 - index * 0.2 });
  });
  return log;
}
