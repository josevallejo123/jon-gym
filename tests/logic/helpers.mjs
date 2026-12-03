// Shared by the logic tests: the fixture data, a clock the test moves by hand
// and a stand-in for localStorage.

import { readFileSync } from "node:fs";

export function readJson(relativePath) {
  return JSON.parse(readFileSync(new URL(`../../${relativePath}`, import.meta.url), "utf8"));
}

export function readText(relativePath) {
  return readFileSync(new URL(`../../${relativePath}`, import.meta.url), "utf8");
}

export const fixtureData = () => readJson("tests/fixtures/data/workouts.json");

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;

// A fixed, arbitrary moment. Tests add to it; none reads the real clock.
export const T0 = Date.UTC(2026, 0, 5, 18, 0, 0);

function fakeClock(start = T0) {
  let now = start;
  return {
    now: () => now,
    advance(ms) {
      now += ms;
    },
  };
}

export function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
    get size() {
      return values.size;
    },
  };
}

// A workout session on the fixture data, the stand-in engine (or another
// that keeps to the shared contract) and stand-in storage, with a clock the
// test moves by hand. `log` seeds the log first.
export async function newSession({ engine, storage = memoryStorage(), clock = fakeClock(), log = null } = {}) {
  const { createSession } = await import("../../app/js/logic/session.js");
  const { createStore } = await import("../../app/js/logic/store.js");
  const chosen = engine ?? (await import("../fixtures/engine/index.js"));
  const data = fixtureData();
  const logStore = chosen.createLogStore(storage);
  if (log) logStore.save(log);
  const make = () => createSession({ data, store: createStore(storage), logStore, engine: chosen, clock });
  const session = make();
  const events = [];
  session.subscribe((event) => events.push(event.type));
  // `reopen` is the app closed and opened again on the same storage.
  return { session, data, storage, clock, logStore, engine: chosen, events, reopen: make };
}
