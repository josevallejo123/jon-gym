// Shared by the browser tests: a page that fails the test on any console
// error or warning and on any request outside /jon-gym/, the workouts being
// served, and the moves a test makes.

import { readFileSync } from "node:fs";

import { test as base, expect } from "@playwright/test";

import { STORAGE_KEYS } from "../../app/js/config.js";
import { COPY } from "../../app/js/ui/copy.js";
import { MOUNT } from "../../tools/app/serve.mjs";
import { PROGRESS_COPY } from "../../app/js/ui/copy-progress.js";
import { fixtureHistory } from "../fixtures/history.mjs";

export { COPY, PROGRESS_COPY, expect };

const DATA_FILES = {
  fixtures: "../fixtures/data/workouts.json",
  real: "../../app/data/workouts.json",
};

// The same file the server is serving (tests/shared.config.mjs sets which).
export const data = JSON.parse(readFileSync(new URL(DATA_FILES[process.env.JON_CONTENT ?? "fixtures"], import.meta.url), "utf8"));

// A fixed moment for the page's clock, so times on screen are predictable.
export const START_TIME = new Date("2026-12-03T18:00:00");

// The app's own folder, on the site under test or on a local server of
// another port (new-version.spec.mjs starts one). The bare folder name is the
// address that sends a browser on to the folder.
function insideTheApp(address, site) {
  const { hostname, origin, pathname } = new URL(address);
  const sameSite = origin === new URL(site).origin || ["localhost", "127.0.0.1"].includes(hostname);
  return sameSite && (pathname === MOUNT.slice(0, -1) || pathname.startsWith(MOUNT));
}

export const test = base.extend({
  // A test that serves the app at another address (backup.spec.mjs) names it
  // here, with any outside origin its page may call.
  appSite: [null, { option: true }],
  allowedOrigins: [[], { option: true }],
  page: async ({ page, baseURL, appSite, allowedOrigins }, use) => {
    const problems = [];
    page.on("console", (message) => {
      // Playwright's own note when a test blocks the service worker is not the app's.
      if (message.text().endsWith("blocked by Playwright")) return;
      // The browser's own note of a 401 or 404 from an outside origin the test
      // allows (GitHub, answering the backup as designed) is not the app's.
      const source = message.location().url;
      if (message.text().startsWith("Failed to load resource") && source && allowedOrigins.includes(new URL(source).origin)) return;
      if (["error", "warning"].includes(message.type())) problems.push(`${message.type()}: ${message.text()}`);
    });
    page.on("pageerror", (error) => problems.push(`uncaught: ${error.message}`));
    // Nothing loads from anywhere but the app's own folder (BRIEF §6). The
    // backup's calls to GitHub are never made at a local address.
    page.on("request", (request) => {
      if (allowedOrigins.includes(new URL(request.url()).origin)) return;
      if (!insideTheApp(request.url(), appSite ?? baseURL)) problems.push(`request outside the app: ${request.url()}`);
    });
    await page.clock.install({ time: START_TIME });
    await use(page);
    expect(problems, "console errors, warnings and outside requests").toEqual([]);
  },
});

export const heading = (page) => page.getByRole("heading", { level: 1 });
// A button by its exact name, on the page or inside a part of it.
export const button = (root, name) => root.getByRole("button", { name, exact: true });
export const dialog = (page) => page.locator("dialog[open]");
export const player = (page) => page.locator(".player");

export async function openApp(page, route = "") {
  await page.goto(`./#/${route}`);
  await page.locator(".screen").first().waitFor();
}

// A log put in place before the app first loads, kept across reloads.
export async function withLog(page, log) {
  await page.addInitScript(
    ([key, saved]) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, saved);
    },
    [STORAGE_KEYS.log, JSON.stringify(log)],
  );
}

// A history put in place before the app first loads (tests/fixtures/history.mjs).
export const withHistory = (page, sessions = 10) => withLog(page, fixtureHistory(data, START_TIME.getTime(), { sessions }));

// The backup held at one status, in place of the engine's own (which says
// "unavailable" at a local address): a stand-in module re-exports the engine
// with a backup that reports `status` and finds an empty log to restore. The
// service worker must be blocked for the route to answer.
export async function withBackupState(page, status) {
  await page.addInitScript((shown) => {
    globalThis.heldBackupStatus = { savedAt: null, detail: null, ...shown };
  }, status);
  await page.route("**/js/engine/index.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `export * from "./index.js?held";
        export function createBackup() {
          const status = globalThis.heldBackupStatus;
          return { status: () => status, subscribe: () => () => {}, setKey: async () => status, removeKey: () => status, save: async () => status, restore: async () => ({ schema: 1, sessions: [], weighIns: [] }) };
        }`,
    }),
  );
}

// "1:30" in seconds.
export const seconds = (text) => text.split(":").reduce((total, part) => total * 60 + Number(part), 0);

// The service worker has taken charge of the page.
export const workerInControl = (page) => page.waitForFunction(() => navigator.serviceWorker.controller !== null);

export async function startDay(page, dayId) {
  await openApp(page, `day/${dayId}`);
  await button(page, COPY.start).click();
  await expect(player(page)).toBeVisible();
}

// Done and Skip, `count` times, on steps that need nothing else.
export async function doneAndSkip(page, count = 1) {
  for (let turn = 0; turn < count; turn += 1) {
    await button(page, COPY.done).click();
    await button(page, COPY.skipRest).click();
  }
}

// What the player is showing now.
export const setName = (page) => page.locator(".set-name");
export const setLabel = (page) => page.locator(".set-label");

// On the weight picker of the adjust sheet: the chips of every weight, open
// at once while the exercise is calibrating. Picks the one at `place`.
async function pickWeight(page, place = 3) {
  const sheet = dialog(page);
  await sheet.locator(".chip").nth(place).click();
  await button(sheet, COPY.save).click();
  await expect(dialog(page)).toHaveCount(0);
}

// One step of a workout, whatever it asks for. Returns what happened, so a
// walk can check it.
export async function forward(page, { adjust = false } = {}) {
  const sheet = dialog(page);
  if (await sheet.count()) {
    if (await sheet.getByText(COPY.bodyweightTitle).count()) {
      await button(sheet, COPY.save).click();
      return "weighed-in";
    }
    await pickWeight(page);
    await skipIfResting(page);
    return "picked";
  }
  if (adjust && (await button(page, COPY.adjust).count())) {
    await button(page, COPY.adjust).click();
    await button(dialog(page), COPY.moreReps).first().click();
    await button(dialog(page), COPY.save).click();
    await skipIfResting(page);
    return "adjusted";
  }
  await button(page, COPY.done).click();
  await skipIfResting(page);
  return "done";
}

// Steps forward until `arrived(page)` says so, for at most `limit` steps.
export async function forwardUntil(page, arrived, limit = 40) {
  for (let turn = 0; turn < limit && !(await arrived(page)); turn += 1) await forward(page);
}
export const bodyweightAsked = async (page) => (await dialog(page).getByText(COPY.bodyweightTitle).count()) > 0;
export const weightsOffered = async (page) => (await dialog(page).locator(".chip").count()) > 0;

// End workout, then End workout again on the question.
export async function endWorkout(page) {
  await button(page, COPY.endWorkout).click();
  await button(dialog(page), COPY.endWorkout).click();
}

export async function skipIfResting(page) {
  if (await player(page).count() && (await button(page, COPY.skipRest).count())) await button(page, COPY.skipRest).click();
}

// From Start to Finish, adjusting every third working set. Returns the moves.
export async function walkDay(page, dayId) {
  await startDay(page, dayId);
  const moves = [];
  for (let turn = 0; turn < 200 && (await player(page).count()); turn += 1) {
    const name = (await setName(page).count()) ? await setName(page).textContent() : null;
    const move = await forward(page, { adjust: moves.filter((entry) => entry.move === "done").length % 3 === 2 });
    moves.push({ name, move });
  }
  await expect(page.locator(".finish")).toBeVisible();
  return moves;
}

// Nothing may be wider than the phone: no clipped names, no sideways scroll.
export async function expectNoOverflow(page) {
  const overflowing = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    return [...document.querySelectorAll(".screen *, dialog[open] *")]
      .filter((node) => node.getClientRects().length > 0 && !node.closest(".visually-hidden"))
      .filter((node) => {
        const { left, right } = node.getBoundingClientRect();
        const offScreen = left < -0.5 || right > width + 0.5;
        const clipped = node.childElementCount === 0 && node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).overflow !== "visible";
        return offScreen || clipped;
      })
      .map((node) => `${node.className?.baseVal ?? node.className ?? node.tagName}: ${node.textContent.slice(0, 40)}`);
  });
  expect(overflowing, "elements wider than the screen").toEqual([]);
}
