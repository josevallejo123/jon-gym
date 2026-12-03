// Progress: the level, XP and title, the streak and this week; lifetime
// totals; a calendar of sessions; weekly sets per muscle; the bodyweight
// line; each exercise's best, with a link to its own screen; and Badges.

import { CALENDAR_WEEKS } from "../../config.js";
import { formatNumber, fromIsoDate, isoDate } from "../../logic/format.js";
import { findDay, kindOf, showsWeight } from "../../logic/sequence.js";
import { lineChart, sparkBars } from "../chart.js";
import { COPY, liftText } from "../copy.js";
import {
  calendarText,
  dateText,
  dayMonthText,
  earnedCountText,
  monthText,
  muscleRowText,
  musclesDetailText,
  muscleWeekText,
  nextTitleText,
  noMuscleSetsText,
  PROGRESS_COPY,
  shortDateText,
  volumeText,
  WEEKDAY_LETTERS,
} from "../copy-progress.js";
import { button, el, rowLink, section, stat, topbar } from "../dom.js";
import { BADGES, exerciseAddress } from "../routes.js";
import { levelBlock, weekLines } from "./lists.js";

// Monday of the week that holds `ms`, at local midnight. Days are stepped
// with the calendar, not by adding hours, so a change of clocks never
// skips or repeats a day.
function mondayOf(ms) {
  const date = new Date(ms);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return date;
}
const addDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

// Nine weeks, a row each, Monday to Sunday, this week at the bottom. A day
// with a workout is filled; today wears a ring. Touching a day says what it
// was.
function calendar(data, progress, now) {
  const byDate = new Map(progress.calendar.map(({ date, dayId }) => [date, dayId]));
  const dayName = (dayId) => findDay(data, dayId)?.name ?? dayId;
  const today = isoDate(now);
  const firstMonday = addDays(mondayOf(now), -7 * (CALENDAR_WEEKS - 1));
  const shownSince = isoDate(firstMonday.getTime());
  const count = progress.calendar.filter(({ date }) => date >= shownSince && date <= today).length;
  const readout = el("p", { class: "calendar-readout muted", "aria-live": "polite" }, calendarText(count, CALENDAR_WEEKS));

  const grid = el(
    "div",
    { class: "calendar", role: "img", "aria-label": calendarText(count, CALENDAR_WEEKS) },
    el("span", { class: "calendar-month" }),
    WEEKDAY_LETTERS.map((letter) => el("span", { class: "calendar-weekday muted" }, letter)),
  );
  let shownMonth = null;
  for (let week = 0; week < CALENDAR_WEEKS; week += 1) {
    const monday = addDays(firstMonday, week * 7);
    const month = monday.getMonth();
    grid.append(el("span", { class: "calendar-month muted" }, month !== shownMonth ? monthText(monday.getTime()) : ""));
    shownMonth = month;
    for (let day = 0; day < 7; day += 1) {
      const date = isoDate(addDays(monday, day).getTime());
      grid.append(el("span", { class: "calendar-day", "data-date": date, "data-done": byDate.has(date), "data-today": date === today, "data-future": date > today }));
    }
  }
  grid.addEventListener("pointerdown", (event) => {
    const cell = event.target.closest(".calendar-day");
    if (!cell || cell.hasAttribute("data-future")) return;
    const { date } = cell.dataset;
    grid.querySelector(".is-active")?.classList.remove("is-active");
    cell.classList.add("is-active");
    readout.textContent = `${shortDateText(fromIsoDate(date))} · ${byDate.has(date) ? dayName(byDate.get(date)) : PROGRESS_COPY.noWorkout}`;
  });

  // The workouts as a list, for assistive technology.
  const list = el(
    "ul",
    { class: "visually-hidden" },
    progress.calendar.filter(({ date }) => date >= shownSince).map(({ date, dayId }) => el("li", {}, `${dateText(fromIsoDate(date))}: ${dayName(dayId)}`)),
  );
  return section(PROGRESS_COPY.calendar, grid, readout, list);
}

// Sets per muscle, a row each: this week's count, and small bars for it and
// the eight weeks before, on one scale for every row.
function muscleSets(data, progress) {
  const weeks = [...progress.muscles].reverse();
  const muscles = Object.keys(data.muscles).filter((muscle) => weeks.some((week) => week.sets[muscle]));
  if (muscles.length === 0) return section(PROGRESS_COPY.muscles, el("p", { class: "muted" }, noMuscleSetsText(weeks.length)));

  const max = Math.max(...weeks.flatMap((week) => muscles.map((muscle) => week.sets[muscle] ?? 0)));
  const readout = el("p", { class: "muscle-readout muted", "aria-live": "polite" }, musclesDetailText(weeks.length));
  const rows = muscles.map((muscle) => {
    const name = data.muscles[muscle];
    const counts = weeks.map((week) => week.sets[muscle] ?? 0);
    const bars = sparkBars({ values: counts, max, onPick: (index) => pick(bars, muscleWeekText(name, fromIsoDate(weeks[index].weekStart), counts[index])) });
    return { bars, row: el("li", { class: "muscle-row", "aria-label": muscleRowText(name, counts.at(-1)) }, el("span", { class: "muscle-name" }, name), bars.element, el("span", { class: "muscle-count numbers" }, String(counts.at(-1)))) };
  });
  // One bar is picked at a time, across all the rows.
  function pick(picked, text) {
    rows.forEach(({ bars }) => bars !== picked && bars.clear());
    readout.textContent = text;
  }
  return section(PROGRESS_COPY.muscles, readout, el("ul", { class: "muscle-list" }, rows.map(({ row }) => row)));
}

function bodyweight(progress, onWeighIn) {
  const weighIns = progress.bodyweight;
  return el(
    "section",
    { class: "progress-section" },
    weighIns.length === 0
      ? [el("h2", { class: "group-name" }, PROGRESS_COPY.bodyweight), el("p", { class: "muted" }, PROGRESS_COPY.noWeighIns)]
      : lineChart({
          title: PROGRESS_COPY.bodyweight,
          series: [{ name: PROGRESS_COPY.bodyweight, points: weighIns.map(({ at, pounds }) => ({ at, value: pounds })) }],
          formatValue: formatNumber,
          formatDate: dateText,
          formatShortDate: dayMonthText,
        }),
    el("div", { class: "section-actions" }, button(COPY.weighIn, onWeighIn)),
  );
}

export function progressScreen({ data, progress, now, goBack, onWeighIn }) {
  const earned = progress.badges.filter((badge) => badge.earnedAt !== null).length;
  const exercises = progress.exercises.filter(({ id }) => data.exercises[id]);
  return el(
    "main",
    { class: "screen progress-screen" },
    topbar(goBack),
    el("h1", { class: "screen-title" }, COPY.progress),
    levelBlock(progress),
    // Once the last title is held there is no next one (the engine gives null).
    progress.nextTitle && el("p", { class: "muted next-title" }, nextTitleText(progress.nextTitle)),
    el("section", { class: "home-week" }, weekLines(progress.week, progress.streak.weeks)),
    el("nav", { class: "row-links" }, rowLink(BADGES, el("span", {}, PROGRESS_COPY.badges), el("span", { class: "row-note reward" }, earnedCountText(earned)))),
    section(
      PROGRESS_COPY.lifetime,
      el(
        "dl",
        { class: "stats" },
        stat(PROGRESS_COPY.workouts, formatNumber(progress.totals.workouts)),
        stat(PROGRESS_COPY.sets, formatNumber(progress.totals.sets)),
        stat(PROGRESS_COPY.volume, volumeText(progress.totals.volume)),
        stat(PROGRESS_COPY.records, formatNumber(progress.totals.records)),
      ),
    ),
    calendar(data, progress, now),
    muscleSets(data, progress),
    bodyweight(progress, onWeighIn),
    section(
      PROGRESS_COPY.exercises,
      el(
        "nav",
        { class: "row-links" },
        exercises.map(({ id, best }) =>
          rowLink(exerciseAddress(id), el("span", {}, data.exercises[id].name), el("span", { class: "row-note muted" }, best ? liftText(best, showsWeight(kindOf(data, id))) : PROGRESS_COPY.notYet)),
        ),
      ),
    ),
  );
}
