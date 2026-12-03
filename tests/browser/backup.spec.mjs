// The backup's screens against a fake GitHub: the app is served at a
// github.io-shaped address (a made-up account) through Playwright's request
// routing, so the real engine believes it is published and talks to
// api.github.com, which the test answers with the fake from
// tests/engine/helpers.mjs. Pasting a key, saved, refused, no signal, a
// missing log branch and Restore, as Settings and Home show them.
// Real engine only: the fixtures' runs serve a stand-in with no backup.

import { STORAGE_KEYS } from "../../app/js/config.js";
import { DEFAULT_PORT, MOUNT } from "../../tools/app/serve.mjs";
import { KEY, OWNER, fakeGitHub, logOf, session, sets } from "../engine/helpers.mjs";
import { COPY, PROGRESS_COPY, button, dialog, expect, heading, test, withLog } from "./app.mjs";

test.skip(process.env.JON_CONTENT !== "real", "The backup is the real engine's; the stand-in has none.");

const SITE = `https://${OWNER}.github.io${MOUNT}`;
const API = "https://api.github.com";

// The routes answer only pages; a service worker would answer for them.
test.use({ appSite: SITE, allowedOrigins: [API], serviceWorkers: "block" });

// A request still in flight as a test ends has nowhere to be answered.
test.afterEach(({ page }) => page.unrouteAll({ behavior: "ignoreErrors" }));

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "Authorization, Accept, Content-Type, X-GitHub-Api-Version",
  "access-control-allow-methods": "GET, PUT",
  "access-control-expose-headers": "x-ratelimit-remaining",
};

// Serves the app at SITE from the local server, and api.github.com from
// `github`. Returns every call GitHub was sent, as method and path.
async function publishedApp(page, github) {
  await page.route(`${SITE}**`, async (route) => {
    const { pathname, search } = new URL(route.request().url());
    const response = await route.fetch({ url: `http://localhost:${DEFAULT_PORT}${pathname}${search}` });
    await route.fulfill({ response });
  });
  const calls = [];
  await page.route(`${API}/**`, async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    calls.push(`${request.method()} ${new URL(request.url()).pathname}`);
    const headers = request.headers();
    try {
      const reply = await github.fetch(request.url(), {
        method: request.method(),
        headers: { Authorization: headers.authorization, Accept: headers.accept },
        body: request.postData() ?? undefined,
      });
      const remaining = reply.headers.get("x-ratelimit-remaining");
      await route.fulfill({
        status: reply.status,
        contentType: "application/json",
        headers: { ...CORS, ...(remaining === null ? {} : { "x-ratelimit-remaining": remaining }) },
        body: await reply.text(),
      });
    } catch {
      // The fake throws when it is "offline": the phone has no signal.
      await route.abort("internetdisconnected");
    }
  });
  return calls;
}

const status = (page) => page.locator(".backup-status");
const pageText = (page) => page.locator("body").innerText();

async function openSettings(page) {
  await page.goto(`${SITE}#/settings`);
  await expect(heading(page)).toHaveText(COPY.settings);
}

async function pasteKey(page, key = KEY) {
  await page.locator("#github-key").fill(key);
  await button(page, PROGRESS_COPY.saveKey).click();
}

test("with no key, Home and Settings say what to do, and nothing is sent", async ({ page }) => {
  const calls = await publishedApp(page, fakeGitHub());
  await page.goto(SITE);
  await expect(page.locator(".backup-line")).toContainText("Settings");
  await openSettings(page);
  await expect(status(page)).toHaveAttribute("data-state", "no-key");
  await expect(page.locator("#github-key")).toBeVisible();
  expect(calls).toEqual([]);
});

test("pasting a key saves the log to the log branch, with the no-reply author, and the key never shows", async ({ page }) => {
  const github = fakeGitHub();
  const calls = await publishedApp(page, github);
  await openSettings(page);
  await pasteKey(page);
  await expect(status(page)).toHaveAttribute("data-state", "saved");
  await expect(status(page)).toContainText("Saved to GitHub");
  expect(calls).toContain("PUT /repos/example-owner/jon-gym/contents/log.json");
  expect(github.lastPut.branch).toBe("log");
  expect(github.lastPut.committer.email).toBe(`4242+${OWNER}@users.noreply.github.com`);
  expect(github.remoteLog().schema).toBe(1);

  // The key is in the phone's storage under its own name, and nowhere on screen.
  expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEYS.key)).toBe(KEY);
  expect(await pageText(page)).not.toContain(KEY);
  await expect(page.locator("#github-key")).toHaveCount(0);

  // Save now with nothing new sends nothing more.
  const before = calls.filter((call) => call.startsWith("PUT")).length;
  await button(page, PROGRESS_COPY.saveNow).click();
  await expect(status(page)).toHaveAttribute("data-state", "saved");
  expect(calls.filter((call) => call.startsWith("PUT")).length).toBe(before);

  // Home's one line agrees.
  await page.goto(SITE);
  await expect(page.locator(".backup-line")).toContainText("Saved to GitHub");
});

test("a refused key, no signal and a missing log branch each say what happened, and the log stays", async ({ page }) => {
  const github = fakeGitHub();
  await publishedApp(page, github);
  // A workout already on the phone, so there is always something to save.
  const log = logOf(session(new Date("2026-12-02T18:00:00").getTime(), "upper", sets("barbell-bench-press", [[185, 8]])));
  await withLog(page, log);

  github.badKey = true;
  await openSettings(page);
  await pasteKey(page, "an-old-key-value");
  await expect(status(page)).toHaveAttribute("data-state", "refused");
  await expect(page.locator(".settings-detail")).toContainText("expired");
  await expect(page.locator("#github-key")).toBeVisible();

  github.badKey = false;
  github.offline = true;
  await pasteKey(page);
  await expect(status(page)).toHaveAttribute("data-state", "offline");
  await expect(status(page)).toContainText("No signal");

  github.offline = false;
  github.branch = false;
  await button(page, PROGRESS_COPY.saveNow).click();
  await expect(status(page)).toHaveAttribute("data-state", "failed");
  await expect(page.locator(".settings-detail")).toContainText("no log branch");

  // Through all of it the phone kept its log.
  const kept = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEYS.log));
  expect(kept.sessions).toHaveLength(1);
});

test("Restore merges the log on GitHub into the phone's, and Progress counts it", async ({ page }) => {
  const remote = logOf(
    session(new Date("2026-11-30T18:00:00").getTime(), "upper", sets("barbell-bench-press", [[185, 8]])),
    session(new Date("2026-12-01T18:00:00").getTime(), "lower", sets("trap-bar-deadlift", [[225, 8]])),
  );
  const github = fakeGitHub({ file: { sha: "sha-0", text: JSON.stringify(remote) } });
  await publishedApp(page, github);
  await openSettings(page);
  await pasteKey(page);
  await expect(status(page)).toHaveAttribute("data-state", "saved");

  await button(page, PROGRESS_COPY.restore).click();
  await expect(page.locator(".settings-message")).toHaveText(PROGRESS_COPY.restored);
  await page.goto(`${SITE}#/progress`);
  const workouts = page.locator(".stat").filter({ hasText: PROGRESS_COPY.workouts });
  await expect(workouts.locator(".stat-value")).toHaveText("2");

  // Remove key asks first; afterwards the key is gone from the phone.
  await page.goto(`${SITE}#/settings`);
  await button(page, PROGRESS_COPY.removeKey).click();
  await button(dialog(page), PROGRESS_COPY.removeKey).click();
  await expect(status(page)).toHaveAttribute("data-state", "no-key");
  expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEYS.key)).toBeNull();
});

// The empty log put on the log branch at the first publish is nothing to
// restore, and a Restore that cannot reach GitHub never says the backup is
// empty: the status line says why.
test("Restore says plainly when there is nothing yet, and when GitHub cannot be reached", async ({ page }) => {
  const github = fakeGitHub({ file: { sha: "sha-0", text: JSON.stringify({ schema: 1, sessions: [], weighIns: [] }) } });
  await publishedApp(page, github);
  await openSettings(page);
  await pasteKey(page);
  await expect(status(page)).toHaveAttribute("data-state", "saved");
  await button(page, PROGRESS_COPY.restore).click();
  await expect(page.locator(".settings-message")).toHaveText(PROGRESS_COPY.nothingToRestore);

  github.offline = true;
  await button(page, PROGRESS_COPY.restore).click();
  await expect(status(page)).toHaveAttribute("data-state", "offline");
  await expect(page.locator(".settings-message")).toBeEmpty();
});
