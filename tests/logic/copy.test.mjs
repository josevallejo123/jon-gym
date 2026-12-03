// The words: plain and in sentence case, celebration lines only on Finish
// and only for something real, no emoji anywhere, and every backup state
// said in words (docs/quality-bar.md, "Copy").

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { COPY, loadingText, recordText, setsAndRange, stepLabel } from "../../app/js/ui/copy.js";
import { backupLine, badgeText, celebration, CELEBRATIONS, PROGRESS_COPY, recordKindsText, recordRows, settingsBackupLine, titleText } from "../../app/js/ui/copy-progress.js";
import { APP_DIR, scan } from "../../tools/app/offline-list.mjs";
import { readText } from "./helpers.mjs";

const COPY_FILES = ["app/js/ui/copy.js", "app/js/ui/copy-progress.js"];

const withoutComments = (source) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

// The string literals of a source file, comments taken out first.
function literals(source) {
  const code = withoutComments(source);
  return [...code.matchAll(/"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)].map(([, double, back]) => double ?? back);
}

test("no exclamation mark in the words outside the celebration lines", () => {
  for (const file of COPY_FILES) {
    const source = readText(file).replace(/export const CELEBRATIONS = \{[\s\S]*?\n\};/, "");
    assert.deepEqual(literals(source).filter((text) => text.includes("!")), [], file);
  }
});

test("every celebration line is short and ends with an exclamation mark", () => {
  const lines = [CELEBRATIONS.title("iron"), CELEBRATIONS.level(12), CELEBRATIONS.badge(), CELEBRATIONS.records(1), CELEBRATIONS.records(3), CELEBRATIONS.streak(4), CELEBRATIONS.finished()];
  for (const line of lines) {
    assert.match(line, /!$/);
    assert.ok(line.split(" ").length <= 4, line);
  }
});

test("celebration lines are drawn only on Finish", async () => {
  const scripts = (await scan(APP_DIR)).filter(({ url }) => url.startsWith("js/") && url.endsWith(".js") && !url.startsWith("js/engine/"));
  const users = scripts.filter(({ file }) => /\b(celebration|CELEBRATIONS)\b/.test(withoutComments(readFileSync(file, "utf8")))).map(({ url }) => url);
  assert.deepEqual(users.sort(), ["js/ui/copy-progress.js", "js/ui/screens/finish.js"]);
});

// A word missing from the copy would be left off the screen without a sound
// (an undefined child is dropped), so every one the scripts use must exist.
test("every word the screens use is in the copy", async () => {
  const scripts = (await scan(APP_DIR)).filter(({ url }) => url.startsWith("js/") && url.endsWith(".js") && !url.startsWith("js/engine/"));
  const tables = { COPY, PROGRESS_COPY };
  const missing = scripts.flatMap(({ url, file }) =>
    [...withoutComments(readFileSync(file, "utf8")).matchAll(/\b(COPY|PROGRESS_COPY)\.(\w+)/g)].filter(([, table, key]) => !(key in tables[table])).map(([use]) => `${url}: ${use}`),
  );
  assert.deepEqual(missing, []);
});

const quiet = { level: { before: 3, after: 3, title: "starter", titleChanged: false }, badges: [], records: [], streak: { weeks: 0, change: "none" } };

test("the celebration is for the biggest real thing, and plain finishing says so without gold", () => {
  assert.deepEqual(celebration(quiet), { text: "Workout done!", reward: false });
  assert.equal(celebration({ ...quiet, streak: { weeks: 2, change: "up" } }).reward, true);
  assert.equal(celebration({ ...quiet, streak: { weeks: 2, change: "held" } }).reward, false);
  assert.equal(celebration({ ...quiet, records: [{}], badges: [{}] }).text, "Badge earned!");
  assert.equal(celebration({ ...quiet, level: { before: 9, after: 10, title: "regular", titleChanged: true }, records: [{}] }).text, "New title: Regular!");
});

// Words that keep their capital letters inside a sentence, the app's own
// screens among them.
const NAMES = new Set(["Home", "Settings", "Progress", "Badges", "GitHub", "Jon", "Gym", "XP", "Claude", "Pages", "Big", "Shoulders", "Display", "Barlow", "SIL", "Open", "Font", "License", "Contents"]);

test("the fixed words are in sentence case", () => {
  for (const [key, text] of Object.entries({ ...COPY, ...PROGRESS_COPY })) {
    if (typeof text !== "string") continue;
    const later = text.split(/\s+/).slice(1).filter((word) => /^[A-Z][a-z]/.test(word) && !NAMES.has(word.replace(/[^\w]/g, "")));
    // A capital after a full stop starts a new sentence.
    const afterStop = text.split(/[.?]\s+/).slice(1).map((sentence) => sentence.split(/\s+/)[0]);
    assert.deepEqual(later.filter((word) => !afterStop.includes(word)), [], `${key}: ${text}`);
  }
});

const EMOJI = /\p{Extended_Pictographic}/u;

test("no emoji anywhere in the app", async () => {
  const textFiles = (await scan(APP_DIR)).filter(({ url }) => /\.(js|css|html|json|webmanifest|md|svg|txt)$/.test(url));
  for (const { url, file } of textFiles) {
    assert.doesNotMatch(readFileSync(file, "utf8"), EMOJI, url);
  }
});

test("every backup state has its own words on Home and in Settings", () => {
  const states = ["saved", "saving", "unsaved", "offline", "no-key", "refused", "failed", "unavailable"];
  const lines = states.map((state) => backupLine({ state, savedAt: 0, detail: null }, 60_000));
  // A state the app does not know gets words of its own, never a known one's.
  lines.push(backupLine({ state: "something-new", savedAt: 0, detail: null }, 60_000));
  assert.equal(new Set(lines).size, states.length + 1);
  assert.match(lines[0], /^Saved to GitHub · 1 min ago$/);
  // In Settings itself, no line sends him to Settings.
  const inSettings = states.map((state) => settingsBackupLine({ state, savedAt: 0, detail: null }, 60_000));
  assert.equal(new Set(inSettings).size, states.length);
  assert.equal(inSettings.some((line) => line.includes(COPY.settings)), false);
});

test("titles and badges come back as ids and become words here", () => {
  assert.equal(titleText("hall-of-fame"), "Hall of fame");
  assert.equal(titleText("someday"), "Someday");
  const name = () => "Barbell bench press";
  assert.equal(badgeText({ group: "plates", exerciseId: "barbell-bench-press", value: 225 }, name), "225 on the barbell bench press");
  assert.equal(badgeText({ group: "volume", value: 1_000_000 }, name), "1 million lb lifted");
  assert.equal(badgeText({ group: "streak", value: 12 }, name), "12-week streak");
});

test("the player's labels read as the brief writes them", () => {
  assert.equal(stepLabel({ kind: "warmup", place: 1, set: 2, of: 3, blockKind: "main" }), "Warm-up 2 of 3");
  assert.equal(stepLabel({ kind: "work", place: 1, set: 2, of: 4, blockKind: "main" }), "Set 2 of 4");
  assert.equal(stepLabel({ kind: "work", place: 1, set: 2, of: 3, blockKind: "superset" }), "Superset A · round 2 of 3");
  assert.equal(setsAndRange(4, [6, 10], "side"), "4 × 6–10 each side");
  assert.equal(recordText({ kinds: ["weight", "reps"], weight: 195, reps: 5 }, true), "Record · heaviest: 195");
});

test("the loading line says what to put on, in words", () => {
  assert.equal(loadingText({ kind: "barbell", perSide: [45, 25, 10] }), "Each side: 45 + 25 + 10");
  assert.equal(loadingText({ kind: "barbell", perSide: [] }), "The bar alone");
  assert.equal(loadingText(null), null);
});

test("a plate badge lowers only the first letter of the lift, so proper names keep theirs", () => {
  assert.equal(badgeText({ group: "plates", exerciseId: "x", value: 135 }, () => "Barbell Romanian deadlift"), "135 on the barbell Romanian deadlift");
});

test("Finish shows one row for a set that set several records", () => {
  const rows = recordRows([
    { exerciseId: "a", kind: "reps", weight: 95, reps: 10 },
    { exerciseId: "a", kind: "e1rm", weight: 95, reps: 10 },
    { exerciseId: "b", kind: "weight", weight: 60, reps: 13 },
  ]);
  assert.deepEqual(rows.map((row) => [row.exerciseId, recordKindsText(row.kinds)]), [
    ["a", "most reps at its weight and best estimated max"],
    ["b", "heaviest"],
  ]);
});

test("Settings does not say twice that a failed save is tried again", () => {
  const line = settingsBackupLine({ state: "failed", savedAt: 0, detail: "conflict" }, 0);
  assert.equal(line, "The last save to GitHub failed");
  assert.equal(settingsBackupLine({ state: "failed", savedAt: 0, detail: "missing-branch" }, 0), "Backup is not set up");
});
