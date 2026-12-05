// Moving between the screens: Home's links, the back control, the browser's
// own back (the iOS back swipe), addresses opened directly, and what shows
// when the workouts or the credits do not load.

import { COPY, PROGRESS_COPY, button, data, expect, heading, openApp, test } from "./app.mjs";

const [firstDay] = data.days;
const back = (page) => button(page, COPY.back);
const link = (page, name) => page.getByRole("link", { name, exact: true });

test("Home links to every day, Days, Progress and Settings, and each leads back", async ({ page }) => {
  await openApp(page);
  for (const [name, title] of [[firstDay.name, firstDay.name], [COPY.days, COPY.days], [COPY.progress, COPY.progress], [COPY.settings, COPY.settings]]) {
    await link(page, name).first().click();
    await expect(heading(page)).toHaveText(title);
    await back(page).click();
    await expect(heading(page)).toHaveText(COPY.appName);
  }
});

test("the back control retraces his steps, and agrees with the browser's back", async ({ page }) => {
  await openApp(page);
  await link(page, COPY.days).click();
  await link(page, new RegExp(`^${firstDay.name}`)).click();
  await expect(heading(page)).toHaveText(firstDay.name);
  const entries = await page.evaluate(() => history.length);

  await back(page).click();
  await expect(heading(page)).toHaveText(COPY.days);
  await page.goForward();
  await expect(heading(page)).toHaveText(firstDay.name);
  await page.goBack();
  await expect(heading(page)).toHaveText(COPY.days);
  await back(page).click();
  await expect(heading(page)).toHaveText(COPY.appName);
  expect(await page.evaluate(() => history.length)).toBe(entries);
});

test("a screen opened directly still has a way back, even after a reload", async ({ page }) => {
  await openApp(page, "badges");
  await expect(heading(page)).toHaveText(PROGRESS_COPY.badges);
  await page.reload();
  await back(page).click();
  await expect(heading(page)).toHaveText(COPY.appName);
});

test("an address that names nothing shows Home", async ({ page }) => {
  for (const address of ["day/no-such-day", "history/no-such-day", "exercise/no-such-exercise", "workout", "done"]) {
    await openApp(page, address);
    await expect(heading(page)).toHaveText(COPY.appName);
  }
});

test("Settings shows the version and the credits, with outside links that open apart", async ({ page }) => {
  await openApp(page, "settings");
  await expect(page.getByText(/^Jon Gym, version \S+$/)).toBeVisible();
  await expect(page.locator(".credit a").first()).toHaveAttribute("rel", "noopener noreferrer");
});

test("if the credits cannot be loaded, Settings says so and the rest carries on", async ({ page }) => {
  await page.route("**/art/credits.json", (route) => route.abort());
  // The browser logs the failed request itself; this test is about what the app then shows.
  page.removeAllListeners("console");
  await openApp(page, "settings");
  await expect(page.getByText(PROGRESS_COPY.creditsFailed)).toBeVisible();
  await back(page).click();
  await expect(heading(page)).toHaveText(COPY.appName);
});

test("if the workouts cannot be loaded, the screen says so and offers another try", async ({ page }) => {
  let block = true;
  await page.route("**/data/workouts.json", (route) => (block ? route.abort() : route.continue()));
  page.removeAllListeners("console");
  await page.goto("./");
  await expect(heading(page)).toHaveText(COPY.loadFailed);
  block = false;
  await button(page, COPY.tryAgain).click();
  await expect(heading(page)).toHaveText(COPY.appName);
});
