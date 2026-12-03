// The design system, checked from the code: contrast, the two accents and
// where they may go, and that every colour, size and duration is a named
// token (docs/quality-bar.md, "Look").

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { APP_DIR, scan } from "../../tools/app/offline-list.mjs";
import { TOKENS_FILE, hexToRgb, readTokens } from "../../tools/app/tokens.mjs";

const stylesheets = (await scan(APP_DIR))
  .filter(({ url }) => url.endsWith(".css"))
  .map(({ url, file }) => ({ file: url, css: readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "") }));
const tokensCss = stylesheets.find(({ file }) => file === TOKENS_FILE).css;
const otherCss = stylesheets.filter(({ file }) => file !== TOKENS_FILE);
const tokens = readTokens();

function luminance(hex) {
  const [red, green, blue] = hexToRgb(hex)
    .map((value) => value / 255)
    .map((channel) => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(foreground, background) {
  const [lighter, darker] = [luminance(tokens.get(foreground)), luminance(tokens.get(background))].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

const MAIN_TEXT = 7;
const OTHER_TEXT = 4.5;

for (const [foreground, background, minimum] of [
  ["--color-text", "--color-bg", MAIN_TEXT],
  ["--color-drawing", "--color-bg", MAIN_TEXT],
  ["--color-text", "--color-surface", MAIN_TEXT],
  ["--color-text", "--color-surface-pressed", MAIN_TEXT],
  ["--color-muted", "--color-bg", OTHER_TEXT],
  ["--color-reward", "--color-bg", MAIN_TEXT],
  ["--color-on-action", "--color-action", OTHER_TEXT],
  ["--color-on-action", "--color-action-pressed", OTHER_TEXT],
  ["--color-series-1", "--color-bg", MAIN_TEXT],
  ["--color-series-2", "--color-bg", 3],
]) {
  test(`${foreground} on ${background} has a contrast of at least ${minimum}:1`, () => {
    const ratio = contrast(foreground, background);
    assert.ok(ratio >= minimum, `${ratio.toFixed(2)}:1`);
  });
}

test("no stylesheet but tokens.css holds a raw colour, length or duration", () => {
  const raw = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|(?<![\w-])\d*\.?\d+(?:px|rem|em|ms|s|vh|vw|dvh|svh|pt)\b/gi;
  for (const { file, css } of otherCss) {
    assert.deepEqual(css.match(raw) ?? [], [], file);
  }
});

// Set on an element by the screens' code as it is drawn, not tokens: where
// the Finish screen's XP bar fills from and to.
const SET_BY_CODE = ["--fill-from", "--fill-to"];

test("every token a stylesheet uses is defined", () => {
  for (const { file, css } of [...otherCss, { file: TOKENS_FILE, css: tokensCss }]) {
    const missing = [...css.matchAll(/var\((--[\w-]+)/g)].map(([, name]) => name).filter((name) => !tokens.has(name) && !SET_BY_CODE.includes(name));
    assert.deepEqual(missing, [], file);
  }
});

test("every token is used, apart from spare steps of the type and space scales", () => {
  const all = [tokensCss, ...otherCss.map(({ css }) => css)].join("\n");
  const isScaleStep = (name) => /^--(type|space)-\d+$/.test(name);
  const unused = [...tokens.keys()].filter((name) => !isScaleStep(name) && !all.includes(`var(${name})`));
  assert.deepEqual(unused, []);
});

test("nothing decorative: no gradients, blur, shadows or filters", () => {
  for (const { file, css } of otherCss) {
    assert.deepEqual(css.match(/gradient|blur|shadow|filter/gi) ?? [], [], file);
  }
});

test("only transform and opacity are ever transitioned", () => {
  for (const { file, css } of otherCss) {
    const transitions = [...css.matchAll(/transition:\s*([^;]+);/g)].map(([, value]) => value.trim());
    for (const value of transitions) {
      assert.match(value, /^(none|(transform|opacity) [^,]+)$/, `${file}: ${value}`);
    }
  }
});

test("keyframes move only opacity and transform", () => {
  const allowed = new Set(["opacity", "transform"]);
  for (const { file, css } of otherCss) {
    for (const [, body] of css.matchAll(/@keyframes [\w-]+ \{([\s\S]*?\})\s*\}/g)) {
      const properties = [...body.matchAll(/([\w-]+):/g)].map(([, property]) => property);
      assert.deepEqual(properties.filter((property) => !allowed.has(property)), [], file);
    }
  }
});

test("a change of screen is over within 300 ms of the tap", () => {
  assert.ok(Number.parseFloat(tokens.get("--duration-screen")) <= 300);
});

// A paused stage is drawn at --dim-opacity over the background, which mixes
// each colour that far towards it.
test("paused, the dimmed stage still reads: muted text keeps a contrast of 4.5:1", () => {
  const dim = Number(tokens.get("--dim-opacity"));
  const background = hexToRgb(tokens.get("--color-bg"));
  const dimmedLuminance = (name) => {
    const mixed = hexToRgb(tokens.get(name)).map((value, index) => Math.round(background[index] + (value - background[index]) * dim));
    return luminance(`#${mixed.map((value) => value.toString(16).padStart(2, "0")).join("")}`);
  };
  const ratio = (name) => (dimmedLuminance(name) + 0.05) / (luminance(tokens.get("--color-bg")) + 0.05);

  assert.ok(dim < 1, "the stage does dim");
  assert.ok(ratio("--color-muted") >= OTHER_TEXT, `muted text ${ratio("--color-muted").toFixed(2)}:1`);
  assert.ok(ratio("--color-text") >= MAIN_TEXT, `main text ${ratio("--color-text").toFixed(2)}:1`);
});

test("the app is always dark: nothing follows the phone's light or dark setting", () => {
  const all = [tokensCss, ...otherCss.map(({ css }) => css)].join("\n");
  assert.equal(all.includes("prefers-color-scheme"), false);
  assert.match(all, /color-scheme:\s*dark/);
});

// Short-phone values are read, the smaller of each pair.
const typeStep = (name) => Number(tokens.get(name).match(/var\(--type-(\d+)\)/)[1]);

test("the player's type is large enough to read from across the room", () => {
  assert.ok(typeStep("--target-size") >= 96);
  assert.ok(typeStep("--countdown-size") >= 96);
  assert.ok(typeStep("--player-name-size") >= 24);
});

test("the target, the countdown and the level are the loud things: no other size comes near", () => {
  const loud = ["--target-size", "--countdown-size", "--level-size"].map(typeStep);
  const others = ["--title-size", "--player-name-size", "--next-target-size", "--total-size"].map(typeStep);
  assert.ok(Math.min(...loud) > Math.max(...others), `${loud} against ${others}`);
});

// A colour is neutral when its red, green and blue are close together.
const chroma = (hex) => {
  const channels = hexToRgb(hex);
  return Math.max(...channels) - Math.min(...channels);
};
const NEUTRAL = 24;

test("two accents only: the action red and the reward gold; every other colour is neutral", () => {
  const colours = [...tokens].filter(([name, value]) => name.startsWith("--color-") && value.startsWith("#"));
  const accents = colours.filter(([, value]) => chroma(value) > NEUTRAL).map(([name]) => name);
  assert.deepEqual(accents.sort(), ["--color-action", "--color-action-pressed", "--color-reward"]);
});

// Every rule that uses a colour, as [selector, declarations].
const rulesUsing = (name) =>
  otherCss.flatMap(({ css }) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, , body]) => body.includes(`var(${name})`)).map(([, selector]) => selector.trim()));

test("gold is never on a button, and red only on what he taps", () => {
  const tappable = /button|chip|toggle|focus/;
  for (const selector of rulesUsing("--color-reward")) assert.doesNotMatch(selector, tappable, selector);
  for (const name of ["--color-action", "--color-action-pressed"]) {
    for (const selector of rulesUsing(name)) assert.match(selector, tappable, selector);
  }
});

test("no button is given the reward class in the screens' code", async () => {
  const scripts = (await scan(APP_DIR)).filter(({ url }) => url.startsWith("js/ui/") && url.endsWith(".js"));
  for (const { url, file } of scripts) {
    const code = readFileSync(file, "utf8");
    assert.doesNotMatch(code, /el\("button",\s*\{[^}]*class:\s*["`'][^"`']*reward/, url);
    assert.doesNotMatch(code, /button\([^()]*,\s*[^()]*,\s*["`'][^"`']*reward/, url);
  }
});
