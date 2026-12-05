// Exercise: a chart of each session's best estimated 1-rep max with the
// heaviest weight beside it (or, with no weight to speak of, the most reps),
// then its records and the recent sessions with every set as logged.

import { RECENT_SESSIONS } from "../../config.js";
import { formatNumber } from "../../logic/format.js";
import { kindOf, showsWeight } from "../../logic/sequence.js";
import { lineChart } from "../chart.js";
import { liftText, linesText, poundsText } from "../copy.js";
import { dateText, dayMonthText, PROGRESS_COPY, setLineText, shortDateText } from "../copy-progress.js";
import { el, section, stat, topbar } from "../dom.js";
import { stillDrawing } from "../drawing.js";

// The first line of each set, the one records and charts are made from.
const firstLines = (session) => session.sets.map((set) => set.lines[0]).filter(Boolean);

// Each session's chart values. The engine gives one point per session, its
// best first line by estimated 1-rep max; the heaviest weight and the most
// reps that day are read from the same session's sets, matched by its start.
function chartSeries(history, withWeight) {
  const byStart = new Map(history.sessions.map((session) => [session.at, firstLines(session)]));
  const most = (point, field) => Math.max(point[field], ...(byStart.get(point.at) ?? []).map((line) => line[field]));
  if (!withWeight) return [{ name: PROGRESS_COPY.mostReps, points: history.points.map((point) => ({ at: point.at, value: most(point, "reps") })) }];
  return [
    { name: PROGRESS_COPY.e1rmName, points: history.points.map((point) => ({ at: point.at, value: Math.round(point.e1rm) })) },
    { name: PROGRESS_COPY.heaviestName, points: history.points.map((point) => ({ at: point.at, value: most(point, "weight") })) },
  ];
}

const record = (label, value) => stat(label, value, "reward");

function records(history, withWeight) {
  const { weight, e1rm, reps } = history.records;
  if (!withWeight) {
    const most = Math.max(0, ...reps.map((entry) => entry.reps));
    return el("dl", { class: "stats" }, record(PROGRESS_COPY.mostReps, String(most)));
  }
  return [
    el("dl", { class: "stats" }, weight !== null && record(PROGRESS_COPY.heaviest, poundsText(weight)), e1rm !== null && record(PROGRESS_COPY.bestE1rm, poundsText(Math.round(e1rm)))),
    reps.length > 0 && [el("h3", { class: "sub-heading" }, PROGRESS_COPY.repsAtWeight), el("ul", { class: "rep-records" }, reps.map((entry) => el("li", { class: "numbers reward" }, liftText(entry))))],
  ];
}

// One session as logged, set by set, by each set's own number.
export function recentSession(session, withWeight) {
  return el(
    "li",
    { class: "recent-session" },
    el("h3", { class: "sub-heading" }, shortDateText(session.at)),
    el(
      "ol",
      { class: "recent-sets" },
      session.sets.filter((set) => !set.skipped && set.lines.length > 0).map((set, index) => el("li", {}, setLineText(set.set ?? index + 1, linesText(set.lines, withWeight)))),
    ),
  );
}

export function exerciseScreen({ data, exerciseId, history, goBack }) {
  const exercise = data.exercises[exerciseId];
  const withWeight = showsWeight(kindOf(data, exerciseId));
  const logged = history.points.length > 0;
  return el(
    "main",
    { class: "screen exercise-screen" },
    topbar(goBack),
    el("div", { class: "exercise-head" }, stillDrawing(exerciseId, exercise), el("h1", { class: "screen-title" }, exercise.name)),
    logged
      ? [
          el(
            "section",
            { class: "progress-section" },
            lineChart({
              title: withWeight ? PROGRESS_COPY.sessionChart : PROGRESS_COPY.repsChart,
              series: chartSeries(history, withWeight),
              formatValue: formatNumber,
              formatDate: dateText,
              formatShortDate: dayMonthText,
              whole: !withWeight,
            }),
          ),
          section(PROGRESS_COPY.records, records(history, withWeight)),
          section(
            PROGRESS_COPY.recentSessions,
            el("ul", { class: "recent-sessions" }, history.sessions.slice(0, RECENT_SESSIONS).map((session) => recentSession(session, withWeight))),
          ),
        ]
      : el("p", { class: "muted" }, PROGRESS_COPY.noSessions),
  );
}
