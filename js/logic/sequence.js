// Turns one day from data/workouts.json into the flat list of steps he taps
// through, each with the rest that follows it. No DOM, no clock, and nothing
// from the engine: the day's plan (targets and warm-up weights) comes in as an
// argument, so the content check can work out a day's length from the data
// file alone.
//
// The order:
//   main lift   warm-ups (60 s after each) · set 1 · rest · set 2 · ... · set-up
//   superset    per round: exercise 1 · switch · exercise 2 · rest; the last
//               round ends in a set-up rest instead
//   finisher    set 1 · rest · set 2 · rest · set 3
// The set-up rest replaces the rest after a block's last set, and nothing
// follows the last set of the day. A set added through Adjust comes straight
// after the set it was added from, with the block's own rest before it.

const rest = (kind, seconds) => ({ kind, seconds });
const countTo = (count) => Array.from({ length: count }, (_, index) => index + 1);

export const findDay = (data, dayId) => data.days.find((day) => day.id === dayId) ?? null;
export const exerciseName = (data, exerciseId) => data.exercises[exerciseId]?.name ?? exerciseId;

// What an exercise is logged with: "barbell", "reps", "bodyweight" and so on.
export const kindOf = (data, exerciseId) => data.equipment[data.exercises[exerciseId]?.equipment]?.kind;

// Equipment that is logged without a weight on the target line: reps only,
// and pull-ups, whose added weight is said in the loading line instead.
export const showsWeight = (kind) => kind !== "reps" && kind !== "bodyweight";

// The exercises of a block, as slots: a superset has two, any other block one.
export const slotsOf = (block) => (block.kind === "superset" ? block.slots : [block]);

// A day's exercises, each once, in the order they first come up.
export const dayExerciseIds = (day) => [...new Set(day.blocks.flatMap((block) => slotsOf(block).map((slot) => slot.exercise)))];

// How many working sets a block plans for each of its exercises.
export const plannedSets = (block) => (block.kind === "superset" ? block.rounds : block.sets);

// Which superset a block is ("A" for the first, "B" for the second) and
// which main lift ("first", "second"), counted along the day.
export function blockPlaces(day) {
  const seen = { main: 0, superset: 0 };
  return day.blocks.map((block) => {
    if (!(block.kind in seen)) return 0;
    seen[block.kind] += 1;
    return seen[block.kind];
  });
}

// The middle of a rep range, rounded down: what a working set is taken to be
// on paper, and what a set's target is when no plan says otherwise.
export const middleOf = ([low, high]) => Math.floor((low + high) / 2);

function workStep(block, place, slot, set, plan) {
  const target = plan[slot.exercise];
  return {
    kind: "work",
    blockKind: block.kind,
    place,
    exercise: slot.exercise,
    each: slot.each ?? null,
    set,
    of: plannedSets(block),
    extra: set > plannedSets(block),
    range: slot.reps,
    reps: target?.reps?.[set - 1] ?? target?.reps?.at(-1) ?? middleOf(slot.reps),
    weight: target ? target.weight : null,
  };
}

function warmupSteps(data, block, place, plan) {
  const scheme = data.warmups[block.warmup] ?? [];
  const target = plan[block.exercise];
  return scheme.map((warmup, index) => ({
    kind: "warmup",
    blockKind: block.kind,
    place,
    exercise: block.exercise,
    each: block.each ?? null,
    set: index + 1,
    of: scheme.length,
    extra: false,
    range: null,
    reps: warmup.reps,
    weight: target?.warmups?.[index]?.weight ?? null,
    restAfter: rest("rest", data.rests.afterWarmupSeconds),
  }));
}

// A block's working sets in the order he does them, with the rest after each.
function workSteps(data, block, place, plan) {
  const slots = slotsOf(block);
  const isSuperset = block.kind === "superset";
  return countTo(plannedSets(block)).flatMap((set) =>
    slots.map((slot, position) => ({
      ...workStep(block, place, slot, set, plan),
      restAfter:
        isSuperset && position < slots.length - 1
          ? rest("switch", data.rests.supersetSwitchSeconds)
          : rest("rest", block.restSeconds),
    })),
  );
}

// Sets added through Adjust go straight after the exercise's last planned
// set. The block's rest comes before each one, and the last carries the rest
// the planned set had.
function withAddedSets(steps, block, place, plan, added) {
  return steps.flatMap((step) => {
    const count = added[step.exercise] ?? 0;
    if (step.extra || step.set !== plannedSets(block) || count === 0) return [step];
    const sets = countTo(count).map((n) => ({
      ...workStep(block, place, { exercise: step.exercise, each: step.each, reps: step.range }, step.set + n, plan),
      restAfter: n === count ? step.restAfter : rest("rest", block.restSeconds),
    }));
    return [{ ...step, restAfter: rest("rest", block.restSeconds) }, ...sets];
  });
}

// Every step of a day. `plan` is the engine's plan for the day (targets and
// warm-up weights) or {} for the day as written; `added` counts the sets
// added through Adjust, by exercise.
export function buildSteps(data, dayId, plan = {}, added = {}) {
  const day = findDay(data, dayId);
  if (!day) return null;
  const places = blockPlaces(day);
  const blocks = day.blocks.map((block, index) => {
    const place = places[index];
    const warmups = block.kind === "main" ? warmupSteps(data, block, place, plan) : [];
    const work = withAddedSets(workSteps(data, block, place, plan), block, place, plan, added);
    return [...warmups, ...work];
  });

  blocks.forEach((steps, index) => {
    const isLastBlock = index === blocks.length - 1;
    steps[steps.length - 1].restAfter = isLastBlock ? null : rest("setup", data.rests.betweenBlocksSeconds);
  });
  return blocks.flat();
}

// The on-paper length of a day as written, in seconds (R1-6): a working set
// takes the middle of its rep range, a warm-up its reps, each at the data
// file's seconds per rep and doubled for "each side", plus every rest.
export function paperSeconds(data, dayId) {
  const steps = buildSteps(data, dayId) ?? [];
  return steps.reduce((total, step) => {
    const reps = step.kind === "warmup" ? step.reps : middleOf(step.range);
    const lifting = reps * data.estimateSecondsPerRep * (step.each ? 2 : 1);
    return total + lifting + (step.restAfter?.seconds ?? 0);
  }, 0);
}
