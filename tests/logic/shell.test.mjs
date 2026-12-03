// The Home Screen web app shell, checked from the files: the manifest, the
// head of index.html, the icons and launch images, and the rules the code
// keeps (docs/quality-bar.md, "Shell" and "Code").

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import { APP_DIR, scan } from "../../tools/app/offline-list.mjs";
import { readPngHeader } from "../../tools/app/png.mjs";
import { readTokens } from "../../tools/app/tokens.mjs";
import { readJson, readText } from "./helpers.mjs";

const html = readText("app/index.html");
const manifest = readJson("app/manifest.webmanifest");
const background = readTokens().get("--color-bg");
const appFiles = (await scan(APP_DIR)).map(({ url }) => url);

const png = (relativePath) => readPngHeader(readFileSync(path.join(APP_DIR, relativePath)));
const filesUnder = (folder, extension) => appFiles.filter((url) => url.startsWith(folder) && url.endsWith(extension));

// A file's code without its comments, which may name the very things the
// code must not contain.
const code = (file) => readText(`app/${file}`).replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$|<!--[\s\S]*?-->/gm, "");

// The app's code, styles and shell. The data, the drawings and the font
// licences are content, with their own checks. The engine (js/engine/) has
// its own tests too, so only the app-wide rules are asked of it here.
const ownFiles = ["index.html", "manifest.webmanifest", "sw.js", ...filesUnder("css/", ".css"), ...filesUnder("js/", ".js")];
const isEngine = (file) => file.startsWith("js/engine/");
const scripts = ownFiles.filter((file) => file.endsWith(".js") && !isEngine(file));

test("the page, the theme colour and the manifest all use the token background", () => {
  assert.match(html, new RegExp(`<html lang="en" style="background-color: ${background}">`));
  assert.match(html, new RegExp(`<meta name="theme-color" content="${background}">`));
  assert.equal(manifest.background_color, background);
  assert.equal(manifest.theme_color, background);
});

test("the manifest installs as a standalone app that works under a sub-path", () => {
  assert.equal(manifest.name, "Jon Gym");
  assert.equal(manifest.short_name, "Jon Gym");
  assert.equal(manifest.display, "standalone");
  assert.deepEqual([manifest.id, manifest.start_url, manifest.scope], ["./", "./", "./"]);
});

test("the manifest's icons exist at the sizes it states, each with one purpose", () => {
  assert.deepEqual(manifest.icons.map((icon) => `${icon.sizes} ${icon.purpose}`).sort(), [
    "192x192 any",
    "512x512 any",
    "512x512 maskable",
  ]);
  for (const icon of manifest.icons) {
    const { width, height } = png(icon.src);
    assert.equal(`${width}x${height}`, icon.sizes, icon.src);
  }
});

test("the Apple touch icon is 180 × 180 with no transparency", () => {
  assert.match(html, /<link rel="apple-touch-icon" sizes="180x180" href="icons\/apple-touch-icon\.png">/);
  assert.deepEqual(png("icons/apple-touch-icon.png"), { width: 180, height: 180, hasAlpha: false });
});

test("the head carries what an iPhone Home Screen web app needs", () => {
  for (const tag of [
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
    '<meta name="mobile-web-app-capable" content="yes">',
    '<meta name="apple-mobile-web-app-capable" content="yes">',
    '<meta name="apple-mobile-web-app-title" content="Jon Gym">',
    '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
    '<link rel="manifest" href="manifest.webmanifest">',
  ]) {
    assert.ok(html.includes(tag), tag);
  }
});

// With viewport-fit=cover the page runs under the notch and the home
// indicator, so every screen keeps clear of all four edges, and a sheet of
// the sides and the bottom it opens from.
test("screens and sheets keep clear of the notch and the home indicator", () => {
  const rule = (file, selector) => code(`css/${file}`).match(new RegExp(`(?:^|\\n)${selector.replace(".", "\\.")} \\{([^}]*)\\}`))?.[1] ?? "";
  const insets = (block) => ["top", "right", "bottom", "left"].filter((edge) => block.includes(`env(safe-area-inset-${edge})`));
  assert.deepEqual(insets(rule("base.css", ".screen")), ["top", "right", "bottom", "left"]);
  assert.deepEqual(insets(rule("controls.css", ".sheet")), ["top", "right", "bottom", "left"]);
});

test("pinch zoom is left on", () => {
  assert.doesNotMatch(html, /user-scalable|maximum-scale/);
});

test("every launch image link points at a file of exactly the size it names, and none is left over", () => {
  const links = [...html.matchAll(/<link rel="apple-touch-startup-image" media="([^"]+)" href="([^"]+)">/g)];
  assert.ok(links.length >= 10, `${links.length} launch images`);
  for (const [, media, href] of links) {
    const [width, height, ratio] = ["device-width: (\\d+)px", "device-height: (\\d+)px", "pixel-ratio: (\\d)"].map(
      (pattern) => Number(media.match(new RegExp(pattern))[1]),
    );
    assert.deepEqual(png(href), { width: width * ratio, height: height * ratio, hasAlpha: false }, href);
  }
  assert.deepEqual(
    filesUnder("icons/startup/", ".png").sort(),
    links.map(([, , href]) => href).sort(),
  );
});

test("everything index.html links to exists", () => {
  const linked = [...html.matchAll(/(?:href|src)="([^"#]+)"/g)].map(([, url]) => url);
  assert.ok(linked.length > 10);
  for (const url of linked) assert.ok(appFiles.includes(url), url);
});

test("every URL is relative, and the one outside address is the backup's, in the engine", () => {
  // The SVG namespace names a format and is never fetched. The backup's
  // calls to GitHub are the only thing that leaves the app (BRIEF §6).
  const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
  const allowed = (file, url) => url === SVG_NAMESPACE || (isEngine(file) && url.startsWith("https://api.github.com"));
  for (const file of ownFiles) {
    const text = code(file);
    const absolute = (text.match(/https?:\/\/[^\s"'`)]+/g) ?? []).filter((url) => !allowed(file, url));
    assert.deepEqual(absolute, [], file);
    assert.doesNotMatch(text, /(?:href|src)=["']\/|url\(["']?\/|fetch\(["'`]\/|from ["']\//, file);
  }
});

test("no sound of any kind: no audio element, no audio API, no sound file", () => {
  for (const file of ownFiles) {
    assert.doesNotMatch(code(file), /<audio|<video|new Audio\(|AudioContext|speechSynthesis|createElement\(["'](?:audio|video)|\.(mp3|wav|m4a|ogg|aac)/i, file);
  }
  assert.deepEqual(appFiles.filter((url) => /\.(mp3|wav|m4a|ogg|aac|webm|mp4|mov|webp)$/i.test(url)), []);
});

test("four things are remembered on the phone, under jon-gym keys, and nothing else is", async () => {
  const { STORAGE_KEYS } = await import("../../app/js/config.js");
  assert.deepEqual(Object.values(STORAGE_KEYS).sort(), ["jon-gym.backup", "jon-gym.key", "jon-gym.log", "jon-gym.workout"]);
  for (const file of ownFiles.filter((name) => name.endsWith(".js"))) {
    assert.doesNotMatch(code(file), /sessionStorage|indexedDB|document\.cookie/, file);
    // localStorage is reached in one place, through the guarded wrapper.
    if (file !== "js/main.js") assert.doesNotMatch(code(file), /localStorage/, file);
  }
});

test("the logic modules have no page in them", () => {
  for (const file of scripts.filter((script) => script.startsWith("js/logic/"))) {
    assert.doesNotMatch(code(file), /\b(document|window|localStorage|navigator)\b/, file);
  }
});

test("no leftovers: no console logging, no to-do notes, and no HTML written from strings", () => {
  for (const file of scripts) {
    assert.doesNotMatch(code(file), /console\.|innerHTML|insertAdjacentHTML|document\.write/, file);
    assert.doesNotMatch(readText(`app/${file}`), /TODO|FIXME/, file);
  }
});

test("no module is a giant file", () => {
  const LONGEST_ALLOWED = 300;
  for (const file of scripts) {
    const lines = readText(`app/${file}`).split("\n").length;
    assert.ok(lines <= LONGEST_ALLOWED, `${file} has ${lines} lines`);
  }
});

test("the only dependency is the browser test runner", () => {
  const pkg = readJson("package.json");
  assert.equal(pkg.dependencies, undefined);
  assert.deepEqual(Object.keys(pkg.devDependencies), ["@playwright/test"]);
});

test("the bundled fonts come with their licences, and nothing else is in the folder", () => {
  const fonts = ["barlow-LICENSE.txt", "barlow-regular.woff2", "barlow-semibold.woff2", "big-shoulders-display-LICENSE.txt", "big-shoulders-display.woff2"];
  assert.deepEqual(filesUnder("fonts/", "").sort(), fonts.map((file) => `fonts/${file}`));
  assert.match(readText("app/fonts/big-shoulders-display-LICENSE.txt"), /SIL Open Font License, Version 1\.1/);
  assert.match(readText("app/fonts/barlow-LICENSE.txt"), /SIL Open Font License, Version 1\.1/);
});

test("the service worker answers only the app's own address", () => {
  assert.match(code("sw.js"), /new URL\(request\.url\)\.origin === self\.location\.origin/);
  assert.match(code("sw.js"), /if \(request\.method === "GET" && sameSite\) event\.respondWith/);
});
