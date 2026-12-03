// The backup as the app drives it (js/platform/backup.js): made once with
// the engine's createBackup, asked to save only where it can, never letting
// a failed save break anything, and merging a restore into the phone's log.
// The calls to GitHub themselves are the engine's, tested in tests/engine/.

import assert from "node:assert/strict";
import { test } from "node:test";

import { createAppBackup } from "../../app/js/platform/backup.js";

// An engine whose backup does nothing but note what it was asked.
function fakeEngine({ state = "saved", save = async () => ({ state: "saved" }), remote = null } = {}) {
  const calls = { created: 0, saved: [], keys: [] };
  let status = { state, savedAt: null, detail: null };
  const engine = {
    createBackup() {
      calls.created += 1;
      return {
        status: () => status,
        subscribe: () => () => {},
        setKey: async (key) => {
          calls.keys.push(key);
          status = { ...status, state: "unsaved" };
          return status;
        },
        removeKey: () => (status = { ...status, state: "no-key" }),
        save: async (log) => {
          calls.saved.push(log);
          status = await save(log);
          return status;
        },
        restore: async () => remote,
      };
    },
    mergeLogs: (a, b) => ({ ...a, sessions: [...a.sessions, ...b.sessions] }),
  };
  return { engine, calls };
}

function logStore(initial = { schema: 1, sessions: [], weighIns: [] }) {
  let log = initial;
  return { load: () => log, save: (next) => (log = next) };
}

const make = (engine, store = logStore()) => createAppBackup({ engine, storage: {}, logStore: store, location: {}, now: () => 0 });

test("the engine's backup is made once, however often the app saves", async () => {
  const { engine, calls } = fakeEngine();
  const backup = make(engine);
  await backup.saveIfUnsaved();
  await backup.saveNow();
  assert.equal(calls.created, 1);
  assert.equal(calls.saved.length, 2);
});

for (const state of ["unavailable", "no-key", "saving"]) {
  test(`nothing is sent while the backup is ${state}`, async () => {
    const { engine, calls } = fakeEngine({ state });
    await make(engine).saveIfUnsaved();
    assert.equal(calls.saved.length, 0);
  });
}

test("it saves the whole log as the phone has it", async () => {
  const { engine, calls } = fakeEngine({ state: "unsaved" });
  const store = logStore({ schema: 1, sessions: [{ id: "1" }], weighIns: [] });
  await make(engine, store).saveIfUnsaved();
  assert.deepEqual(calls.saved, [store.load()]);
});

test("a save that fails settles quietly; the status says what happened", async () => {
  const { engine } = fakeEngine({ state: "unsaved", save: async () => Promise.reject(new Error("offline")) });
  const status = await make(engine).saveNow();
  assert.equal(status.state, "unsaved");
});

test("a pasted key is handed to the engine and the log is saved straight away", async () => {
  const { engine, calls } = fakeEngine({ state: "no-key" });
  await make(engine).setKey("test-key-value");
  assert.deepEqual(calls.keys, ["test-key-value"]);
  assert.equal(calls.saved.length, 1);
});

test("Restore merges the log on GitHub into the phone's and saves the result", async () => {
  const { engine, calls } = fakeEngine({ remote: { schema: 1, sessions: [{ id: "remote" }], weighIns: [] } });
  const store = logStore({ schema: 1, sessions: [{ id: "phone" }], weighIns: [] });
  assert.equal(await make(engine, store).restore(), true);
  assert.deepEqual(store.load().sessions.map((session) => session.id), ["phone", "remote"]);
  assert.equal(calls.saved.length, 1);
});

test("Restore with nothing on GitHub changes nothing", async () => {
  const { engine } = fakeEngine({ remote: { schema: 1, sessions: [], weighIns: [] } });
  const store = logStore();
  const before = store.load();
  assert.equal(await make(engine, store).restore(), false);
  assert.equal(store.load(), before);
});

test("Restore that could not read GitHub says nothing about what is there", async () => {
  const { engine } = fakeEngine({ remote: null });
  const store = logStore();
  const before = store.load();
  assert.equal(await make(engine, store).restore(), null);
  assert.equal(store.load(), before);
});
