// Takes a screenshot of every screen and every state, for the review against
// docs/quality-bar.md. Not part of npm test: run it with npm run screens.
// A screen taller than the phone is shot twice: as the phone shows it, and
// whole ("-whole"), so what is below the fold is reviewed too.

import path from "node:path";

import { STORAGE_KEYS } from "../../app/js/config.js";
import { addRestName } from "../../app/js/ui/copy.js";
import {
  COPY,
  PROGRESS_COPY,
  START_TIME,
  bodyweightAsked,
  button,
  data,
  dialog,
  doneAndSkip,
  forward,
  forwardUntil,
  openApp,
  seconds,
  setName,
  startDay,
  test,
  walkDay,
  weightsOffered,
  withBackupState,
  withHistory,
} from "../browser/app.mjs";

const OUT_DIR = path.resolve(process.env.SCREENS_DIR ?? "test-results/screens");

// Long enough for a screen's entrance to finish, and on Finish for the bar
// to have filled, so the shot is the settled screen.
const SETTLE_MS = 450;
const FINISH_SETTLE_MS = 1500;

// The service worker would answer before the routes below could.
test.use({ serviceWorkers: "block" });

async function shoot(page, name, settleMs = SETTLE_MS) {
  const size = page.viewportSize();
  const file = (suffix = "") => path.join(OUT_DIR, `${size.width}x${size.height}-${name}${suffix}.png`);
  await page.waitForTimeout(settleMs);
  await page.screenshot({ path: file() });
  const tall = await page.evaluate(() => Math.max(...[...document.querySelectorAll(".screen")].map((node) => node.scrollHeight)));
  if (tall > size.height + 1 && !(await dialog(page).count())) {
    await page.setViewportSize({ width: size.width, height: tall });
    await page.waitForTimeout(100);
    await page.screenshot({ path: file("-whole") });
    await page.setViewportSize(size);
  }
}

// Every state of the backup, held by withBackupState (tests/browser/app.mjs).
const BACKUP_STATES = [
  { state: "no-key" },
  { state: "saved", savedAt: START_TIME.getTime() - 3 * 60_000 },
  { state: "unsaved" },
  { state: "saving" },
  { state: "offline" },
  { state: "refused", detail: "bad-key" },
  { state: "failed", detail: "conflict" },
];

test("with no history: Home, Progress, Badges, an exercise, Settings, the asks", async ({ page }) => {
  test.setTimeout(120_000);
  await openApp(page);
  await shoot(page, "01-home-new");
  await openApp(page, "progress");
  await shoot(page, "02-progress-new");
  await openApp(page, "badges");
  await shoot(page, "03-badges-new");
  await openApp(page, `exercise/${data.days[0].blocks[0].exercise}`);
  await shoot(page, "04-exercise-new");
  await openApp(page, "settings");
  await shoot(page, "05-settings-unavailable");

  // The day with pull-ups: the bodyweight ask before them, then a weight to
  // pick for the next exercise, still calibrating.
  await startDay(page, data.days.find((day) => JSON.stringify(day).includes('"pull-up"')).id);
  await shoot(page, "06-set-warm-up");
  await forwardUntil(page, bodyweightAsked);
  await shoot(page, "07-ask-bodyweight");
  await forward(page);
  await forwardUntil(page, weightsOffered);
  await shoot(page, "08-pick-weight-calibrating");
  await page.keyboard.press("Escape");
  await shoot(page, "09-set-calibrating");
});

test("with a history: every screen", async ({ page }) => {
  test.setTimeout(120_000);
  await withHistory(page);
  await openApp(page);
  await shoot(page, "10-home");
  await button(page.locator(".screen"), COPY.weighIn).click();
  await shoot(page, "11-weigh-in");
  await page.keyboard.press("Escape");

  await openApp(page, "days");
  await shoot(page, "12-days");
  for (const day of data.days) {
    await openApp(page, `day/${day.id}`);
    await shoot(page, `13-day-${day.id}`);
    await openApp(page, `history/${day.id}`);
    await shoot(page, `13-history-${day.id}`);
    await page.locator(".history-item summary").first().click();
    await shoot(page, `13-history-${day.id}-open`);
  }
  await openApp(page, "progress");
  await shoot(page, "14-progress");
  // A point picked on the bodyweight chart, and a day on the calendar.
  await page.locator(".progress-screen .chart-plot").focus();
  await page.keyboard.press("ArrowLeft");
  await page.locator(".calendar-day[data-done]").last().click();
  await shoot(page, "15-progress-picked");

  for (const [id, exercise] of Object.entries(data.exercises)) {
    const kind = data.equipment[exercise.equipment].kind;
    if (id !== data.days[0].blocks[0].exercise && !["reps", "bodyweight"].includes(kind)) continue;
    await openApp(page, `exercise/${id}`);
    await shoot(page, `16-exercise-${id}`);
  }
  await openApp(page, "badges");
  await shoot(page, "17-badges");
  // Past workouts, the newest of them, and one of its sets open to change.
  await openApp(page, "past");
  await shoot(page, "19-past");
  await page.locator(".screen .row-link").first().click();
  await page.locator(".set-row").first().waitFor();
  await shoot(page, "19-past-workout");
  await page.locator(".set-row").first().click();
  await shoot(page, "19-past-set");
  await page.keyboard.press("Escape");
  await openApp(page, "settings");
  await shoot(page, "18-settings");
});

test("the player: sets, rests, the sheets, pause, a rest ended while away", async ({ page }) => {
  test.setTimeout(120_000);
  await withHistory(page);
  await startDay(page, data.days[0].id);
  await shoot(page, "20-set-warm-up");
  await button(page, COPY.showPlan).click();
  await shoot(page, "21-plan");
  await button(dialog(page), COPY.history).click();
  await page.locator("dialog[open] .history-item summary").first().click();
  await shoot(page, "21-history-sheet");
  await page.keyboard.press("Escape");

  await button(page, COPY.done).click();
  await page.clock.runFor(13_000);
  await shoot(page, "22-rest");
  await button(page, addRestName(data.rests.addRestSeconds)).click();
  await shoot(page, "23-rest-more");
  await button(page, COPY.skipRest).click();
  await doneAndSkip(page, 2);
  await shoot(page, "24-set-work");
  await button(page, COPY.showPlan).click();
  await shoot(page, "24-plan-mid-workout");
  await page.keyboard.press("Escape");

  await button(page, COPY.adjust).click();
  await shoot(page, "25-adjust");
  // A weight typed in: the field with the keypad's number in it.
  await dialog(page).getByRole("textbox", { name: COPY.weightField }).fill("32.5");
  await shoot(page, "25-adjust-typed");
  await button(dialog(page), COPY.anyWeight).click();
  await shoot(page, "26-adjust-any-weight");
  await dialog(page).locator(".chip").first().click();
  await button(dialog(page), COPY.addDrop).click();
  await shoot(page, "27-adjust-drop");
  await button(dialog(page), COPY.skipSet).click();
  await shoot(page, "28-adjust-skip");
  await button(dialog(page), COPY.skipSet).click();
  await button(dialog(page), COPY.moreReps).first().click();
  await button(dialog(page), COPY.save).click();
  await shoot(page, "29-rest-after-adjust");

  await button(page, COPY.pause).click();
  await shoot(page, "30-paused");
  await button(page, COPY.resume).click();

  const length = seconds(await page.locator(".countdown").textContent());
  await page.clock.fastForward((length + 4 * 60) * 1000);
  await shoot(page, "31-rest-ended-away");

  // A superset: the switch between its two exercises.
  for (let turn = 0; turn < 20 && !(await page.locator(".rest-kind").filter({ hasText: "Switch" }).count()); turn += 1) {
    await button(page, COPY.done).click();
    if (!(await page.locator(".rest-kind").filter({ hasText: "Switch" }).count())) await button(page, COPY.skipRest).click();
  }
  await shoot(page, "32-rest-switch");
  await button(page, COPY.skipRest).click();
  await shoot(page, `33-set-${await setName(page).textContent().then((name) => name.toLowerCase().replaceAll(" ", "-"))}`);

  await button(page, COPY.endWorkout).click();
  await shoot(page, "34-end-question");
});

test("the Finish screen, after a day", async ({ page }) => {
  test.setTimeout(120_000);
  await withHistory(page);
  await walkDay(page, data.days.at(-1).id);
  await shoot(page, "40-finish", FINISH_SETTLE_MS);
});

test("the Finish screen, after the first workout ever", async ({ page }) => {
  test.setTimeout(120_000);
  await walkDay(page, data.days.at(-1).id);
  await shoot(page, "41-finish-first", FINISH_SETTLE_MS);
});

test("the workouts failing to load", async ({ page }) => {
  await page.route("**/data/workouts.json", (route) => route.abort());
  page.removeAllListeners("console");
  await page.goto("./");
  await shoot(page, "50-load-failed");
});

for (const status of BACKUP_STATES) {
  test(`the backup ${status.state}: Home and Settings`, async ({ page }) => {
    await withHistory(page);
    await withBackupState(page, status);
    await page.addInitScript((key) => localStorage.setItem(key, "test-key-value"), STORAGE_KEYS.key);
    await openApp(page);
    await shoot(page, `60-home-backup-${status.state}`);
    await openApp(page, "settings");
    await shoot(page, `61-settings-backup-${status.state}`);
  });
}

test("Settings: the key form and the remove question", async ({ page }) => {
  await withHistory(page);
  await withBackupState(page, { state: "saved", savedAt: START_TIME.getTime() - 3 * 60_000 });
  await openApp(page, "settings");
  await button(page, PROGRESS_COPY.removeKey).click();
  await shoot(page, "62-settings-remove-key");
});
