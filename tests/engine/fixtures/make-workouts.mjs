// Writes workouts.json: a fixture shaped exactly like PROMPTS §3.2, with the
// five days of BRIEF §9. Run: node tests/engine/fixtures/make-workouts.mjs
import { writeFileSync } from "node:fs";

const ex = (name, equipment, muscle, frames = 2) => [name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), { name, equipment, muscle, frames, still: 1 }];
const exercises = Object.fromEntries([
  ex("Barbell bench press", "barbell", "chest", 3), ex("Barbell bent-over row", "barbell", "back"),
  ex("Incline dumbbell press", "dumbbells", "chest"), ex("Lat pulldown", "cable", "back"),
  ex("Dumbbell curl", "dumbbells", "biceps"), ex("Rope triceps pushdown", "cable", "triceps"),
  ex("Swing-arm lateral raise", "swing-arm", "side-delts"), ex("Trap bar deadlift", "trap-bar", "quads"),
  ex("Barbell split squat", "barbell", "quads"), ex("Leg extension", "leg-machine", "quads"),
  ex("Seated leg curl", "leg-machine", "hamstrings"), ex("Standing dumbbell calf raise", "dumbbells", "calves"),
  ex("Ab wheel rollout", "bodyweight", "abs"), ex("Standing barbell overhead press", "barbell", "front-delts"),
  ex("Incline barbell bench press", "barbell", "chest"), ex("Cable crossover", "cables-both", "chest"),
  ex("Overhead rope triceps extension", "cable", "triceps"), ex("Dumbbell skull crusher", "dumbbells", "triceps"),
  ex("Pull-up", "pull-up-bar", "back"), ex("Landmine one-arm row", "landmine", "back"),
  ex("Seated cable row", "cable", "back"), ex("Cable face pull", "cable", "rear-delts"),
  ex("Incline dumbbell curl", "dumbbells", "biceps"), ex("Hammer curl", "dumbbells", "biceps"),
  ex("Barbell Romanian deadlift", "barbell", "hamstrings"), ex("Barbell hip thrust", "barbell", "glutes"),
  ex("Dumbbell Bulgarian split squat", "dumbbells", "quads"), ex("Single-leg dumbbell calf raise", "dumbbells", "calves"),
  ex("Hanging knee raise", "bodyweight", "abs"),
]);

const main = (exercise, sets, reps, restSeconds, warmup, each) => ({ kind: "main", exercise, sets, reps, restSeconds, warmup, ...(each ? { each: "side" } : {}) });
const slot = (exercise, reps, each) => ({ exercise, reps, ...(each ? { each: "side" } : {}) });
const superset = (a, b) => ({ kind: "superset", rounds: 3, restSeconds: 90, slots: [a, b] });
const finisher = (exercise, reps) => ({ kind: "finisher", exercise, sets: 3, reps, restSeconds: 60 });

const data = {
  programme: { id: "block-1", name: "Block 1", weeks: 8 },
  weeklyGoal: 5,
  targetSeconds: 3600,
  estimateSecondsPerRep: 3,
  rests: { afterWarmupSeconds: 60, supersetSwitchSeconds: 20, betweenBlocksSeconds: 120, addRestSeconds: 15 },
  warmups: {
    ramp3: [{ percent: 40, reps: 8 }, { percent: 60, reps: 5 }, { percent: 80, reps: 3 }],
    ramp1: [{ percent: 70, reps: 5 }],
    easy1: [{ percent: 0, reps: 5 }],
  },
  plates: [{ pounds: 45, count: 2 }, { pounds: 35, count: 4 }, { pounds: 25, count: 2 }, { pounds: 15, count: 2 }, { pounds: 10, count: 2 }],
  equipment: {
    barbell: { name: "Barbell", kind: "barbell", bar: 45 },
    "trap-bar": { name: "Trap bar", kind: "barbell", bar: 40 },
    landmine: { name: "Landmine", kind: "horn" },
    cable: { name: "Cable", kind: "horn" },
    "cables-both": { name: "Both cables", kind: "pair" },
    "swing-arm": { name: "Swing arm", kind: "horn" },
    "leg-machine": { name: "Leg machine", kind: "horn" },
    dumbbells: { name: "Dumbbells", kind: "dumbbell", steps: [5, 7.5, 10, 12.5, 15, 17.5, 20, 22.5, 25, 30, 35, 40, 45, 50, 52.5] },
    "pull-up-bar": { name: "Pull-up bar", kind: "bodyweight", added: "dumbbells" },
    bodyweight: { name: "Bodyweight", kind: "reps" },
  },
  muscles: { chest: "Chest", back: "Back", "front-delts": "Front delts", "side-delts": "Side delts", "rear-delts": "Rear delts", biceps: "Biceps", triceps: "Triceps", quads: "Quads", hamstrings: "Hamstrings", glutes: "Glutes", calves: "Calves", abs: "Abs" },
  exercises,
  days: [
    { id: "upper", name: "Upper", blocks: [
      main("barbell-bench-press", 4, [6, 10], 150, "ramp3"),
      main("barbell-bent-over-row", 4, [6, 10], 120, "ramp1"),
      superset(slot("incline-dumbbell-press", [10, 12]), slot("lat-pulldown", [10, 12])),
      superset(slot("dumbbell-curl", [10, 12]), slot("rope-triceps-pushdown", [10, 12])),
      finisher("swing-arm-lateral-raise", [12, 20]) ] },
    { id: "lower", name: "Lower", blocks: [
      main("trap-bar-deadlift", 4, [6, 10], 150, "ramp3"),
      main("barbell-split-squat", 3, [8, 10], 120, "ramp1", true),
      superset(slot("leg-extension", [12, 15]), slot("seated-leg-curl", [10, 12])),
      superset(slot("standing-dumbbell-calf-raise", [12, 15]), slot("ab-wheel-rollout", [8, 12])) ] },
    { id: "push", name: "Push", blocks: [
      main("standing-barbell-overhead-press", 4, [6, 10], 150, "ramp3"),
      main("incline-barbell-bench-press", 3, [6, 10], 120, "ramp1"),
      superset(slot("cable-crossover", [12, 15]), slot("swing-arm-lateral-raise", [12, 20])),
      superset(slot("overhead-rope-triceps-extension", [10, 15]), slot("dumbbell-skull-crusher", [10, 12])) ] },
    { id: "pull", name: "Pull", blocks: [
      main("pull-up", 4, [6, 10], 150, "easy1"),
      main("landmine-one-arm-row", 3, [8, 12], 120, "ramp1", true),
      superset(slot("seated-cable-row", [10, 12]), slot("cable-face-pull", [12, 15])),
      superset(slot("incline-dumbbell-curl", [10, 12]), slot("swing-arm-lateral-raise", [12, 20])),
      finisher("hammer-curl", [10, 12]) ] },
    { id: "legs", name: "Legs", blocks: [
      main("barbell-romanian-deadlift", 4, [6, 10], 150, "ramp3"),
      main("barbell-hip-thrust", 3, [8, 12], 120, "ramp1"),
      superset(slot("dumbbell-bulgarian-split-squat", [8, 12], true), slot("seated-leg-curl", [10, 12])),
      superset(slot("single-leg-dumbbell-calf-raise", [10, 15], true), slot("hanging-knee-raise", [10, 15])) ] },
  ],
};

writeFileSync(new URL("./workouts.json", import.meta.url), JSON.stringify(data, null, 2) + "\n");
