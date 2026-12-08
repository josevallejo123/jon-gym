// Home, Days and Day: where he sees the week and picks a workout. Each
// returns the element to show.

import { blockPlaces, findDay, kindOf, paperSeconds, plannedSets, showsWeight, slotsOf } from "../../logic/sequence.js";
import { blockName, COPY, paperText, setsAndRange, weightText } from "../copy.js";
import { backupLine, blockDoneText, levelText, PROGRESS_COPY, streakText, titleText, weekThisText, xpText } from "../copy-progress.js";
import { compareRows, compareTable } from "../compare.js";
import { button, el, fixedLine, rowLink, topbar } from "../dom.js";
import { stillDrawing } from "../drawing.js";
import { DAYS, dayAddress, historyAddress, PAST, PROGRESS, SETTINGS } from "../routes.js";
import { upMark } from "../target.js";

function weekMarks(week) {
  return el(
    "div",
    { class: "week-marks", role: "img", "aria-label": weekThisText(week) },
    Array.from({ length: week.goal }, (_, index) => el("span", { class: "week-mark", "data-done": index < week.done })),
  );
}

// This week's workouts against the goal, the streak, and a mark a workout,
// as Home, Progress and Finish show them.
export const weekLines = (week, streakWeeks) => [
  el("div", { class: "home-week-line" }, el("p", {}, weekThisText(week)), el("p", { class: "reward" }, `${PROGRESS_COPY.streak} ${streakText(streakWeeks)}`)),
  weekMarks(week),
];

// The level, large and gold, with its title and the bar to the next level.
export function levelBlock(progress) {
  return el(
    "section",
    { class: "level-block" },
    el(
      "div",
      { class: "level-line" },
      el("p", { class: "level-number numbers reward", "aria-label": levelText(progress.level) }, String(progress.level)),
      el("div", { class: "level-words" }, el("p", { class: "level-title reward" }, titleText(progress.title)), el("p", { class: "muted" }, xpText(progress.xp.into, progress.xp.needed))),
    ),
    fixedLine("xp-bar", progress.xp.into / progress.xp.needed),
  );
}

// Home. The backup line follows the backup as it saves, so it is returned
// with what to do on leaving.
export function homeScreen({ data, progress, nextDayId, backup, now, onStart, onWeighIn }) {
  const nextDay = findDay(data, nextDayId);
  const backupNote = el("p", { class: "backup-line" });
  const paintBackup = (status) => {
    backupNote.textContent = backupLine(status, now());
  };
  paintBackup(backup.status());
  const element = el(
    "main",
    { class: "screen home" },
    el("h1", { class: "home-name" }, COPY.appName),
    el("p", { class: "home-next" }, el("span", { class: "muted" }, `${PROGRESS_COPY.next} · `), nextDay.name),
    levelBlock(progress),
    el("section", { class: "home-week" }, weekLines(progress.week, progress.streak.weeks)),
    progress.block.done && el("p", { class: "block-done" }, blockDoneText(progress.block)),
    el(
      "nav",
      { class: "home-links" },
      el(
        "div",
        { class: "day-links" },
        data.days.map((day) => el("a", { class: "day-link", href: dayAddress(day.id) }, day.name)),
      ),
      el(
        "div",
        { class: "more-links" },
        // With the other quiet links, so it reads as a link and not as a label for the days.
        el("a", { class: "quiet-link", href: DAYS }, COPY.days),
        el("a", { class: "quiet-link", href: PROGRESS }, COPY.progress),
        el("a", { class: "quiet-link", href: PAST }, COPY.pastWorkouts),
        el("button", { class: "quiet-link", type: "button", onclick: onWeighIn }, COPY.weighIn),
        el("a", { class: "quiet-link", href: SETTINGS }, COPY.settings),
      ),
    ),
    backupNote,
    el("footer", { class: "footer-actions" }, button(COPY.start, () => onStart(nextDayId), "button-main")),
  );
  return { element, leave: backup.subscribe(paintBackup) };
}

export function daysScreen({ data, nextDayId, goBack }) {
  return el(
    "main",
    { class: "screen days" },
    topbar(goBack),
    el("h1", { class: "screen-title" }, COPY.days),
    el(
      "nav",
      { class: "rows" },
      data.days.map((day) =>
        rowLink(dayAddress(day.id), el("span", { class: "row-name" }, day.name), day.id === nextDayId && el("span", { class: "row-note muted" }, PROGRESS_COPY.next)),
      ),
    ),
  );
}

// What the Day screen says about an exercise's weight today: the target, a
// gold mark where it went up, or that it is picked on the day.
function todaysWeight(data, exerciseId, target) {
  const kind = kindOf(data, exerciseId);
  if (kind === "reps") return el("span", { class: "weight-words" }, COPY.repsOnly);
  if (!target) return null;
  if (target.weight === null) return el("span", { class: "weight-words muted" }, COPY.calibrating);
  if (!showsWeight(kind)) return target.weight > 0 ? `+${weightText(target.weight)}` : el("span", { class: "weight-words" }, COPY.bodyweightOnly);
  return [weightText(target.weight), upMark(target, target.weight)];
}

// Each planned set's target beside what he did on that set last time; none
// until the exercise has a last time.
function todayAndLast(data, block, slot, target) {
  if (!target?.last) return null;
  const kind = kindOf(data, slot.exercise);
  const withWeight = showsWeight(kind) && target.weight !== null;
  const today = Array.from({ length: plannedSets(block) }, (_, index) => ({
    set: index + 1,
    lines: [{ weight: target.weight ?? 0, reps: target.reps[index] ?? target.reps.at(-1) }],
  }));
  return compareTable({ exerciseName: data.exercises[slot.exercise].name, rows: compareRows(today, target.last), withWeight });
}

export function dayScreen({ data, day, plan, goBack, onStart }) {
  const places = blockPlaces(day);
  const groups = day.blocks.map((block, index) => {
    const name = blockName({ blockKind: block.kind, place: places[index] });
    return el(
      "section",
      { class: "group" },
      el("h2", { class: "group-name" }, name),
      el(
        "ul",
        {},
        slotsOf(block).map((slot) =>
          el(
            "li",
            { class: "exercise-row" },
            stillDrawing(slot.exercise, data.exercises[slot.exercise]),
            el(
              "div",
              { class: "exercise-words" },
              el("p", { class: "exercise-name" }, data.exercises[slot.exercise].name),
              el("p", { class: "exercise-sets muted" }, setsAndRange(plannedSets(block), slot.reps, slot.each)),
            ),
            el("p", { class: "exercise-weight numbers" }, todaysWeight(data, slot.exercise, plan[slot.exercise])),
            todayAndLast(data, block, slot, plan[slot.exercise]),
          ),
        ),
      ),
    );
  });
  return el(
    "main",
    { class: "screen day" },
    topbar(goBack),
    el("h1", { class: "screen-title" }, day.name),
    el(
      "div",
      { class: "day-line" },
      el("p", { class: "day-length muted" }, paperText(paperSeconds(data, day.id))),
      el("a", { class: "quiet-link", href: historyAddress(day.id) }, COPY.history),
    ),
    groups,
    el("footer", { class: "footer-actions" }, button(COPY.start, () => onStart(day.id), "button-main")),
  );
}

