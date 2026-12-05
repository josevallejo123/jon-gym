// The player: one set at a time, and the rest between sets. The bar at the
// top and the row of buttons at the bottom stay put; the stage in between is
// redrawn when the step changes, and only the clocks are touched in between.

import { PROGRESS_STEP, REPAINT_MS } from "../../config.js";
import { formatCountdown, formatElapsed } from "../../logic/format.js";
import { kindOf, showsWeight } from "../../logic/sequence.js";
import { addRestLabel, addRestName, COPY, recordText, restEndedText, restName, stepLabel, targetText } from "../copy.js";
import { button, confirmSheet, el, fill, iconButton, liveTime, progressLine } from "../dom.js";
import { loopingDrawing, stillDrawing } from "../drawing.js";
import { lastTimeLine, targetLines } from "../target.js";
import { adjustSheet } from "./adjust.js";
import { historySheet } from "./history.js";
import { planSheet } from "./plan.js";
import { weighInSheet } from "./weigh-in.js";

function setStage({ data, engine, view }) {
  const { step } = view;
  const exercise = data.exercises[step.exercise];
  return el(
    "div",
    { class: "stage-content" },
    loopingDrawing(step.exercise, exercise, "set-drawing"),
    el("h1", { class: "set-name" }, exercise.name),
    el("p", { class: "set-label" }, stepLabel(step)),
    view.restEndedAgoMs !== null && el("p", { class: "set-note" }, restEndedText(view.restEndedAgoMs)),
    el("div", { class: "set-target" }, targetLines({ data, engine, step, weight: view.weight })),
    lastTimeLine({ data, step, weight: view.weight, target: view.target }),
  );
}

function restStage({ data, engine, view }) {
  const next = view.nextStep;
  const exercise = data.exercises[next.exercise];
  const countdown = el("p", { class: "countdown numbers", role: "timer" });
  const progress = progressLine("rest-progress", PROGRESS_STEP);
  const record = view.records && recordText(view.records, showsWeight(kindOf(data, view.records.exercise)));
  const content = el(
    "div",
    { class: "stage-content" },
    el("h1", { class: "rest-kind" }, restName(view.rest.kind)),
    countdown,
    progress.line,
    record && el("p", { class: "record-line reward" }, record),
    // What comes next is laid out like the set it is about to become.
    el(
      "div",
      { class: "next" },
      el("p", { class: "next-word muted" }, COPY.next),
      el(
        "div",
        { class: "next-row" },
        stillDrawing(next.exercise, exercise),
        el(
          "div",
          { class: "next-words" },
          el("p", { class: "next-name" }, exercise.name),
          el("p", { class: "next-label muted" }, stepLabel(next)),
        ),
      ),
      el("div", { class: "next-target" }, targetLines({ data, engine, step: next, weight: view.nextWeight, className: "target-small" })),
    ),
  );
  return { content, setCountdown: liveTime(countdown), setProgress: progress.set };
}

export function playerScreen({ data, engine, session, wakeLock, loadLog }) {
  const elapsed = el("span", { class: "elapsed numbers" });
  const setElapsed = liveTime(elapsed);
  const totalProgress = progressLine("total-progress", PROGRESS_STEP);
  // Carrying on is the main action, so a slip onto the close control followed
  // by a habitual tap ends nothing.
  const end = confirmSheet({ question: COPY.endQuestion, detail: COPY.endDetail, action: COPY.endWorkout, onAction: () => session.end(), stay: COPY.continueWorkout });
  const history = historySheet({ data, engine, loadLog });
  const plan = planSheet(data, { onHistory: () => history.show(session.view()?.dayId) });
  const adjust = adjustSheet({ data, engine, onSave: (entry) => session.log(entry) });
  const bodyweight = weighInSheet({
    onSave: (pounds) => session.answerBodyweight(pounds),
    onDismiss: () => session.answerBodyweight(null),
  });
  const stage = el("div", { class: "stage" });
  const actions = el("footer", { class: "player-actions" });

  const root = el(
    "main",
    { class: "screen player" },
    el(
      "header",
      { class: "player-bar" },
      el("p", { class: "total" }, elapsed, " ", el("span", { class: "numbers muted" }, targetText(session.view().targetMs))),
      el(
        "div",
        { class: "player-tools" },
        iconButton("plan", COPY.showPlan, () => plan.show()),
        el("span", { class: "pause-tool" }, iconButton("pause", COPY.pause, () => session.pause())),
        iconButton("close", COPY.endWorkout, () => end.showModal()),
      ),
    ),
    totalProgress.line,
    stage,
    actions,
    end,
    plan.element,
    history.element,
    adjust.element,
    bodyweight.element,
  );

  // What is on screen now, so only what changed is redrawn.
  let shownStep = null;
  let shownPaused = null;
  let askedStep = null;
  let rest = null;

  const needsWeight = (view) => view.step.kind === "work" && view.weight === null && kindOf(data, view.step.exercise) !== "reps";
  const openAdjust = () => {
    const view = session.view();
    adjust.show({ step: view.step, weight: view.weight, canAddSet: view.canAddSet });
  };

  function actionButtons(view) {
    if (view.paused) {
      return [el("p", { class: "paused-word" }, COPY.paused), button(COPY.resume, () => session.resume(), "button-main")];
    }
    const back = iconButton("undo", COPY.stepBack, () => session.stepBack());
    back.disabled = !view.canStepBack;
    if (view.phase === "rest") {
      const more = button(addRestLabel(view.addRestSeconds), () => session.addRest());
      more.setAttribute("aria-label", addRestName(view.addRestSeconds));
      return [back, more, button(COPY.skipRest, () => session.skipRest())];
    }
    if (needsWeight(view)) return [back, button(COPY.pickWeight, openAdjust, "button-main")];
    const adjustButton = view.step.kind === "work" && button(COPY.adjust, openAdjust, "button-adjust");
    return [back, adjustButton, button(COPY.done, () => session.done(), "button-main")];
  }

  // Arriving on a set that needs something first: the bodyweight ask before
  // pull-ups, or the weight picker for an exercise calibrating. Asked once a
  // step, and not until the app is in front: a step reached while it was in
  // the background asks when he comes back. False when it cannot ask yet.
  function askWhatIsNeeded(view) {
    // A sheet can only open once the player is on the page.
    if (!root.isConnected) return false;
    if (view.phase !== "set" || view.paused || document.visibilityState !== "visible") return false;
    if (view.askBodyweight && !bodyweight.open) bodyweight.show({ from: view.bodyweight, asking: true });
    else if (!view.askBodyweight && needsWeight(view) && !adjust.open) openAdjust();
    return true;
  }

  function paint() {
    const view = session.view();
    if (view === null) return;

    const step = `${view.stepIndex} ${view.phase} ${view.askBodyweight}`;
    if (step !== shownStep) {
      rest = view.phase === "rest" ? restStage({ data, engine, view }) : null;
      stage.replaceChildren(rest ? rest.content : setStage({ data, engine, view }));
      plan.update(view);
      if (adjust.open) adjust.close();
    }
    if (step !== shownStep || view.paused !== shownPaused) {
      fill(actions, actionButtons(view));
      root.toggleAttribute("data-paused", view.paused);
    }
    if (step !== askedStep && askWhatIsNeeded(view)) askedStep = step;
    shownStep = step;
    shownPaused = view.paused;

    setElapsed(formatElapsed(view.elapsedMs));
    totalProgress.set(view.elapsedMs / view.targetMs);
    if (rest) {
      rest.setCountdown(formatCountdown(view.rest.remainingMs));
      rest.setProgress(1 - view.rest.remainingMs / view.rest.lengthMs);
    }
  }

  // The interval decides only when to look at the clock. Every time shown is
  // worked out from timestamps, so a late or skipped repaint loses nothing.
  function look() {
    session.sync();
    paint();
  }

  // The screen stays awake while the app is in front during a workout, and
  // lets go the moment it is not.
  function followVisibility() {
    if (document.visibilityState === "visible") wakeLock.hold();
    else wakeLock.release();
    look();
  }

  paint();
  wakeLock.hold();

  const repaint = setInterval(look, REPAINT_MS);
  const unsubscribe = session.subscribe(paint);
  document.addEventListener("visibilitychange", followVisibility);
  window.addEventListener("pageshow", look);

  return {
    element: root,
    // Once the player is on the page: a workout that opens on a question
    // (pull-ups first with no weigh-in yet, or a reload on a set still
    // calibrating) asks it then, because a sheet cannot open before.
    enter: paint,
    leave() {
      clearInterval(repaint);
      unsubscribe();
      document.removeEventListener("visibilitychange", followVisibility);
      window.removeEventListener("pageshow", look);
      wakeLock.release();
    },
  };
}
