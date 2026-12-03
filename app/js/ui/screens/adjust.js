// Advanced adjust: a sheet over the player for logging what really happened
// on a working set, all by taps. The weight moves in the equipment's real
// steps, and every weight it can make is two taps away. A drop adds a second
// line under the first. The set can be skipped, and after an exercise's last
// set, one more can be added. Save logs it and starts the rest.

import { DROP_SHARE, REPS_MAX, REPS_MIN } from "../../config.js";
import { COPY, dropName, stepLabel, weightText } from "../copy.js";
import { kindOf } from "../../logic/sequence.js";
import { button, closeOnBackdrop, el, fill, stepButton } from "../dom.js";

// The step at or below a weight, for a weight that is not one of the steps.
const nearestIndex = (steps, weight) => Math.max(0, steps.findLastIndex((step) => step <= weight));

function toggle(label, pressed, onclick) {
  return el("button", { class: "toggle", type: "button", "aria-pressed": String(pressed), onclick }, el("span", { class: "toggle-box", "aria-hidden": "true" }), label);
}

export function adjustSheet({ data, engine, onSave }) {
  const body = el("div", { class: "sheet-list adjust-body", tabindex: "-1", autofocus: true });
  const save = button(COPY.save, () => {
    sheet.close();
    onSave(state.skipped ? { skipped: true } : { lines: state.lines, addSet: state.addSet });
  }, "button-main");
  const sheet = closeOnBackdrop(
    el("dialog", { class: "sheet adjust-sheet", "aria-labelledby": "adjust-title" }, body, el("footer", { class: "sheet-actions" }, save)),
  );

  let state = null;
  let context = null;

  function weightStepper(line, index) {
    const { steps } = context;
    const at = line.weight === null ? -1 : nearestIndex(steps, line.weight);
    const move = (by) => {
      const next = at === -1 ? 0 : Math.min(steps.length - 1, Math.max(0, at + by));
      line.weight = steps[next];
      paint();
    };
    const open = state.choosing === index;
    const value = el(
      "button",
      { class: "step-value numbers", type: "button", "aria-expanded": String(open), "aria-label": `${COPY.weight}: ${line.weight === null ? COPY.pickWeight : weightText(line.weight)}. ${open ? COPY.fewerWeights : COPY.anyWeight}`, onclick: () => { state.choosing = open ? null : index; paint(); } },
      line.weight === null ? el("span", { class: "step-unit" }, COPY.pickWeight) : [weightText(line.weight), el("span", { class: "step-unit" }, COPY.pounds)],
    );
    const chips = open && el(
      "div",
      { class: "chips", role: "group", "aria-label": COPY.anyWeight },
      steps.map((weight) =>
        el("button", { class: "chip", type: "button", "aria-pressed": String(weight === line.weight), onclick: () => { line.weight = weight; state.choosing = null; paint(); } }, weightText(weight)),
      ),
    );
    return [
      el("p", { class: "field-label" }, COPY.weight),
      el("div", { class: "stepper" }, stepButton("minus", COPY.lighter, () => move(-1), at <= 0), value, stepButton("plus", COPY.heavier, () => move(1), at >= steps.length - 1)),
      chips,
    ];
  }

  function repsStepper(line) {
    const move = (by) => {
      line.reps = Math.min(REPS_MAX, Math.max(REPS_MIN, line.reps + by));
      paint();
    };
    return [
      el("p", { class: "field-label" }, COPY.reps),
      el(
        "div",
        { class: "stepper" },
        stepButton("minus", COPY.fewerReps, () => move(-1), line.reps <= REPS_MIN),
        el("p", { class: "step-value numbers", "aria-live": "polite", "aria-label": `${COPY.reps}: ${line.reps}` }, String(line.reps)),
        stepButton("plus", COPY.moreReps, () => move(1), line.reps >= REPS_MAX),
      ),
    ];
  }

  function lineFields(line, index) {
    return el(
      "section",
      { class: "adjust-line" },
      index > 0 && el("div", { class: "drop-head" }, el("p", { class: "drop-name" }, dropName(index)), button(COPY.removeDrop, () => { state.lines.splice(index, 1); paint(); }, "button-fit")),
      context.weighted && weightStepper(line, index),
      repsStepper(line),
    );
  }

  function addDrop() {
    const above = state.lines.at(-1);
    const weight = context.weighted && above.weight !== null ? context.steps[nearestIndex(context.steps, above.weight * DROP_SHARE)] : above.weight;
    state.lines.push({ weight, reps: Math.max(REPS_MIN, Math.ceil(above.reps / 2)) });
    paint();
  }

  function paint() {
    const { step, canAddSet, name } = context;
    const ready = state.skipped || !context.weighted || state.lines.every((line) => line.weight !== null);
    save.disabled = !ready;
    fill(
      body,
      el("h2", { class: "sheet-title", id: "adjust-title" }, name),
      el("p", { class: "sheet-detail" }, stepLabel(step)),
      !state.skipped && state.lines.map(lineFields),
      !state.skipped && el("div", { class: "adjust-more" }, button(COPY.addDrop, addDrop)),
      el(
        "div",
        { class: "toggles" },
        toggle(COPY.skipSet, state.skipped, () => { state.skipped = !state.skipped; paint(); }),
        canAddSet && !state.skipped && toggle(COPY.addSet, state.addSet, () => { state.addSet = !state.addSet; paint(); }),
      ),
    );
  }

  return {
    element: sheet,
    // Opens on the set as it stands: its weight (null while calibrating, in
    // which case every weight shows at once) and its target reps.
    show({ step, weight, canAddSet }) {
      const kind = kindOf(data, step.exercise);
      const weighted = kind !== "reps";
      context = {
        step,
        canAddSet,
        weighted,
        steps: engine.weightSteps(data, step.exercise),
        name: data.exercises[step.exercise].name,
      };
      state = {
        lines: [{ weight: weighted ? weight : 0, reps: step.reps }],
        skipped: false,
        addSet: false,
        choosing: weighted && weight === null ? 0 : null,
      };
      paint();
      sheet.showModal();
    },
    close: () => sheet.close(),
    get open() {
      return sheet.open;
    },
  };
}
