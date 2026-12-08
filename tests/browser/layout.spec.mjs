// The quality-bar rules that can be measured on a real page: nothing wider
// than the phone, tap targets, the main action in thumb reach, steady timer
// digits, the top bar past an hour, reduced motion, and always dark. Each
// runs at both sizes, in both engines.

import { historyTitle } from "../../app/js/ui/copy.js";
import {
  COPY,
  PROGRESS_COPY,
  button,
  data,
  dialog,
  doneAndSkip,
  expect,
  expectNoOverflow,
  heading,
  openApp,
  startDay,
  test,
  walkDay,
  withHistory,
} from "./app.mjs";

const TAP_MIN = 44;
const MAIN_ACTION_MIN_HEIGHT = 56;

// Links inside a sentence (the credits in Settings) are the one exception to
// the tap-target rule; everything else he can tap is measured.
async function expectTapTargets(page) {
  const small = await page.evaluate((minimum) => {
    return [...document.querySelectorAll(".screen a:not(.text-link), .screen button, dialog[open] button")]
      .filter((node) => node.getClientRects().length > 0 && !node.closest("dialog:not([open])"))
      .filter((node) => node.offsetWidth < minimum || node.offsetHeight < minimum)
      .map((node) => `${node.getAttribute("aria-label") ?? node.textContent}: ${node.offsetWidth} × ${node.offsetHeight}`);
  }, TAP_MIN);
  expect(small, "tap targets smaller than 44 px").toEqual([]);
}

async function expectInThumbReach(page, name) {
  const box = await button(page.locator(".screen"), name).boundingBox();
  const { height } = page.viewportSize();
  expect(box.height, `${name} height`).toBeGreaterThanOrEqual(MAIN_ACTION_MIN_HEIGHT);
  expect(box.y, `${name} sits in the bottom third`).toBeGreaterThan((height * 2) / 3);
}

async function check(page) {
  await expectNoOverflow(page);
  await expectTapTargets(page);
}

test("every screen with a history fits the phone, with full-size tap targets", async ({ page }) => {
  await withHistory(page);
  await openApp(page);
  await check(page);
  await expectInThumbReach(page, COPY.start);

  for (const [address, title] of [["days", COPY.days], ["progress", COPY.progress], ["badges", PROGRESS_COPY.badges], ["settings", COPY.settings]]) {
    await openApp(page, address);
    await expect(heading(page)).toHaveText(title);
    await check(page);
  }
  for (const day of data.days) {
    await openApp(page, `day/${day.id}`);
    await expect(heading(page)).toHaveText(day.name);
    await check(page);
    await expectInThumbReach(page, COPY.start);
    await openApp(page, `history/${day.id}`);
    await expect(heading(page)).toHaveText(historyTitle(day.name));
    for (const summary of await page.locator(".history-item summary").all()) await summary.click();
    await check(page);
  }
  for (const [id, exercise] of Object.entries(data.exercises)) {
    await openApp(page, `exercise/${id}`);
    await expect(heading(page)).toHaveText(exercise.name);
    await check(page);
  }

  // Past workouts, one of them, and a set of it open to change.
  await openApp(page, "past");
  await expect(heading(page)).toHaveText(COPY.pastWorkouts);
  await check(page);
  await page.locator(".screen .row-link").first().click();
  await expect(page.locator(".set-row").first()).toBeVisible();
  await check(page);
  await page.locator(".set-row").first().click();
  await expect(dialog(page)).toBeVisible();
  await check(page);
  await page.keyboard.press("Escape");

  await openApp(page);
  await button(page.locator(".screen"), COPY.weighIn).click();
  await expect(dialog(page)).toBeVisible();
  await check(page);
});

test("with no history yet, every screen still fits and says so plainly", async ({ page }) => {
  for (const address of ["", "progress", "past", "badges", "settings", `exercise/${Object.keys(data.exercises)[0]}`]) {
    await openApp(page, address);
    await check(page);
  }
});

test("the player, its sheets and the rest fit the phone, with the main action in thumb reach", async ({ page }) => {
  await withHistory(page);
  await startDay(page, data.days[0].id);
  await check(page);
  await expectInThumbReach(page, COPY.done);

  await button(page, COPY.showPlan).click();
  await check(page);
  await button(dialog(page), COPY.history).click();
  await expect(dialog(page).getByRole("heading", { name: historyTitle(data.days[0].name) })).toBeVisible();
  for (const summary of await dialog(page).locator(".history-item summary").all()) await summary.click();
  await check(page);
  await page.keyboard.press("Escape");

  for (let turn = 0; turn < 10 && !(await button(page, COPY.adjust).count()); turn += 1) await doneAndSkip(page);
  await button(page, COPY.adjust).click();
  await button(dialog(page), COPY.anyWeight).click();
  await check(page);
  // Typing a weight: the field takes it, and the sheet still fits.
  await dialog(page).getByRole("textbox", { name: COPY.weightField }).fill("37.5");
  await check(page);
  await button(dialog(page), COPY.addDrop).click();
  await check(page);
  await button(dialog(page), COPY.save).click();

  await expect(page.locator(".countdown")).toBeVisible();
  await check(page);

  await button(page, COPY.pause).click();
  await check(page);
  await expectInThumbReach(page, COPY.resume);
  await button(page, COPY.resume).click();

  await button(page, COPY.endWorkout).click();
  await check(page);
});

test("the Finish screen fits, with Continue a full-size main action in thumb reach", async ({ page }) => {
  test.setTimeout(120_000);
  await withHistory(page);
  await walkDay(page, data.days.at(-1).id);
  await check(page);
  await expectInThumbReach(page, PROGRESS_COPY.continue);
});

test("timer digits never shift width as they change", async ({ page }) => {
  await withHistory(page);
  await startDay(page, data.days[0].id);
  await button(page, COPY.done).click();
  const countdown = page.locator(".countdown");
  const widths = new Set([(await countdown.boundingBox()).width]);
  for (let second = 0; second < 11; second += 1) {
    await page.clock.runFor(1_000);
    widths.add((await countdown.boundingBox()).width);
  }
  expect([...widths], "countdown widths over eleven seconds").toHaveLength(1);
});

// Three controls beside the total time, which passes an hour if a workout is
// left open long enough (it is only dropped after three hours untouched).
test("the top bar keeps its controls full size and on one line, even past an hour", async ({ page }) => {
  await withHistory(page);
  await startDay(page, data.days[0].id);
  await page.clock.fastForward("01:02:00");
  await expect(page.locator(".elapsed")).toHaveText(/^1:02:\d\d$/);
  const bar = await page.locator(".player-bar").evaluate((node) => {
    const tools = [...node.querySelectorAll(".player-tools button")].map((tool) => tool.getBoundingClientRect());
    const total = node.querySelector(".total").getBoundingClientRect();
    return {
      smallest: Math.min(...tools.flatMap(({ width, height }) => [width, height])),
      rows: new Set(tools.map(({ top }) => Math.round(top))).size,
      clearOfTime: tools[0].left >= total.right,
      totalLines: Math.round(total.height / Number.parseFloat(getComputedStyle(node.querySelector(".total")).lineHeight)),
    };
  });
  expect(bar).toEqual({ smallest: TAP_MIN, rows: 1, clearOfTime: true, totalLines: 1 });
  await expectNoOverflow(page);
});

test.describe("with reduced motion on", () => {
  test.use({ reducedMotion: "reduce" });

  test("screens arrive without moving", async ({ page }) => {
    await openApp(page);
    expect(await page.locator(".screen").evaluate((node) => getComputedStyle(node).animationName)).toBe("none");
  });
});

test("it behaves like an app: no text selection, no double-tap zoom, always dark", async ({ page }) => {
  await openApp(page);
  const styles = await page.evaluate(() => {
    const body = getComputedStyle(document.body);
    const start = getComputedStyle(document.querySelector(".button-main"));
    return {
      userSelect: body.userSelect || body.webkitUserSelect,
      touchAction: start.touchAction,
      colorScheme: getComputedStyle(document.documentElement).colorScheme,
    };
  });
  expect(styles).toEqual({ userSelect: "none", touchAction: "manipulation", colorScheme: "dark" });
});

test.describe("when the phone is set to light mode", () => {
  test.use({ colorScheme: "light" });

  test("the app is still dark", async ({ page }) => {
    await openApp(page);
    const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const [red, green, blue] = background.match(/\d+/g).map(Number);
    expect(Math.max(red, green, blue)).toBeLessThan(64);
  });
});
