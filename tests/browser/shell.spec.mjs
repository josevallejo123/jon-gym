// The Home Screen web app shell in a real browser: installable under
// /jon-gym/ and whole offline after one load. The service worker test runs
// in Chromium, the engine whose automation can switch the network off.

import { COPY, button, data, doneAndSkip, expect, heading, openApp, setName, startDay, test, withHistory, workerInControl } from "./app.mjs";

const drawingUrls = Object.entries(data.exercises).flatMap(([id, exercise]) =>
  Array.from({ length: exercise.frames }, (_, index) => `art/${id}/${index + 1}.svg`),
);

test("the manifest and its icons load from under /jon-gym/", async ({ page, baseURL }) => {
  await openApp(page);
  expect(new URL(baseURL).pathname).toBe("/jon-gym/");

  const manifestUrl = await page.locator('link[rel="manifest"]').evaluate((link) => link.href);
  expect(manifestUrl).toBe(`${baseURL}manifest.webmanifest`);
  const manifest = await (await page.request.get(manifestUrl)).json();
  expect(manifest.name).toBe(COPY.appName);
  expect(manifest.display).toBe("standalone");
  expect(new URL(manifest.start_url, manifestUrl).href).toBe(baseURL);
  expect(new URL(manifest.scope, manifestUrl).href).toBe(baseURL);

  const touchIcon = await page.locator('link[rel="apple-touch-icon"]').evaluate((link) => link.href);
  for (const url of [touchIcon, ...manifest.icons.map((icon) => new URL(icon.src, manifestUrl).href)]) {
    const response = await page.request.get(url);
    expect(response.ok(), url).toBe(true);
    expect(response.headers()["content-type"]).toBe("image/png");
  }
});

test("the site root sends a browser to /jon-gym/, as GitHub Pages serves it", async ({ page, baseURL }) => {
  await page.goto(new URL("/jon-gym", baseURL).href);
  expect(page.url()).toBe(baseURL);
  await expect(heading(page)).toHaveText(COPY.appName);
});

test.describe("service worker", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "The offline switch needs Chromium.");

  test("after one load the whole app works with the network off, including every drawing", async ({ page, context }) => {
    await withHistory(page);
    await openApp(page);
    await workerInControl(page);
    await context.setOffline(true);

    await page.reload();
    await expect(heading(page)).toHaveText(COPY.appName);

    const missing = await page.evaluate(async (urls) => {
      const results = await Promise.all(urls.map(async (url) => [url, (await fetch(url)).ok]));
      return results.filter(([, ok]) => !ok).map(([url]) => url);
    }, drawingUrls);
    expect(missing, "drawings not kept for offline use").toEqual([]);
    expect(await page.evaluate(() => document.fonts.check('1rem "Big Shoulders Display"') && document.fonts.check('1rem "Barlow"'))).toBe(true);

    for (const [address, title] of [["progress", COPY.progress], ["settings", COPY.settings]]) {
      await openApp(page, address);
      await expect(heading(page)).toHaveText(title);
    }
    await expect(page.getByText(/^Jon Gym, version /)).toBeVisible();

    await startDay(page, data.days[0].id);
    await doneAndSkip(page);
    const set = await setName(page).textContent();
    await page.reload();
    await expect(setName(page)).toHaveText(set);
    await expect(button(page, COPY.done)).toBeVisible();
  });
});
