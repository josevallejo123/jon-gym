// Advanced adjust: a sheet for logging what really happened on a working
// set, over the player, or for changing a set already logged, over a past
// workout. The weight moves in the equipment's real steps, every weight it
// can make is two taps away, and a tap on the number itself types in any
// weight, one the steps cannot make included (asked for 2026-12-07). Reps
// move by taps. A drop adds a second line under the first. The set can be
// skipped, and after an exercise's last set, one more can be added. Save
// hands back what was set.

import { DROP_SHARE, REPS_MAX, REPS_MIN, WEIGHT_MAX } from "../../config.js";
import { parseWeight } from "../../logic/format.js";
import { kindOf } from "../../logic/sequence.js";
import { COPY, dropName, stepLabel, weightText } from "../copy.js";
import { button, closeOnBackdrop, el, fill, stepButton, uniqueId } from "../dom.js";

// The step at or below a weight, for a weight that is not one of the steps.
const nearestIndex = (steps, weight) => Math.max(0, steps.findLastIndex((step) => step <= weight));

// Where − and + go from a weight, which may be off the steps (typed in), or
// none yet: + then goes to the lightest step and − nowhere.
const lighterStep = (steps, weight) => (weight === null ? null : steps.findLast((step) => step < weight) ?? null);
const heavierStep = (steps, weight) => (weight === null ? steps[0] ?? null : steps.find((step) => step > weight) ?? null);

// The field shows a weight as it is typed: "52.5", never "1,000".
const fieldText = (weight) => (weight === null ? "" : String(weight));

function toggle(label, pressed, onclick) {
  return el("button", { class: "toggle", type: "button", "aria-pressed": String(pressed), onclick }, el("span", { class: "toggle-box", "aria-hidden": "true" }), label);
}

export function adjustSheet({ data, engine, onSave }) {
  const body = el("div", { class: "sheet-list adjust-body", tabindex: "-1", autofocus: true });
  const save = button(COPY.save, () => {
    sheet.close();
    onSave(state.skipped ? { skipped: true } : { lines: state.lines.map((line) => ({ ...line })), addSet: state.addSet });
  }, "button-main");
  const sheet = closeOnBackdrop(
    el("dialog", { class: "sheet adjust-sheet", "aria-labelledby": "adjust-title" }, body, el("footer", { class: "sheet-actions" }, save)),
  );

  let state = null;
  let context = null;

  const ready = () => state.skipped || !context.weighted || state.lines.every((line) => line.weight !== null);
  const updateSave = () => {
    save.disabled = !ready();
  };

  // The number between − and + is a field: a tap brings up the keypad, and
  // what is typed is taken as it is typed. The sheet is not redrawn while he
  // types, so the keypad stays up and a tap on − or + straight after lands;
  // only what depends on the weight is brought up to date.
  function weightStepper(line, index) {
    const { steps } = context;
    const id = uniqueId("weight");
    const lighter = stepButton("minus", COPY.lighter, () => {
      line.weight = lighterStep(steps, line.weight);
      paint();
    });
    const heavier = stepButton("plus", COPY.heavier, () => {
      line.weight = heavierStep(steps, line.weight);
      paint();
    });
    const open = state.choosing === index;
    const chips = open
      ? steps.map((weight) =>
          el("button", { class: "chip", type: "button", "aria-pressed": "false", onclick: () => { line.weight = weight; state.choosing = null; paint(); } }, weightText(weight)),
        )
      : [];

    function refresh() {
      lighter.disabled = lighterStep(steps, line.weight) === null;
      heavier.disabled = heavierStep(steps, line.weight) === null;
      chips.forEach((chip, at) => chip.setAttribute("aria-pressed", String(steps[at] === line.weight)));
      updateSave();
    }

    let lastGood = line.weight;
    const field = el("input", {
      class: "step-field numbers",
      id,
      type: "text",
      inputmode: "decimal",
      enterkeyhint: "done",
      autocomplete: "off",
      autocorrect: "off",
      spellcheck: "false",
      placeholder: COPY.noSet,
      value: fieldText(line.weight),
      "aria-label": COPY.weightField,
      // What is there is picked, so typing replaces it (once the tap that focused it is over).
      onfocus: () => setTimeout(() => field.setSelectionRange(0, field.value.length)),
      oninput: () => {
        line.weight = parseWeight(field.value, WEIGHT_MAX);
        if (line.weight !== null) lastGood = line.weight;
        refresh();
      },
      // Leaving the field tidies what was typed ("95." reads "95"), and what
      // is no weight at all goes back to the last weight that was one.
      onchange: () => {
        if (line.weight === null && lastGood !== null) {
          line.weight = lastGood;
          refresh();
        }
        field.value = fieldText(line.weight);
      },
      onkeydown: (event) => {
        if (event.key === "Enter") field.blur();
      },
    });
    refresh();
    return [
      el("label", { class: "field-label", for: id }, COPY.weight),
      el("div", { class: "stepper" }, lighter, el("label", { class: "step-value", for: id }, field, el("span", { class: "step-unit", "aria-hidden": "true" }, COPY.pounds)), heavier),
      el(
        "div",
        { class: "adjust-choices" },
        el("button", { class: "quiet-link", type: "button", "aria-expanded": String(open), onclick: () => { state.choosing = open ? null : index; paint(); } }, open ? COPY.fewerWeights : COPY.anyWeight),
      ),
      open && el("div", { class: "chips", role: "group", "aria-label": COPY.anyWeight }, chips),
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
    const { canAddSet, name, detail } = context;
    updateSave();
    fill(
      body,
      el("h2", { class: "sheet-title", id: "adjust-title" }, name),
      el("p", { class: "sheet-detail" }, detail),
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
    // which case every weight shows at once) and its target reps. A set
    // already logged opens on its lines as logged, or skipped, and `detail`
    // then says which set it is.
    show({ step, weight, canAddSet = false, lines = null, skipped = false, detail = null }) {
      const kind = kindOf(data, step.exercise);
      const weighted = kind !== "reps";
      context = {
        canAddSet,
        weighted,
        steps: engine.weightSteps(data, step.exercise),
        name: data.exercises[step.exercise].name,
        detail: detail ?? stepLabel(step),
      };
      const opening = lines?.length ? lines.map((line) => ({ weight: weighted ? line.weight : 0, reps: line.reps })) : [{ weight: weighted ? weight : 0, reps: step.reps }];
      state = {
        lines: opening,
        skipped,
        addSet: false,
        choosing: weighted && opening[0].weight === null ? 0 : null,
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
