import test from "node:test";
import assert from "node:assert/strict";
import { addSession, addWeighIn, createLogStore, emptyLog, mergeLogs } from "../../app/js/engine/index.js";
import { MONDAY, DAY, memoryStorage, refusingStorage, session, set } from "./helpers.mjs";

test("an empty log has the §3.5 shape", () => {
  assert.deepEqual(emptyLog(), { schema: 1, sessions: [], weighIns: [] });
});

test("addSession adds in start order and replaces a session with the same id", () => {
  let log = addSession(emptyLog(), session(MONDAY + DAY));
  log = addSession(log, session(MONDAY));
  assert.deepEqual(log.sessions.map((s) => s.startedAt), [MONDAY, MONDAY + DAY]);
  const longer = session(MONDAY, "upper", [set("barbell-bench-press", 1, [[135, 8]]), set("barbell-bench-press", 2, [[135, 7]])]);
  log = addSession(log, longer);
  assert.equal(log.sessions.length, 2);
  assert.equal(log.sessions[0].sets.length, 2);
});

test("addSession keeps drops, skips and extra sets as logged", () => {
  const s = session(MONDAY, "upper", [
    set("barbell-bench-press", 1, [[185, 9]]),
    set("barbell-bench-press", 2, [[185, 8], [165, 3]]),
    { exercise: "barbell-bench-press", set: 3, lines: [], skipped: true },
    set("barbell-bench-press", 5, [[185, 6]], { extra: true }),
  ]);
  const log = addSession(emptyLog(), s);
  assert.deepEqual(log.sessions[0].sets, s.sets);
});

test("addSession ignores something that isn't a session", () => {
  const log = addSession(emptyLog(), { day: "upper" });
  assert.deepEqual(log, emptyLog());
});

test("addWeighIn adds by time and replaces one at the same time", () => {
  let log = addWeighIn(emptyLog(), { at: 2, pounds: 182 });
  log = addWeighIn(log, { at: 1, pounds: 181 });
  log = addWeighIn(log, { at: 2, pounds: 182.5 });
  assert.deepEqual(log.weighIns, [{ at: 1, pounds: 181 }, { at: 2, pounds: 182.5 }]);
  assert.deepEqual(addWeighIn(log, { at: 3, pounds: -1 }).weighIns.length, 2);
});

test("mergeLogs: sessions by id, the one with more sets wins, weigh-ins by time", () => {
  const short = session(MONDAY, "upper", [set("barbell-bench-press", 1, [[135, 8]])]);
  const long = session(MONDAY, "upper", [set("barbell-bench-press", 1, [[135, 8]]), set("barbell-bench-press", 2, [[135, 8]])]);
  const a = { schema: 1, sessions: [short, session(MONDAY + DAY, "lower")], weighIns: [{ at: 1, pounds: 180 }] };
  const b = { schema: 1, sessions: [long, session(MONDAY + 2 * DAY, "push")], weighIns: [{ at: 1, pounds: 180 }, { at: 5, pounds: 181 }] };
  const merged = mergeLogs(a, b);
  assert.deepEqual(merged.sessions.map((s) => s.day), ["upper", "lower", "push"]);
  assert.equal(merged.sessions[0].sets.length, 2);
  assert.deepEqual(merged.weighIns.map((w) => w.at), [1, 5]);
  assert.deepEqual(mergeLogs(b, a), merged);
});

test("a malformed log is cleaned entry by entry, never throwing", () => {
  const junk = {
    schema: 1,
    sessions: [
      null,
      "x",
      { id: "1", day: "upper" },
      { id: "2", day: "upper", startedAt: 2, sets: "nope" },
      { id: "3", day: "upper", startedAt: 3, sets: [null, { exercise: "barbell-bench-press", set: 0, lines: [] }, { exercise: "barbell-bench-press", set: 1, lines: [{ weight: "185", reps: 8 }, { weight: 185, reps: 8 }] }] },
    ],
    weighIns: [{ at: "x", pounds: 1 }, { at: 1, pounds: 180 }],
  };
  const log = addSession(junk, null);
  assert.deepEqual(log.sessions.map((s) => s.id), ["2", "3"]);
  assert.deepEqual(log.sessions[0].sets, []);
  assert.deepEqual(log.sessions[1].sets, [{ exercise: "barbell-bench-press", set: 1, lines: [{ weight: 185, reps: 8 }] }]);
  assert.deepEqual(log.weighIns, [{ at: 1, pounds: 180 }]);
  for (const bad of [null, undefined, 3, "log", [], { sessions: {} }]) assert.deepEqual(mergeLogs(bad, bad), emptyLog());
});

test("the log store saves under jon-gym.log and loads it back", () => {
  const storage = memoryStorage();
  const store = createLogStore(storage);
  assert.deepEqual(store.load(), emptyLog());
  const log = addSession(emptyLog(), session(MONDAY));
  store.save(log);
  assert.deepEqual([...storage.map.keys()], ["jon-gym.log"]);
  assert.deepEqual(store.load(), log);
});

test("a corrupt saved log loads as an empty log", () => {
  for (const saved of ["{not json", "null", "[]", "42", JSON.stringify({ sessions: [{ id: 1 }] })]) {
    const store = createLogStore(memoryStorage({ "jon-gym.log": saved }));
    assert.deepEqual(store.load(), emptyLog(), saved);
  }
});

test("a storage that refuses everything never throws", () => {
  const store = createLogStore(refusingStorage());
  assert.deepEqual(store.load(), emptyLog());
  assert.doesNotThrow(() => store.save(emptyLog()));
});
