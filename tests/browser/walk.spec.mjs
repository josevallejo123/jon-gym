// The walk BRIEF §11 asks for: every day from Start to Finish, logging some
// sets with Done and some with Adjust, picking a weight for an exercise that
// is calibrating and answering the once-only bodyweight ask before pull-ups.
// Then Progress, Exercise, Badges and Settings show what was logged.

import { STORAGE_KEYS } from "../../app/js/config.js";
import {
  COPY,
  PROGRESS_COPY,
  bodyweightAsked,
  button,
  data,
  dialog,
  doneAndSkip,
  endWorkout,
  expect,
  forward,
  forwardUntil,
  heading,
  openApp,
  setName,
  startDay,
  test,
  walkDay,
  weightsOffered,
} from "./app.mjs";

// The engine the server is serving, to say what a screen should show.
const engine = await import(process.env.JON_CONTENT === "real" ? "../../app/js/engine/index.js" : "../fixtures/engine/index.js");

const named = (id) => data.exercises[id].name;
const bodyweightDay = data.days.find((day) => JSON.stringify(day).includes('"pull-up"'));

test("every day from Start to Finish, then Progress, Exercise, Badges and Settings show it", async ({ page }) => {
  test.setTimeout(90_000 * data.days.length);
  const walked = [];
  for (const day of data.days) {
    const moves = await walkDay(page, day.id);
    walked.push(...moves);
    await expect(page.locator(".finish-title")).not.toBeEmpty();
    await button(page, PROGRESS_COPY.continue).click();
    await expect(heading(page)).toHaveText(COPY.appName);
  }

  const count = (move) => walked.filter((entry) => entry.move === move).length;
  expect(count("done"), "sets logged with Done").toBeGreaterThan(10);
  expect(count("adjusted"), "sets logged with Adjust").toBeGreaterThan(2);
  expect(count("picked"), "weights picked for an exercise calibrating").toBeGreaterThan(0);
  expect(count("weighed-in"), "the bodyweight ask").toBe(1);

  // Progress: both workouts, today marked on the calendar, the weigh-in charted.
  await openApp(page, "progress");
  await expect(heading(page)).toHaveText(COPY.progress);
  const workouts = page.locator(".stat").filter({ hasText: PROGRESS_COPY.workouts });
  await expect(workouts.locator(".stat-value")).toHaveText(String(data.days.length));
  await expect(page.locator(".calendar-day[data-today][data-done]")).toHaveCount(1);
  await expect(page.locator(".progress-screen .chart")).toBeVisible();

  // Exercise: the first exercise of the first day, with today's sets.
  const first = data.days[0].blocks[0].exercise;
  await page.getByRole("link", { name: new RegExp(`^${named(first)}`) }).click();
  await expect(heading(page)).toHaveText(named(first));
  await expect(page.locator(".recent-session")).toHaveCount(1);
  await expect(page.locator(".recent-sets li").first()).toBeVisible();

  // Badges: exactly the ones the engine works out from what was just logged.
  // On an empty log every exercise calibrates, and calibration sets no
  // records, so the real engine's first week can earn none; the next of
  // each kind shows either way.
  const log = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEYS.log));
  const earned = engine.progress(data, log, await page.evaluate(() => Date.now())).badges.filter((badge) => badge.earnedAt !== null);
  await openApp(page, "badges");
  await expect(heading(page)).toHaveText(PROGRESS_COPY.badges);
  await expect(page.locator(".badge-name.reward")).toHaveCount(earned.length);
  if (earned.length === 0) await expect(page.getByText(PROGRESS_COPY.noBadges, { exact: true })).toBeVisible();
  await expect(page.locator(".badge-next").first()).toBeVisible();

  // Settings: the backup says in words why it is off: unavailable at a local
  // address, waiting for a key on the published site (npm run test:live).
  const published = new URL(page.url()).hostname.endsWith(".github.io");
  await openApp(page, "settings");
  await expect(page.locator(".backup-status")).toHaveAttribute("data-state", published ? "no-key" : "unavailable");
  await expect(page.locator(".backup-status")).not.toBeEmpty();
});

// The ask passed over is remembered by what it leaves behind: a session with
// pull-ups in it and still no weigh-in (app/js/logic/session.js).
test("the bodyweight ask comes once, before pull-ups, and \"Not now\" is an answer", async ({ page }) => {
  await startDay(page, bodyweightDay.id);
  await forwardUntil(page, bodyweightAsked);
  await expect(setName(page)).toHaveText(named("pull-up"));
  await button(dialog(page), COPY.notNow).click();
  await expect(dialog(page).getByText(COPY.bodyweightTitle)).toHaveCount(0);

  // The pull-ups done, the workout ended and a new one started: no ask.
  await forwardUntil(page, async () => (await setName(page).textContent()) !== named("pull-up"), 10);
  // The next exercise may be calibrating, with its weight picker open.
  if (await dialog(page).count()) await page.keyboard.press("Escape");
  await endWorkout(page);
  await expect(heading(page)).toHaveText(COPY.appName);
  await startDay(page, bodyweightDay.id);
  for (let turn = 0; turn < 40 && (await setName(page).textContent()) !== named("pull-up"); turn += 1) {
    expect(await dialog(page).getByText(COPY.bodyweightTitle).count()).toBe(0);
    await forward(page);
  }
  await expect(setName(page)).toHaveText(named("pull-up"));
  await expect(dialog(page)).toHaveCount(0);
});

test("an exercise calibrating opens on every weight at once, and the one picked is logged", async ({ page }) => {
  await startDay(page, data.days[0].id);
  await forwardUntil(page, weightsOffered);
  const sheet = dialog(page);
  await expect(sheet.locator(".chip").first()).toBeVisible();
  await expect(button(sheet, COPY.save)).toBeDisabled();
  const exercise = await sheet.locator(".sheet-title").textContent();
  const chosen = await sheet.locator(".chip").nth(2).textContent();
  await sheet.locator(".chip").nth(2).click();
  await expect(sheet.locator(".chip")).toHaveCount(0);
  await button(sheet, COPY.save).click();

  // The next set of the same exercise opens on the weight picked.
  await button(page, COPY.skipRest).click();
  await forwardUntil(page, async () => (await setName(page).textContent()) === exercise, 6);
  await expect(setName(page)).toHaveText(exercise);
  await expect(page.locator(".set-target")).toContainText(chosen);
  await expect(button(page, COPY.done)).toBeVisible();
});

// The picker opens on arriving at the set, but not while the app is in the
// background: then it opens when he comes back to it.
test("a set reached while the app was in the background asks for its weight on return", async ({ page }) => {
  const showApp = (state) =>
    page.evaluate((shown) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => shown });
      document.dispatchEvent(new Event("visibilitychange"));
    }, state);
  await startDay(page, data.days[0].id);
  await showApp("hidden");
  for (let turn = 0; turn < 10 && !(await button(page, COPY.pickWeight).count()); turn += 1) await doneAndSkip(page);
  await expect(button(page, COPY.pickWeight)).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
  await showApp("visible");
  await expect(dialog(page).locator(".chip").first()).toBeVisible();
});
