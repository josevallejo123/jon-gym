// The stand-in engine (tests/fixtures/engine/) keeps to the shared contract,
// so what the app is built and tested against is what the real engine
// promises. With ENGINE=real the same checks run on app/js/engine/ instead:
// the first thing to do when the two are joined.

import assert from "node:assert/strict";
import { test } from "node:test";

import { checkEngineShape } from "./engine-shape.mjs";
import { T0, fixtureData } from "./helpers.mjs";

const ENGINES = { "stand-in": "../fixtures/engine/index.js", real: "../../app/js/engine/index.js" };
const which = process.env.ENGINE === "real" ? "real" : "stand-in";

test(`the ${which} engine returns what the app relies on (§3.6)`, async () => {
  const engine = await import(ENGINES[which]);
  assert.deepEqual(await checkEngineShape(engine, fixtureData(), T0 + 30 * 24 * 60 * 60 * 1000), []);
});
