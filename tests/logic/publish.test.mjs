// The publish lock: the version stamp, the public file list (R1-15), the
// names no public file may hold, and the branches a publish pushes.

import assert from "node:assert/strict";
import { test } from "node:test";

import { pagesUrl } from "../../tools/app/site.mjs";
import { LOG_BRANCH, dayStamp, filesHolding, forbiddenWords, nextVersion, notPublic, pushRefspecs } from "../../tools/publish.mjs";
import { readText } from "./helpers.mjs";

// Put together as the test runs, so this file does not hold the name either.
const OLD_NAME = ["b", "r", "i", "n"].join("");

test("the version is the day, with a count from the second publish of a day", () => {
  assert.equal(dayStamp(new Date(2026, 10, 9)), "2026.11.09");
  assert.equal(nextVersion("", "2026.11.09"), "2026.11.09");
  assert.equal(nextVersion("2026.11.08.4", "2026.11.09"), "2026.11.09");
  assert.equal(nextVersion("2026.11.09", "2026.11.09"), "2026.11.09.2");
  assert.equal(nextVersion("2026.11.09.2", "2026.11.09"), "2026.11.09.3");
});

test("only the public files of R1-15 may be tracked", () => {
  const fine = ["app/index.html", "tools/publish.mjs", "tests/logic/publish.test.mjs", "docs/quality-bar.md", "README.md", "CLAUDE.md", ".gitignore", ".gitattributes", "package.json", "package-lock.json"];
  assert.deepEqual(notPublic(fine), []);
  const local = ["BRIEF.md", "PROMPTS_jon-gym.md", "handoffs/r1/B1-handoff.md", "reference/photo.png", "INSTALL.md", ".claude/settings.json", "notes.md"];
  assert.deepEqual(notPublic([...fine, ...local]), local);
});

test("no photo or video is public, wherever it is: there is no exception", () => {
  const kinds = [...readText(".gitignore").matchAll(/^\*\.(\w+)$/gm)].map(([, kind]) => kind).filter((kind) => kind !== "log");
  assert.ok(kinds.length > 0);
  const insideTheApp = kinds.map((kind) => `app/finish/clip.${kind}`);
  assert.deepEqual(notPublic(insideTheApp), insideTheApp);
  assert.doesNotMatch(readText(".gitignore"), /^!/m, ".gitignore lets nothing through");
});

test("the forbidden names are the old app's and the account's, read from the remote", () => {
  assert.deepEqual(forbiddenWords("https://github.com/SomeOne/jon-gym.git"), [OLD_NAME, "someone"]);
  assert.deepEqual(forbiddenWords("git@github.com:someone/jon-gym.git"), [OLD_NAME, "someone"]);
  assert.throws(() => forbiddenWords("https://example.com/someone/jon-gym.git"), /not a GitHub repository/);
});

test("a file is refused when its words or its path hold a forbidden name, in any case", () => {
  const words = [OLD_NAME, "someone"];
  const files = {
    "app/ok.js": "plain words",
    "app/old.js": `made for ${OLD_NAME.toUpperCase()} once`,
    "docs/account.md": "by SomeOne",
    [`tools/${OLD_NAME}.mjs`]: "nothing",
    "app/icons/icon-192.png": `${OLD_NAME} in the bytes is not read`,
  };
  assert.deepEqual(filesHolding(words, Object.keys(files), (file) => files[file]), ["app/old.js", "docs/account.md", `tools/${OLD_NAME}.mjs`]);
});

test("a publish pushes main and gh-pages, and never the log branch", () => {
  assert.equal(LOG_BRANCH, "log");
  const refspecs = pushRefspecs("abc123");
  assert.deepEqual(refspecs, ["main", "abc123:refs/heads/gh-pages"]);
  assert.equal(refspecs.some((refspec) => refspec.includes(LOG_BRANCH)), false);
  assert.doesNotMatch(readText("tools/publish.mjs"), /git\(\s*"(branch|push)"[^)]*LOG_BRANCH/);
});

test("the publish lock and this test do not hold the old name as written words", () => {
  for (const file of ["tools/publish.mjs", "tests/logic/publish.test.mjs"]) {
    assert.equal(readText(file).toLowerCase().includes(OLD_NAME), false, file);
  }
});

test("the site's address comes from the repository's address", () => {
  assert.equal(pagesUrl("https://github.com/Someone/jon-gym.git"), "https://someone.github.io/jon-gym/");
  assert.equal(pagesUrl("git@github.com:someone/jon-gym.git"), "https://someone.github.io/jon-gym/");
  assert.throws(() => pagesUrl("https://example.com/someone/jon-gym.git"), /not a GitHub repository/);
});
