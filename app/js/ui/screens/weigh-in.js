// Weigh in: a sheet with today's bodyweight, − and + in half-pound steps,
// opening on the last weigh-in. The same sheet asks once before pull-ups
// when there has never been one (R1-8), with "Not now" in place of Close.

import { BODYWEIGHT_MAX, BODYWEIGHT_MIN, BODYWEIGHT_START, BODYWEIGHT_STEP } from "../../config.js";
import { COPY, weightText } from "../copy.js";
import { button, closeOnBackdrop, el, stepButton, uniqueId } from "../dom.js";

export function weighInSheet({ onSave, onDismiss = () => {} }) {
  let pounds = BODYWEIGHT_START;
  let answered = false;
  const value = el("p", { class: "step-value numbers", "aria-live": "polite" });
  const less = stepButton("minus", COPY.lighter, () => move(-1));
  const more = stepButton("plus", COPY.heavier, () => move(1));
  // Home and the player each have one, so the title's id is made unique.
  const titleId = uniqueId("weigh-in-title");
  const title = el("h2", { class: "sheet-title", id: titleId, tabindex: "-1", autofocus: true });
  const detail = el("p", { class: "sheet-detail" });
  const dismiss = button("", () => sheet.close());
  const sheet = closeOnBackdrop(
    el(
      "dialog",
      { class: "sheet", "aria-labelledby": titleId },
      title,
      detail,
      el("div", { class: "stepper weigh-in-stepper" }, less, value, more),
      el(
        "div",
        { class: "sheet-actions" },
        dismiss,
        button(COPY.save, () => {
          answered = true;
          sheet.close();
          onSave(pounds);
        }, "button-main"),
      ),
    ),
  );
  // Closing it any other way than Save passes it over.
  sheet.addEventListener("close", () => {
    if (!answered) onDismiss();
  });

  function paint() {
    value.replaceChildren(weightText(pounds), el("span", { class: "step-unit" }, COPY.pounds));
    value.setAttribute("aria-label", `${weightText(pounds)} ${COPY.pounds}`);
    less.disabled = pounds <= BODYWEIGHT_MIN;
    more.disabled = pounds >= BODYWEIGHT_MAX;
  }

  function move(by) {
    pounds = Math.min(BODYWEIGHT_MAX, Math.max(BODYWEIGHT_MIN, pounds + by * BODYWEIGHT_STEP));
    paint();
  }

  return {
    element: sheet,
    // `asking` is the once-only ask before pull-ups.
    show({ from, asking = false }) {
      pounds = from ?? BODYWEIGHT_START;
      answered = false;
      title.textContent = asking ? COPY.bodyweightTitle : COPY.weighIn;
      detail.textContent = asking ? COPY.bodyweightDetail : "";
      detail.hidden = !asking;
      dismiss.textContent = asking ? COPY.notNow : COPY.close;
      paint();
      sheet.showModal();
    },
    get open() {
      return sheet.open;
    },
  };
}
