// Finish, the payoff: the time, the volume, the working sets, the records
// set, the XP gained and the level bar, the week and the streak, any badge
// earned, and one celebration line for something real. Continue goes Home.

import { formatElapsed } from "../../logic/format.js";
import { exerciseName, kindOf, showsWeight } from "../../logic/sequence.js";
import { COPY, liftText } from "../copy.js";
import {
  badgeText,
  celebration,
  levelText,
  PROGRESS_COPY,
  recordKindsText,
  recordRows,
  streakChangeText,
  titleText,
  volumeText,
  xpGainedText,
  xpText,
  nextLevelText,
} from "../copy-progress.js";
import { button, el, stat } from "../dom.js";
import { weekLines } from "./lists.js";

// The bar fills, in gold, from where it stood before this workout to where it
// stands now: from empty when a level was reached.
function levelBar(summary) {
  const { into, needed } = summary.xpBar;
  const leveledUp = summary.level.after > summary.level.before;
  const from = leveledUp ? 0 : Math.max(0, into - summary.xp) / needed;
  const fill = el("div", { class: "progress-fill reward-fill" });
  fill.style.setProperty("--fill-from", String(from));
  fill.style.setProperty("--fill-to", String(Math.min(1, into / needed)));
  return el("div", { class: "progress xp-bar" }, fill);
}

export function finishScreen({ data, summary, elapsedMs, goHome }) {
  const name = (id) => exerciseName(data, id);
  if (summary === null) {
    return el(
      "main",
      { class: "screen finish" },
      el("h1", { class: "screen-title" }, COPY.done),
      el("dl", { class: "stats" }, stat(PROGRESS_COPY.time, formatElapsed(elapsedMs))),
      el("footer", { class: "footer-actions" }, button(PROGRESS_COPY.continue, goHome, "button-main")),
    );
  }

  const line = celebration(summary);
  return el(
    "main",
    { class: "screen finish" },
    el("h1", { class: `screen-title finish-title${line.reward ? " reward" : ""}` }, line.text),
    el(
      "dl",
      { class: "stats" },
      stat(PROGRESS_COPY.time, formatElapsed(elapsedMs)),
      stat(PROGRESS_COPY.volume, volumeText(summary.volume)),
      stat(PROGRESS_COPY.workingSets, String(summary.sets)),
      stat(PROGRESS_COPY.xp, xpGainedText(summary.xp), "reward"),
    ),
    summary.records.length > 0 &&
      el(
        "section",
        { class: "finish-section" },
        el("h2", { class: "group-name" }, PROGRESS_COPY.recordsSet),
        el(
          "ul",
          { class: "finish-list reward" },
          recordRows(summary.records).map((row) =>
            el(
              "li",
              {},
              el("span", { class: "finish-list-name" }, name(row.exerciseId)),
              ` ${recordKindsText(row.kinds)}: `,
              // "60 × 13" stays on one line.
              el("span", { class: "nowrap" }, liftText(row, showsWeight(kindOf(data, row.exerciseId)))),
            ),
          ),
        ),
      ),
    el(
      "section",
      { class: "finish-section" },
      el("div", { class: "level-line-small" }, el("p", { class: "reward" }, `${levelText(summary.level.after)} · ${titleText(summary.level.title)}`), el("p", { class: "muted" }, `${xpText(summary.xpBar.into, summary.xpBar.needed)} ${nextLevelText(summary.level.after)}`)),
      levelBar(summary),
    ),
    el(
      "section",
      { class: "finish-section" },
      weekLines(summary.week, summary.streak.weeks),
      streakChangeText(summary.streak.change) && el("p", { class: "muted finish-note" }, streakChangeText(summary.streak.change)),
    ),
    summary.badges.length > 0 &&
      el(
        "section",
        { class: "finish-section" },
        el("h2", { class: "group-name" }, PROGRESS_COPY.badgesEarned),
        el("ul", { class: "finish-list reward" }, summary.badges.map((badge) => el("li", {}, badgeText(badge, name)))),
      ),
    el("footer", { class: "footer-actions" }, button(PROGRESS_COPY.continue, goHome, "button-main")),
  );
}
