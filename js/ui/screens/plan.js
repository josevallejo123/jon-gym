// The plan of the workout in progress, opened from the player's top bar: the
// whole workout, block by block, with one mark per working set and, set by
// set, today (what he logged once a set is done, the target before) beside
// last time. It only shows; the player carries on behind it. History opens
// the day's history over the player.

import { findDay, kindOf, showsWeight } from "../../logic/sequence.js";
import { compareRows, compareTable } from "../compare.js";
import { blockName, COPY, setsAndRange, setsDoneText } from "../copy.js";
import { button, closeOnBackdrop, el, fill } from "../dom.js";
import { stillDrawing } from "../drawing.js";

// Where each step is: done, the one he is at ("now" on a set, "next" during
// the rest that leads to it), or left.
function markOf(index, { stepIndex, phase }) {
  const current = phase === "rest" ? stepIndex + 1 : stepIndex;
  if (index < current) return "done";
  if (index > current) return "left";
  return phase === "rest" ? "next" : "now";
}

// The steps of a day grouped into its blocks, and each block's exercises in
// the order they first come up.
function groups(steps) {
  const blocks = [];
  steps.forEach((step, index) => {
    const key = `${step.blockKind} ${step.place}`;
    let block = blocks.at(-1);
    if (block?.key !== key) {
      block = { key, step, exercises: new Map() };
      blocks.push(block);
    }
    if (!block.exercises.has(step.exercise)) block.exercises.set(step.exercise, []);
    block.exercises.get(step.exercise).push({ step, index });
  });
  return blocks;
}

function exerciseRow(data, entries, view) {
  const work = entries.filter(({ step }) => step.kind === "work");
  // The sets and range are a working set's: warm-ups have neither.
  const { exercise, each, of, range } = (work[0] ?? entries[0]).step;
  const marks = work.map(({ index }) => markOf(index, view));
  const isHere = entries.some(({ index }) => ["now", "next"].includes(markOf(index, view)));
  const withWeight = showsWeight(kindOf(data, exercise));
  const done = work.map(({ index }) => view.logged[index]).filter(Boolean);
  const last = view.plan?.[exercise]?.last ?? null;
  const today = work.map(({ step, index }) => {
    const mark = markOf(index, view);
    const logged = view.logged[index];
    if (logged) return { set: step.set, lines: logged.skipped ? null : logged.lines, skipped: logged.skipped === true, mark };
    const weight = view.weights?.[index] ?? null;
    return { set: step.set, lines: weight === null && withWeight ? null : [{ weight: weight ?? 0, reps: step.reps }], mark };
  });

  return el(
    "li",
    { class: "plan-row", "data-here": isHere },
    stillDrawing(exercise, data.exercises[exercise]),
    el(
      "div",
      { class: "plan-words" },
      el("p", { class: "plan-name" }, data.exercises[exercise].name),
      el("p", { class: "plan-sets muted" }, setsAndRange(of, range, each)),
      el(
        "p",
        { class: "plan-marks" },
        el(
          "span",
          { class: "plan-dots", role: "img", "aria-label": setsDoneText(marks.filter((mark) => mark === "done").length, marks.length) },
          marks.map((mark) => el("span", { class: "plan-dot", "data-mark": mark })),
        ),
        isHere && el("span", { class: "plan-word" }, view.phase === "rest" ? COPY.next : COPY.now),
      ),
      (last || done.length > 0) && compareTable({ exerciseName: data.exercises[exercise].name, rows: compareRows(today, last), withWeight }),
    ),
  );
}

export function planSheet(data, { onHistory }) {
  const list = el("div", { class: "sheet-list plan-list", tabindex: "-1", autofocus: true });
  const sheet = closeOnBackdrop(
    el(
      "dialog",
      { class: "sheet plan-sheet", "aria-labelledby": "plan-title" },
      list,
      el(
        "footer",
        { class: "sheet-actions" },
        button(COPY.history, () => {
          sheet.close();
          onHistory();
        }),
        button(COPY.close, () => sheet.close(), "button-main"),
      ),
    ),
  );

  function paint(view) {
    fill(
      list,
      el("h2", { class: "sheet-title", id: "plan-title" }, findDay(data, view.dayId).name),
      groups(view.steps).map((block) =>
        el(
          "section",
          { class: "plan-group" },
          el("h3", { class: "group-name" }, blockName(block.step)),
          el("ul", {}, [...block.exercises.values()].map((entries) => exerciseRow(data, entries, view))),
        ),
      ),
    );
  }

  // The latest view, drawn when the sheet opens and while it is open.
  let latest = null;
  return {
    element: sheet,
    update(view) {
      latest = view;
      if (sheet.open) paint(view);
    },
    // Opens with the exercise he is at in the middle, or as near as it goes.
    show() {
      paint(latest);
      sheet.showModal();
      const here = list.querySelector('[data-here=""]');
      if (!here) return;
      const [box, row] = [list.getBoundingClientRect(), here.getBoundingClientRect()];
      list.scrollTop += row.top - box.top - (box.height - row.height) / 2;
    },
  };
}
