// The screen shown when the workouts fail to load: what happened, and what
// to do about it.

import { COPY } from "../copy.js";
import { button, el } from "../dom.js";

export function failedScreen({ retry }) {
  return el(
    "main",
    { class: "screen" },
    el("div", { class: "middle" }, el("h1", { class: "sheet-title" }, COPY.loadFailed), el("p", { class: "muted" }, COPY.loadFailedDetail)),
    el("footer", { class: "footer-actions" }, button(COPY.tryAgain, retry, "button-main")),
  );
}
