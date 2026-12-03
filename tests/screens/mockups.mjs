// Shoots the player's set screen and rest screen in the three looks of R1-4
// (Iron, the app's own tokens; Volt and Steel, laid over them from a token
// file), on the fixture content at 390 × 844, in WebKit.
//
//   node tests/screens/mockups.mjs <folder with volt.css and steel.css>
//
// The shots land in the same folder: iron-set.png, iron-rest.png, and so on.

import { readFile } from "node:fs/promises";
import path from "node:path";

import { webkit } from "@playwright/test";

import { STORAGE_KEYS } from "../../app/js/config.js";
import { COPY } from "../../app/js/ui/copy.js";
import { startServer } from "../../tools/app/serve.mjs";

const folder = path.resolve(process.argv[2] ?? ".");
const LOOKS = ["iron", "volt", "steel"];
const SETTLE_MS = 500;

// One earlier Upper day, so the bench press opens on "Last time" and the set
// logged here beats it: the rest screen then shows its record line.
const DAY_MS = 24 * 60 * 60 * 1000;
const earlier = Date.now() - 2 * DAY_MS;
const LOG = {
  schema: 1,
  sessions: [
    {
      id: String(earlier),
      day: "upper",
      programme: "fixture-block",
      startedAt: earlier,
      endedAt: earlier + 55 * 60 * 1000,
      finished: true,
      bodyweight: null,
      sets: [1, 2].map((set) => ({ exercise: "barbell-bench-press", set, lines: [{ weight: 185, reps: 6 }] })),
    },
  ],
  weighIns: [],
};

async function lookCss(look) {
  return look === "iron" ? null : readFile(path.join(folder, `${look}.css`), "utf8");
}

const server = await startServer({ port: 0, fixtures: true });
const browser = await webkit.launch();
try {
  const data = JSON.parse(await (await fetch(`${server.url}data/workouts.json`)).text());
  LOG.sessions[0].programme = data.programme.id;
  for (const look of LOOKS) {
    const css = await lookCss(look);
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
    await page.goto(server.url);
    await page.evaluate(
      ([key, log]) => {
        localStorage.clear();
        localStorage.setItem(key, JSON.stringify(log));
      },
      [STORAGE_KEYS.log, LOG],
    );
    await page.goto(`${server.url}#/day/upper`);
    await page.reload();
    if (css) await page.addStyleTag({ content: css });
    const press = (name) => page.getByRole("button", { name, exact: true }).click();
    await press(COPY.start);
    // Through the warm-ups, skipping their rests, to the first working set.
    for (let warmUp = 0; warmUp < 3; warmUp += 1) {
      await press(COPY.done);
      await press(COPY.skipRest);
    }
    await page.waitForTimeout(SETTLE_MS);
    await page.screenshot({ path: path.join(folder, `${look}-set.png`) });
    await press(COPY.done);
    await page.waitForTimeout(SETTLE_MS);
    await page.screenshot({ path: path.join(folder, `${look}-rest.png`) });
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
console.log(`Shot the set and rest screens in ${LOOKS.join(", ")} into ${folder}.`);
