// Badges: the ones earned, newest first, with their dates; then the next
// milestone of each kind, with how far along it is.

import { exerciseName } from "../../logic/sequence.js";
import { badgeProgressText, badgeText, earnedText, PROGRESS_COPY } from "../copy-progress.js";
import { el, fixedLine, section, topbar } from "../dom.js";

// Badges of one kind share a group and, for plate badges, an exercise.
const kindKey = (badge) => `${badge.group}:${badge.exerciseId ?? ""}`;
const order = (badge) => (typeof badge.value === "number" ? badge.value : 0);

// The lowest milestone not yet earned, for each kind, in the order the
// engine lists the kinds.
function nextToEarn(badges) {
  const next = new Map();
  for (const badge of badges) {
    if (badge.earnedAt !== null) continue;
    const key = kindKey(badge);
    if (!next.has(key) || order(badge) < order(next.get(key))) next.set(key, badge);
  }
  return [...next.values()];
}

const progressBar = ({ value, target }) => fixedLine("badge-progress", target > 0 ? value / target : 0);

export function badgesScreen({ data, progress, goBack }) {
  const name = (id) => exerciseName(data, id);
  const earned = progress.badges.filter((badge) => badge.earnedAt !== null).sort((a, b) => b.earnedAt - a.earnedAt);
  return el(
    "main",
    { class: "screen badges-screen" },
    topbar(goBack),
    el("h1", { class: "screen-title" }, PROGRESS_COPY.badges),
    section(
      PROGRESS_COPY.earned,
      earned.length === 0
        ? el("p", { class: "muted" }, PROGRESS_COPY.noBadges)
        : el("ul", { class: "badge-list" }, earned.map((badge) => el("li", { class: "badge" }, el("p", { class: "badge-name reward" }, badgeText(badge, name)), el("p", { class: "muted" }, earnedText(badge.earnedAt))))),
    ),
    section(
      PROGRESS_COPY.toCome,
      el(
        "ul",
        { class: "badge-list" },
        // The name and how far along stay together, above the bar.
        nextToEarn(progress.badges).map((badge) =>
          el("li", { class: "badge badge-next" }, el("div", {}, el("p", { class: "badge-name" }, badgeText(badge, name)), el("p", { class: "muted numbers-text" }, badgeProgressText(badge))), progressBar(badge.progress)),
        ),
      ),
    ),
  );
}
