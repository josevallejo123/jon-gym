// The weights each piece of equipment can make, and how to load them
// (BRIEF §4). Everything is worked out from the plate counts in the data file
// by searching every combination, never from a step size: greedy loading
// fails (50 a side is 35 + 15, not 45 + nothing), and the fewest plates wins.

import { isNumber } from "./log.js";

// Plate sums are kept to a thousandth so 2.5 lb plates would add up cleanly.
const key = (pounds) => Math.round(pounds * 1000) / 1000;

function plateCounts(data) {
  const plates = Array.isArray(data?.plates) ? data.plates : [];
  return plates
    .filter((p) => p && isNumber(p.pounds) && p.pounds > 0 && Number.isInteger(p.count) && p.count > 0)
    .map((p) => ({ pounds: p.pounds, count: p.count }))
    .sort((a, b) => b.pounds - a.pounds);
}

// Heaviest first: does `a` beat `b` on a tie in plate count?
function heavier(a, b) {
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

// Every sum the plates can make → the plates that make it, heaviest first.
// `perSide` halves each count, for loads that must match on two sides.
function search(data, perSide) {
  const plates = plateCounts(data).map((p) => ({ pounds: p.pounds, count: perSide ? Math.floor(p.count / 2) : p.count }));
  const best = new Map();
  const walk = (index, chosen, sum) => {
    if (index === plates.length) {
      const k = key(sum);
      const kept = best.get(k);
      if (!kept || chosen.length < kept.length || (chosen.length === kept.length && heavier(chosen, kept))) {
        best.set(k, [...chosen]);
      }
      return;
    }
    const { pounds, count } = plates[index];
    for (let n = 0; n <= count; n += 1) {
      walk(index + 1, n === 0 ? chosen : [...chosen, ...Array(n).fill(pounds)], sum + n * pounds);
    }
  };
  walk(0, [], 0);
  return best;
}

const cache = new WeakMap();

function sums(data, perSide) {
  if (!data || typeof data !== "object") return new Map();
  let entry = cache.get(data);
  if (!entry) {
    entry = {};
    cache.set(data, entry);
  }
  const name = perSide ? "perSide" : "all";
  if (!entry[name]) entry[name] = search(data, perSide);
  return entry[name];
}

function equipmentOf(data, exerciseId) {
  const exercise = data?.exercises?.[exerciseId];
  const equipment = exercise ? data?.equipment?.[exercise.equipment] : null;
  return equipment && typeof equipment === "object" ? equipment : null;
}

// The equipment kind behind an exercise, or null when the data doesn't say.
export function kindOf(data, exerciseId) {
  return equipmentOf(data, exerciseId)?.kind ?? null;
}

function dialSteps(steps) {
  const clean = Array.isArray(steps) ? steps.filter((s) => isNumber(s) && s >= 0) : [];
  return [...new Set(clean)].sort((a, b) => a - b);
}

function barOf(equipment) {
  return isNumber(equipment.bar) && equipment.bar >= 0 ? equipment.bar : 0;
}

const ascending = (map) => [...map.keys()].sort((a, b) => a - b);

export function weightSteps(data, exerciseId) {
  const equipment = equipmentOf(data, exerciseId);
  switch (equipment?.kind) {
    case "barbell":
      return ascending(sums(data, true)).map((side) => key(barOf(equipment) + 2 * side));
    case "horn":
      return ascending(sums(data, false));
    case "pair":
      return ascending(sums(data, true));
    case "dumbbell":
      return dialSteps(equipment.steps);
    case "bodyweight":
      return dialSteps([0, ...(data.equipment?.[equipment.added]?.steps ?? [])]);
    default:
      return [];
  }
}

export function loading(data, exerciseId, weight) {
  const equipment = equipmentOf(data, exerciseId);
  if (!equipment) return null;
  if (equipment.kind === "reps") return { kind: "reps" };
  if (!isNumber(weight)) return null;
  switch (equipment.kind) {
    case "barbell": {
      const side = sums(data, true).get(key((weight - barOf(equipment)) / 2));
      return side ? { kind: "barbell", perSide: [...side] } : null;
    }
    case "horn":
    case "pair": {
      const plates = sums(data, equipment.kind === "pair").get(key(weight));
      return plates ? { kind: equipment.kind, plates: [...plates] } : null;
    }
    case "dumbbell":
    case "bodyweight": {
      if (!weightSteps(data, exerciseId).includes(weight)) return null;
      return equipment.kind === "dumbbell" ? { kind: "dumbbell", dial: weight } : { kind: "bodyweight", added: weight };
    }
    default:
      return null;
  }
}

// The heaviest step at or under `weight`; the lightest step when every step
// is heavier (the bar alone, nothing on the horn); `weight` itself when the
// equipment has no steps.
export function roundDown(steps, weight) {
  if (steps.length === 0) return weight;
  let found = steps[0];
  for (const step of steps) if (step <= weight) found = step;
  return found;
}

export function stepAbove(steps, weight) {
  return steps.find((step) => step > weight) ?? null;
}

export function stepBelow(steps, weight) {
  let found = null;
  for (const step of steps) if (step < weight) found = step;
  return found;
}
