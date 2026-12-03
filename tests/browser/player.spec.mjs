// How the player behaves around the things that interrupt a workout:
// reloading mid-set and mid-rest, a rest that ended while away, pausing,
// stepping back, more rest, and ending early. Each starts with a history,
// so the sets open on a weight and nothing asks first.

import { DROP_AFTER_MS, STORAGE_KEYS } from "../../app/js/config.js";
import { addRestName } from "../../app/js/ui/copy.js";
import {
  COPY,
  PROGRESS_COPY,
  button,
  data,
  dialog,
  doneAndSkip,
  endWorkout,
  expect,
  heading,
  openApp,
  player,
  seconds,
  setLabel,
  setName,
  startDay,
  test,
  withHistory,
} from "./app.mjs";

const elapsed = (page) => page.locator(".elapsed");
const countdown = (page) => page.locator(".countdown");
const where = async (page) => [await setName(page).textContent(), await setLabel(page).textContent()];

test.beforeEach(async ({ page }) => {
  await withHistory(page);
});

test("reloaded mid-set: the same set, with the time that has really passed", async ({ page }) => {
  await startDay(page, "upper");
  await doneAndSkip(page, 4);
  const before = await where(page);

  await page.clock.fastForward("07:00");
  await page.reload();

  await expect(setName(page)).toHaveText(before[0]);
  await expect(setLabel(page)).toHaveText(before[1]);
  await expect(elapsed(page)).toHaveText(/^7:0\d$/);
});

test("reloaded mid-rest: the same rest, still counting down", async ({ page }) => {
  await startDay(page, "upper");
  await doneAndSkip(page, 3);
  await button(page, COPY.done).click();
  const length = seconds(await countdown(page).textContent());
  const next = await page.locator(".next-name").textContent();

  await page.clock.runFor(20_000);
  await page.reload();

  await expect(page.locator(".rest-kind")).toBeVisible();
  await expect(page.locator(".next-name")).toHaveText(next);
  const left = seconds(await countdown(page).textContent());
  expect(left).toBeLessThanOrEqual(length - 20);
  expect(left).toBeGreaterThan(length - 30);
});

test("a rest that ended while he was away: the next set, with a note of how long ago", async ({ page }) => {
  await startDay(page, "upper");
  await button(page, COPY.done).click();
  const length = seconds(await countdown(page).textContent());
  await page.clock.fastForward((length + 4 * 60) * 1000);

  await expect(page.locator(".set-note")).toHaveText("Rest ended 4 minutes ago");
  await page.reload();
  await expect(page.locator(".set-note")).toHaveText(/^Rest ended \d minutes ago$/);

  await doneAndSkip(page);
  await expect(page.locator(".set-note")).toHaveCount(0);
});

test("pause freezes the total time and the rest, survives a reload, and resume carries on", async ({ page }) => {
  await startDay(page, "upper");
  await button(page, COPY.done).click();
  await page.clock.runFor(5_000);
  await button(page, COPY.pause).click();
  await expect(page.getByText(COPY.paused, { exact: true })).toBeVisible();

  const frozen = [await elapsed(page).textContent(), await countdown(page).textContent()];
  await page.clock.runFor(30_000);
  await expect(elapsed(page)).toHaveText(frozen[0]);
  await expect(countdown(page)).toHaveText(frozen[1]);

  await page.reload();
  await expect(page.getByText(COPY.paused, { exact: true })).toBeVisible();
  await expect(countdown(page)).toHaveText(frozen[1]);

  await button(page, COPY.resume).click();
  await page.clock.runFor(3_000);
  await expect(countdown(page)).not.toHaveText(frozen[1]);
});

test("Back one set cancels a rest, then returns to the set before", async ({ page }) => {
  await startDay(page, "upper");
  // At the first set there is nothing to go back to, so it is not shown.
  await expect(button(page, COPY.stepBack)).toBeHidden();
  const first = await where(page);

  await button(page, COPY.done).click();
  await button(page, COPY.stepBack).click();
  expect(await where(page)).toEqual(first);

  await doneAndSkip(page);
  expect(await where(page)).not.toEqual(first);
  await button(page, COPY.stepBack).click();
  expect(await where(page)).toEqual(first);
});

test("+15 s adds fifteen seconds to the rest", async ({ page }) => {
  await page.clock.pauseAt(new Date("2026-12-03T18:00:05"));
  await startDay(page, "upper");
  await button(page, COPY.done).click();
  const before = seconds(await countdown(page).textContent());
  await button(page, addRestName(data.rests.addRestSeconds)).click();
  await expect.poll(async () => seconds(await countdown(page).textContent())).toBe(before + 15);
});

test("End workout asks first; ending keeps what was logged and goes Home", async ({ page }) => {
  await startDay(page, "upper");
  await doneAndSkip(page, 4);
  await button(page, COPY.endWorkout).click();
  await expect(dialog(page).getByText(COPY.endQuestion)).toBeVisible();

  await button(dialog(page), COPY.continueWorkout).click();
  await expect(player(page)).toBeVisible();

  await endWorkout(page);
  await expect(heading(page)).toHaveText(COPY.appName);
  expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEYS.workout)).toBeNull();

  await openApp(page, "progress");
  const workouts = page.locator(".stat").filter({ hasText: PROGRESS_COPY.workouts });
  await expect(workouts.locator(".stat-value")).toHaveText("11");
});

test("the plan sheet lists the day and closes again", async ({ page }) => {
  await startDay(page, "upper");
  await button(page, COPY.showPlan).click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page)).toContainText(await setName(page).textContent());
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
});

// Three hours after his last tap the workout is dropped, and what was logged
// is kept: seen both by the app left open and by one reopened.
for (const reopened of [false, true]) {
  test(`left for three hours, the workout is dropped and its sets are kept${reopened ? ", on reopening" : ""}`, async ({ page }) => {
    await startDay(page, "upper");
    await doneAndSkip(page, 5);
    await page.clock.fastForward(DROP_AFTER_MS + 30_000);
    if (reopened) await page.reload();

    await expect(heading(page)).toHaveText(COPY.appName);
    expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEYS.workout)).toBeNull();
    await openApp(page, "progress");
    const workouts = page.locator(".stat").filter({ hasText: PROGRESS_COPY.workouts });
    await expect(workouts.locator(".stat-value")).toHaveText("11");
  });
}
