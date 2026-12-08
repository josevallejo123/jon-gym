// Past workouts (asked for 2026-12-07): every workout in the log, newest
// first, and one of them set by set, where a tap on any set opens the adjust
// sheet on it as logged, to change its weight, reps or drops, or whether it
// was skipped. Nothing else about the workout changes, and nothing has to be
// done again: Save writes the one set back (logic/past.js says how).

import { REPS_MIN } from "../../config.js";
import { changeSet, exerciseGroups, inSuperset, openingFor } from "../../logic/past.js";
import { findDay, kindOf, showsWeight } from "../../logic/sequence.js";
import { changeSetName, COPY, linesText, pastSetName, setsLoggedText, skippedText } from "../copy.js";
import { dateText, shortDateText } from "../copy-progress.js";
import { el, fill, rowLink, topbar } from "../dom.js";
import { stillDrawing } from "../drawing.js";
import { pastAddress } from "../routes.js";
import { adjustSheet } from "./adjust.js";

const dayName = (data, workout) => findDay(data, workout.day)?.name ?? workout.day;
const loggedCount = (workout) => workout.sets.filter((set) => !set.skipped && set.lines.length > 0).length;

export function pastWorkoutsScreen({ data, log, goBack }) {
  const newestFirst = [...log.sessions].reverse();
  return el(
    "main",
    { class: "screen past" },
    topbar(goBack),
    el("h1", { class: "screen-title" }, COPY.pastWorkouts),
    newestFirst.length === 0
      ? el("p", { class: "muted" }, COPY.noPastWorkouts)
      : [
          el("p", { class: "muted past-detail" }, COPY.pastWorkoutsDetail),
          el(
            "nav",
            { class: "row-links" },
            newestFirst.map((workout) =>
              rowLink(pastAddress(workout.id), el("span", {}, dayName(data, workout)), el("span", { class: "row-note muted" }, `${shortDateText(workout.startedAt)} · ${setsLoggedText(loggedCount(workout))}`)),
            ),
          ),
        ],
  );
}

// `onSave` takes the changed workout, keeps it, and hands back the workout as
// the log now holds it, which the screen then shows.
export function pastWorkoutScreen({ data, engine, workout, goBack, onSave }) {
  let shown = workout;
  let editing = null;
  const adjust = adjustSheet({
    data,
    engine,
    onSave: (entry) => {
      shown = onSave(changeSet(shown, editing, entry));
      paint();
    },
  });
  const groups = el("div", { class: "past-groups" });

  function setRow(exercise, { index, set }) {
    const withWeight = showsWeight(kindOf(data, exercise));
    const name = pastSetName(set, inSuperset(data, shown, exercise));
    const lines = set.skipped || set.lines.length === 0 ? skippedText : linesText(set.lines, withWeight);
    const open = () => {
      editing = index;
      const opening = openingFor(data, shown, index, REPS_MIN);
      adjust.show({
        step: { exercise, reps: opening.reps },
        weight: opening.weight,
        lines: set.skipped ? null : set.lines,
        skipped: set.skipped === true || set.lines.length === 0,
        detail: `${shortDateText(shown.startedAt)} · ${name}`,
      });
    };
    return el(
      "li",
      {},
      el(
        "button",
        { class: "set-row", type: "button", "aria-label": changeSetName(data.exercises[exercise].name, name, lines), onclick: open },
        el("span", { class: "set-row-name" }, name),
        el("span", { class: `set-row-lines numbers${set.skipped ? " muted" : ""}` }, lines),
      ),
    );
  }

  function paint() {
    fill(
      groups,
      exerciseGroups(data, shown).map(({ exercise, sets }) =>
        el(
          "section",
          { class: "group past-group" },
          el("div", { class: "past-head" }, stillDrawing(exercise, data.exercises[exercise]), el("h2", { class: "exercise-name" }, data.exercises[exercise].name)),
          el("ul", { class: "set-rows" }, sets.map((entry) => setRow(exercise, entry))),
        ),
      ),
    );
  }

  paint();
  return el(
    "main",
    { class: "screen past-workout" },
    topbar(goBack),
    el("h1", { class: "screen-title" }, dayName(data, workout)),
    el("p", { class: "muted past-detail" }, `${dateText(workout.startedAt)} · ${COPY.pastWorkoutDetail}`),
    groups,
    adjust.element,
  );
}
