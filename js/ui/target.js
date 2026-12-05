// A set's target, as the player shows it: weight × reps, very large, with
// the loading under it ("Each side: 45 + 25 + 10"). An exercise with no
// weight (reps only, or pull-ups at bodyweight) shows its reps alone, and one
// still calibrating shows its reps with "Pick today's weight".

import { kindOf, showsWeight } from "../logic/sequence.js";
import { lastBySet } from "./compare.js";
import { COPY, eachText, lastSetText, lastTimeText, loadingText, repsWord, upText, weightText } from "./copy.js";
import { el } from "./dom.js";

function numberLine(kind, weight, reps, each, className) {
  const withWeight = showsWeight(kind) && weight !== null;
  // "8 reps each side": the reps word, where one shows, comes first.
  const words = [withWeight ? null : repsWord(reps), each].filter(Boolean).join(" ");
  return el(
    "p",
    { class: `target numbers ${className}` },
    withWeight && [el("span", { class: "target-weight" }, weightText(weight)), el("span", { class: "target-times" }, "×")],
    el("span", { class: "target-reps" }, String(reps)),
    words && el("span", { class: "target-words" }, words),
  );
}

// `weight` is what the set opens on; null while calibrating. Returns the
// target line and the line under it.
export function targetLines({ data, engine, step, weight, className = "" }) {
  const kind = kindOf(data, step.exercise);
  const load = weight === null ? null : loadingText(engine.loading(data, step.exercise, weight));
  const calibrating = weight === null && kind !== "reps";
  return [
    numberLine(kind, weight, step.reps, eachText(step), className),
    calibrating && step.kind === "work" && el("p", { class: "loading" }, COPY.pickTodaysWeight),
    load && el("p", { class: "loading" }, load),
  ];
}

// The gold level-up mark, "+10 lb", where the plan put the weight up from
// last time; null where it did not.
export function upMark(target, weight) {
  const lastWeight = target?.last?.sets[0]?.weight;
  const up = target?.change === "up" && weight !== null && Number.isFinite(lastWeight) && weight > lastWeight;
  return up ? el("span", { class: "up-mark reward" }, upText(weight - lastWeight)) : null;
}

// What he did on this same set last time, "Last time, set 1: 45 × 10", so it
// sits right under today's target; where last time had no such set, all of
// last time, "Last time: 185 × 8, 8, 7". With the level-up mark where
// today's weight went up. Only beside a working set.
export function lastTimeLine({ data, step, weight, target }) {
  if (step.kind !== "work" || !target?.last) return null;
  const withWeight = showsWeight(kindOf(data, step.exercise));
  const same = lastBySet(target.last).get(step.set);
  const text = same ? lastSetText(step, same.lines, withWeight) : lastTimeText(target.last, withWeight);
  return el("p", { class: "last-time" }, text, upMark(target, weight));
}
