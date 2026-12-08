// Every word the app shows around a workout that is not workout content.
// Plain sentence case and no emoji. Exercise, day and muscle names, sets,
// reps and rests come from data/workouts.json; nothing here names one.
//
// Celebration lines (short, and the only place "!" appears) are for real
// events only: a record, a level, a title, a streak week, a badge, finishing.
// They live in copy-progress.js, in CELEBRATIONS, and nowhere else.

import { formatElapsed, formatNumber } from "../logic/format.js";

export const COPY = {
  appName: "Jon Gym",
  back: "Back",
  start: "Start",
  done: "Done",
  adjust: "Adjust",
  pickWeight: "Pick weight",
  pickTodaysWeight: "Pick today's weight",
  resume: "Resume",
  pause: "Pause",
  paused: "Paused",
  stepBack: "Back one set",
  skipRest: "Skip",
  now: "Now",
  next: "Next",
  showPlan: "Show the plan",
  close: "Close",
  endWorkout: "End workout",
  endQuestion: "End this workout?",
  endDetail: "The sets you logged are kept.",
  continueWorkout: "Keep going",
  days: "Days",
  progress: "Progress",
  weighIn: "Weigh in",
  settings: "Settings",
  onPaper: "on paper",
  calibrating: "Pick on the day",
  bodyweightOnly: "Bodyweight",
  repsOnly: "Reps only",
  // Today beside last time, set by set, and the History screen and sheet
  history: "History",
  setColumn: "Set",
  todayColumn: "Today",
  lastColumn: "Last time",
  noSet: "–",
  weightChart: "Heaviest weight each session",
  weightName: "Heaviest weight",
  repsTotalChart: "Reps each session, all sets added up",
  repsTotalName: "Reps, all sets",
  everySession: "Every session",
  // The adjust sheet
  weight: "Weight",
  weightField: "Weight in pounds: tap to type any weight",
  reps: "Reps",
  anyWeight: "Every weight",
  fewerWeights: "Fewer weights",
  addDrop: "Add a drop",
  removeDrop: "Remove this drop",
  skipSet: "Skip this set",
  addSet: "Add a set after this one",
  save: "Save",
  lighter: "Lighter",
  heavier: "Heavier",
  fewerReps: "One rep fewer",
  moreReps: "One rep more",
  pounds: "lb",
  // Past workouts: a workout already logged, set by set, to change
  pastWorkouts: "Past workouts",
  pastWorkoutsDetail: "Pick a workout, then tap any set to change it.",
  pastWorkoutDetail: "Tap any set to change it. Records, XP and badges follow.",
  noPastWorkouts: "No workouts logged yet.",
  // Weighing in
  bodyweightTitle: "Your bodyweight",
  bodyweightDetail: "Pull-ups count it in their volume. Weigh in from Home to change it.",
  notNow: "Not now",
  // When the workouts do not load
  loadFailed: "The workouts did not load.",
  loadFailedDetail: "Check the connection, then try again.",
  tryAgain: "Try again",
};

const BLOCK_NAMES = {
  main: ["First lift", "Second lift"],
  superset: ["Superset A", "Superset B"],
  finisher: ["Finisher"],
};

const REST_NAMES = { rest: "Rest", switch: "Switch", setup: "Set up" };

const plural = (count, word, words = `${word}s`) => `${formatNumber(count)} ${count === 1 ? word : words}`;

export const blockName = (step) => BLOCK_NAMES[step.blockKind][Math.max(0, step.place - 1)];
export const restName = (kind) => REST_NAMES[kind];
export const weightText = (weight) => formatNumber(weight);
export const poundsText = (weight) => `${formatNumber(weight)} ${COPY.pounds}`;

// Where he is in the workout: "Warm-up 2 of 3", "Set 2 of 4",
// "Superset A · round 2 of 3", "Finisher · set 1 of 3".
export function stepLabel(step) {
  if (step.kind === "warmup") return step.of === 1 ? "Warm-up" : `Warm-up ${step.set} of ${step.of}`;
  const own = step.extra ? "extra set" : null;
  if (step.blockKind === "main") return own ? "Extra set" : `Set ${step.set} of ${step.of}`;
  const unit = step.blockKind === "superset" ? "round" : "set";
  return `${blockName(step)} · ${own ?? `${unit} ${step.set} of ${step.of}`}`;
}

// Reps as the target shows them: "8", or "9 each side".
export const eachText = (step) => (step.each === "side" ? "each side" : "");

// "4 × 6–10", with "each side" where the block asks for it.
export function setsAndRange(sets, [low, high], each) {
  return `${sets} × ${low}–${high}${each === "side" ? " each side" : ""}`;
}

// What to load, under the target. Null when there is nothing to say.
export function loadingText(load) {
  if (!load) return null;
  const plates = (list) => list.map(formatNumber).join(" + ");
  switch (load.kind) {
    case "barbell":
      return load.perSide.length ? `Each side: ${plates(load.perSide)}` : "The bar alone";
    case "horn":
      return load.plates.length ? `On the horn: ${plates(load.plates)}` : "Nothing on the horn";
    case "pair":
      return load.plates.length ? `Each cable: ${plates(load.plates)}` : "Nothing on the cables";
    case "dumbbell":
      return `Dial: ${formatNumber(load.dial)}`;
    case "bodyweight":
      return load.added > 0 ? `${COPY.bodyweightOnly} + ${formatNumber(load.added)}` : COPY.bodyweightOnly;
    default:
      return null;
  }
}

// One line of a set: "185 × 9", or "9 reps" where the weight is not shown.
export const liftText = ({ weight, reps }, withWeight = true) => (withWeight ? `${formatNumber(weight)} × ${reps}` : plural(reps, "rep"));

// A session's sets in one line, "185 × 8, 8, 7, 7"; a weight that changed
// between sets is written again: "185 × 8, 8, 175 × 9". Without a weight,
// "15, 16, 17 reps".
export function setsInLine(sets, withWeight) {
  let previous = null;
  const parts = sets.map(({ weight, reps }) => {
    const part = withWeight && weight !== previous ? liftText({ weight, reps }) : String(reps);
    previous = weight;
    return part;
  });
  return withWeight ? parts.join(", ") : `${parts.join(", ")} ${repsWord(sets.at(-1)?.reps)}`;
}

// "Last time: 185 × 8, 8, 7, 7".
export function lastTimeText(last, withWeight) {
  if (!last || last.sets.length === 0) return null;
  return `Last time: ${setsInLine(last.sets, withWeight)}`;
}

// This set last time, beside today's target on the set screen:
// "Last time, set 1: 45 × 10", or in a superset "Last time, round 2: 20 × 12".
export const lastSetText = (step, lines, withWeight) => `Last time, ${step.blockKind === "superset" ? "round" : "set"} ${step.set}: ${linesText(lines, withWeight)}`;

// The accessible name of an exercise's today-and-last-time table.
export const compareName = (exerciseName) => `${exerciseName}: today and last time, set by set`;

// "Lower history".
export const historyTitle = (dayName) => `${dayName} history`;

// The level-up mark beside a target that went up: "+10 lb".
export const upText = (by) => `+${poundsText(by)}`;

// One set as logged: "185 × 9", or with a drop "185 × 8, then 165 × 3".
export function linesText(lines, withWeight) {
  return lines.map((line) => liftText(line, withWeight)).join(", then ");
}

export const skippedText = "Skipped";

// A set of a past workout: "Set 2", "Round 2" in a superset, or "Extra set".
export const pastSetName = (set, isRound) => (set.extra ? "Extra set" : `${isRound ? "Round" : "Set"} ${set.set}`);
// "19 sets logged".
export const setsLoggedText = (count) => `${plural(count, "set")} logged`;
// What a set's button says to assistive technology: "Cable crossover, round 2: 30 × 6. Change it."
export const changeSetName = (exerciseName, setName, lines) => `${exerciseName}, ${setName.toLowerCase()}: ${lines}. Change it.`;
export const dropName = (number) => `Drop ${number}`;
export const addRestLabel = (seconds) => `+${seconds} s`;
export const addRestName = (seconds) => `Add ${plural(seconds, "second")}`;
// The hour he aims for, said in minutes: "/ 60:00".
export const targetText = (targetMs) => `/ ${Math.round(targetMs / 60_000)}:00`;
export const paperText = (seconds) => `${formatElapsed(seconds * 1000)} ${COPY.onPaper}`;
export const repsWord = (reps) => (reps === 1 ? "rep" : "reps");
export const setsDoneText = (done, total) => `${done} of ${plural(total, "set")} done`;

// The note he sees when a rest ran out while the app was in the background.
export function restEndedText(agoMs) {
  const totalSeconds = Math.floor(agoMs / 1000);
  const totalMinutes = Math.floor(totalSeconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  let ago = plural(totalSeconds, "second");
  if (hours > 0) ago = minutes > 0 ? `${plural(hours, "hour")} ${plural(minutes, "minute")}` : plural(hours, "hour");
  else if (totalMinutes > 0) ago = plural(totalMinutes, "minute");
  return `Rest ended ${ago} ago`;
}

// The record line on the rest screen, in gold: "Record · heaviest: 195".
export function recordText({ kinds, weight, reps }, withWeight) {
  const [first] = ["weight", "e1rm", "reps"].filter((kind) => kinds.includes(kind));
  if (first === "weight" && withWeight) return `Record · heaviest: ${formatNumber(weight)}`;
  if (first === "e1rm" && withWeight) return `Record · best estimated max: ${formatNumber(Math.round(weight * (1 + reps / 30)))}`;
  if (!withWeight) return `Record · most reps: ${reps}`;
  return `Record · most reps at ${formatNumber(weight)}: ${reps}`;
}

export { plural };
