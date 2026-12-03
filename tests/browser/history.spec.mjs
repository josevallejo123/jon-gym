// The second walk BRIEF §11 asks for, on a log that already holds a few weeks
// of training: every day from Start to Finish shows last time and the gold
// marks where a target went up, sets records as it goes, and Finish, Home,
// Progress, Exercise and Badges show the level, the streak and the badges.
// It runs on the real engine only: the stand-in engine's sums are rough on
// purpose, and these are the engine's own numbers.

import { exerciseName } from "../../app/js/logic/sequence.js";
import { streakText, titleText } from "../../app/js/ui/copy-progress.js";
import { weeksOfTraining } from "../fixtures/history.mjs";
import {
  COPY,
  PROGRESS_COPY,
  START_TIME,
  button,
  data,
  dialog,
  expect,
  forward,
  heading,
  openApp,
  player,
  skipIfResting,
  startDay,
  test,
  withLog,
} from "./app.mjs";

test.skip(process.env.JON_CONTENT !== "real", "The walk on a history checks the real engine's numbers.");

// Loaded only where the test runs: the fixtures' own runs serve a stand-in.
const engine = process.env.JON_CONTENT === "real" ? await import("../../app/js/engine/index.js") : null;

const finish = (page) => page.locator(".finish");

// Three full weeks of five, and Monday to Wednesday of this one.
const log = engine && weeksOfTraining(data, START_TIME.getTime(), engine.weightSteps);
const before = engine?.progress(data, log, START_TIME.getTime());

test.beforeEach(({ page }) => withLog(page, log));

// One day from Start to Finish, noting what the player showed on the way:
// last time and up marks on the sets, record lines on the rests after Done.
async function walkNoting(page, dayId) {
  await startDay(page, dayId);
  const seen = { lastTime: 0, upMarks: 0, records: 0, adjusted: 0 };
  for (let turn = 0; turn < 200 && (await player(page).count()); turn += 1) {
    if (await page.locator(".player .stage .last-time").count()) seen.lastTime += 1;
    if (await page.locator(".player .stage .last-time .up-mark").count()) seen.upMarks += 1;
    const plainDone = (await dialog(page).count()) === 0 && (await button(page, COPY.done).count()) > 0;
    // Every fifth working set by Adjust, the rest by Done.
    if (!plainDone || seen.lastTime % 5 === 4) {
      if ((await forward(page, { adjust: plainDone })) === "adjusted") seen.adjusted += 1;
      continue;
    }
    await button(page, COPY.done).click();
    if (await page.locator(".record-line").count()) seen.records += 1;
    await skipIfResting(page);
  }
  await expect(finish(page)).toBeVisible();
  return seen;
}

test("on a few weeks of history, every day shows last time, what went up and the records, then the streak and badges", async ({ page }) => {
  test.setTimeout(90_000 * data.days.length);

  // Home before: the level, the title and the streak worked out from the log.
  await openApp(page);
  await expect(page.locator(".level-number")).toHaveText(String(before.level));
  await expect(page.locator(".level-title")).toHaveText(titleText(before.title));
  await expect(page.locator(".home-week-line .reward")).toContainText(streakText(before.streak.weeks));

  // Five days in the rolling order, from the one Home offers next.
  const first = data.days.findIndex((day) => day.id === engine.nextDay(data, log));
  const order = data.days.map((_, index) => data.days[(first + index) % data.days.length]);
  const streakNotes = [];
  for (const day of order) {
    await openApp(page, `day/${day.id}`);
    await expect(page.locator(".up-mark").first(), `${day.name}: the Day screen marks what went up`).toBeVisible();

    const seen = await walkNoting(page, day.id);
    expect(seen.lastTime, `${day.name}: last time beside the sets`).toBeGreaterThan(5);
    expect(seen.upMarks, `${day.name}: up marks on the sets`).toBeGreaterThan(0);
    expect(seen.records, `${day.name}: a record on a rest`).toBeGreaterThan(0);
    expect(seen.adjusted, `${day.name}: sets logged by Adjust`).toBeGreaterThan(0);

    // Finish: XP, the records it set, the level line.
    await expect(page.locator(".finish .stat").filter({ hasText: PROGRESS_COPY.xp })).toContainText("+");
    await expect(page.locator(".finish-section").filter({ hasText: PROGRESS_COPY.recordsSet }).locator("li").first()).toBeVisible();
    await expect(page.locator(".finish .level-line-small .reward")).not.toBeEmpty();
    streakNotes.push((await page.locator(".finish-note").count()) ? await page.locator(".finish-note").textContent() : "");
    await button(page, PROGRESS_COPY.continue).click();
    await expect(heading(page)).toHaveText(COPY.appName);
  }
  // The second workout of the walk is this week's fifth, which adds a week.
  expect(streakNotes[1], "the streak note on the session that made five this week").not.toBe("");

  // Home and Progress after: five more workouts and one more streak week.
  await expect(page.locator(".home-week-line .reward")).toContainText(streakText(before.streak.weeks + 1));
  await openApp(page, "progress");
  const workouts = page.locator(".stat").filter({ hasText: PROGRESS_COPY.workouts });
  await expect(workouts.locator(".stat-value")).toHaveText(String(before.totals.workouts + data.days.length));

  // Exercise: the first lift of the first day, charted over its sessions.
  const lift = data.days[0].blocks[0].exercise;
  await openApp(page, `exercise/${lift}`);
  await expect(heading(page)).toHaveText(exerciseName(data, lift));
  await expect(page.locator(".chart").first()).toBeVisible();
  expect(await page.locator(".recent-session").count(), "recent sessions of the lift").toBeGreaterThan(1);

  // Badges: at least every one the log had earned before the walk, in gold.
  const earned = before.badges.filter((badge) => badge.earnedAt !== null).length;
  await openApp(page, "badges");
  await expect(heading(page)).toHaveText(PROGRESS_COPY.badges);
  expect(await page.locator(".badge-name.reward").count()).toBeGreaterThanOrEqual(earned);
});
