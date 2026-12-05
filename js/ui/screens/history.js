// History: every exercise of a day over time, so he can see his weight and
// reps grow. Each exercise shows its last session in one line; opened, it
// shows a chart of the heaviest weight each session, a chart of the reps
// each session (every set's first line added up, so it stays defined when
// the weight changes from set to set), and every session set by set, newest
// first. A screen from the Day screen (#/history/<day>), and a sheet over the
// player mid-workout, where the player keeps the screen. Both are built when
// they open, never as the player repaints.

import { formatNumber } from "../../logic/format.js";
import { dayExerciseIds, findDay, kindOf, showsWeight } from "../../logic/sequence.js";
import { lineChart } from "../chart.js";
import { COPY, historyTitle, setsInLine } from "../copy.js";
import { dateText, dayMonthText, PROGRESS_COPY, shortDateText } from "../copy-progress.js";
import { button, closeOnBackdrop, el, fill, icon, topbar } from "../dom.js";
import { stillDrawing } from "../drawing.js";
import { recentSession } from "./exercise.js";

// Each exercise of the day with its history from the engine.
export const historiesOf = (engine, data, log, day) => dayExerciseIds(day).map((id) => ({ id, history: engine.exercise(data, log, id) }));

const firstLines = (session) => session.sets.map((set) => set.lines[0]).filter(Boolean);

function charts(sessions, withWeight) {
  const oldestFirst = [...sessions].reverse();
  const chart = (title, name, value, whole) =>
    lineChart({
      title,
      series: [{ name, points: oldestFirst.map((session) => ({ at: session.at, value: value(firstLines(session)) })) }],
      formatValue: formatNumber,
      formatDate: dateText,
      formatShortDate: dayMonthText,
      whole,
    });
  return [
    withWeight && chart(COPY.weightChart, COPY.weightName, (lines) => Math.max(...lines.map((line) => line.weight)), false),
    chart(COPY.repsTotalChart, COPY.repsTotalName, (lines) => lines.reduce((sum, line) => sum + line.reps, 0), true),
  ];
}

function exerciseHistory(data, { id, history }) {
  const exercise = data.exercises[id];
  const withWeight = showsWeight(kindOf(data, id));
  const [latest] = history.sessions;
  const head = [
    stillDrawing(id, exercise),
    el(
      "span",
      { class: "history-words" },
      el("span", { class: "history-name" }, exercise.name),
      el("span", { class: "history-latest muted" }, latest ? `${shortDateText(latest.at)} · ${setsInLine(firstLines(latest), withWeight)}` : PROGRESS_COPY.noSessions),
    ),
  ];
  if (!latest) return el("li", { class: "history-item" }, el("div", { class: "history-head" }, head));
  return el(
    "li",
    { class: "history-item" },
    el(
      "details",
      {},
      el("summary", { class: "history-head" }, head, icon("forward")),
      el(
        "div",
        { class: "history-body" },
        charts(history.sessions, withWeight),
        el("h3", { class: "group-name" }, COPY.everySession),
        el("ul", { class: "recent-sessions" }, history.sessions.map((session) => recentSession(session, withWeight))),
      ),
    ),
  );
}

const historyList = (data, histories) => el("ul", { class: "history-list" }, histories.map((entry) => exerciseHistory(data, entry)));

export function historyScreen({ data, day, histories, goBack }) {
  return el("main", { class: "screen history" }, topbar(goBack), el("h1", { class: "screen-title" }, historyTitle(day.name)), historyList(data, histories));
}

// The same over the player. `loadLog` reads the log as it stands when the
// sheet opens: the sessions before this one.
export function historySheet({ data, engine, loadLog }) {
  const list = el("div", { class: "sheet-list", tabindex: "-1", autofocus: true });
  const sheet = closeOnBackdrop(
    el(
      "dialog",
      { class: "sheet history-sheet", "aria-labelledby": "history-title" },
      list,
      el("footer", { class: "sheet-actions" }, button(COPY.close, () => sheet.close(), "button-main")),
    ),
  );
  return {
    element: sheet,
    show(dayId) {
      const day = findDay(data, dayId);
      if (!day) return;
      fill(list, el("h2", { class: "sheet-title", id: "history-title" }, historyTitle(day.name)), historyList(data, historiesOf(engine, data, loadLog(), day)));
      sheet.showModal();
    },
  };
}
