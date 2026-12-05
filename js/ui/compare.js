// Today beside last time, set by set: one row per set with today's numbers
// (the target, or what he logged once it is done) and last time's, as the
// Day screen and the plan show them. Last time is the engine's plan `last`;
// its sets carry their number, so a set skipped last time leaves a gap
// rather than shifting the rest. A plan saved before sets carried a number
// (a workout already running when the app updated) counts them in order.

import { COPY, compareName, linesText, skippedText } from "./copy.js";
import { el } from "./dom.js";

// Last time's sets by number: number → { lines, extra }.
export function lastBySet(last) {
  const sets = new Map();
  (last?.sets ?? []).forEach((set, index) => {
    const number = Number.isInteger(set.set) ? set.set : index + 1;
    const lines = Array.isArray(set.lines) && set.lines.length ? set.lines : [{ weight: set.weight, reps: set.reps }];
    sets.set(number, { lines, extra: set.extra === true });
  });
  return sets;
}

// Today's planned sets, then any set last time had beyond them (an added set,
// or more sets on another day that shares the exercise), in set order.
// `today` is a list of { set, lines | skipped | null, mark? }; a null entry
// is a set with no target yet.
export function compareRows(today, last) {
  const byNumber = lastBySet(last);
  const rows = today.map((entry) => ({ ...entry, last: byNumber.get(entry.set)?.lines ?? null }));
  const shown = new Set(today.map((entry) => entry.set));
  for (const [number, { lines }] of byNumber) if (!shown.has(number)) rows.push({ set: number, lines: null, last: lines });
  return rows.sort((a, b) => a.set - b.set);
}

const cellText = (lines, withWeight, skipped = false) => (skipped ? skippedText : lines ? linesText(lines, withWeight) : COPY.noSet);

// The table. `rows` from compareRows; `withWeight` false for reps-only
// exercises and pull-ups, whose numbers are reps alone.
export function compareTable({ exerciseName, rows, withWeight }) {
  return el(
    "table",
    { class: "compare", "aria-label": compareName(exerciseName) },
    el(
      "thead",
      {},
      el("tr", {}, el("th", { scope: "col" }, COPY.setColumn), el("th", { scope: "col" }, COPY.todayColumn), el("th", { scope: "col" }, COPY.lastColumn)),
    ),
    el(
      "tbody",
      {},
      rows.map((row) =>
        el(
          "tr",
          { "data-mark": row.mark ?? null },
          el("th", { scope: "row" }, String(row.set)),
          el("td", {}, cellText(row.lines, withWeight, row.skipped)),
          el("td", { class: "compare-last" }, cellText(row.last, withWeight)),
        ),
      ),
    ),
  );
}
