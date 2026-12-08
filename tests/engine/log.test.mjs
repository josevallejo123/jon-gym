import test from "node:test";
import assert from "node:assert/strict";
import { addSession, addWeighIn, createLogStore, emptyLog, mergeLogs } from "../../app/js/engine/index.js";
import { MONDAY, DAY, memoryStorage, refusingStorage, session, set, sets } from "./helpers.mjs";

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

// corrections.js: the one session corrected after the fact (decisions §3, 2026-12-05).
const CORRECTED_AT = 1796493936718;

function loggedAsWas(startedAt = CORRECTED_AT) {
  return session(startedAt, "lower", [
    ...sets("trap-bar-deadlift", [[160, 8], [160, 9], [160, 10], [160, 10]]),
    ...sets("barbell-split-squat", [[45, 12], [65, 10], [75, 6]]),
    set("leg-extension", 1, [[30, 16]]),
    ...sets("ab-wheel-rollout", [[0, 2], [0, 25], [0, 25]]),
  ]);
}

const linesOf = (log) => log.sessions[0].sets.map((s) => `${s.exercise} ${s.set} ${s.lines.map((l) => `${l.weight}x${l.reps}`).join(",")}`);

test("the corrected session reads with the weights and exercises really done", () => {
  const log = addSession(emptyLog(), loggedAsWas());
  assert.deepEqual(linesOf(log), [
    "trap-bar-deadlift 1 165x8", "trap-bar-deadlift 2 165x9", "trap-bar-deadlift 3 165x10", "trap-bar-deadlift 4 165x10",
    "dumbbell-lunge 1 20x12", "dumbbell-lunge 2 25x10", "dumbbell-lunge 3 30x6",
    "leg-extension 1 30x16",
    "crunch 1 0x25", "crunch 2 0x25", "crunch 3 0x25",
  ]);
  const { sets: _a, ...rest } = log.sessions[0];
  const { sets: _b, ...given } = loggedAsWas();
  assert.deepEqual(rest, given);
});

test("corrections apply once, on every path, and only to exact matches", () => {
  const corrected = addSession(emptyLog(), loggedAsWas());
  const storage = memoryStorage({ "jon-gym.log": JSON.stringify({ schema: 1, sessions: [loggedAsWas()], weighIns: [] }) });
  assert.deepEqual(createLogStore(storage).load(), corrected);
  assert.deepEqual(mergeLogs(corrected, corrected), corrected);
  assert.deepEqual(mergeLogs({ schema: 1, sessions: [loggedAsWas()], weighIns: [] }, corrected), corrected);
  assert.deepEqual(addSession(corrected, loggedAsWas()), corrected);
  // A set that doesn't match what was logged is left alone.
  const other = loggedAsWas();
  other.sets[0] = set("trap-bar-deadlift", 1, [[185, 5]]);
  other.sets[4] = set("barbell-split-squat", 1, [[45, 12], [25, 6]]);
  assert.deepEqual(linesOf(addSession(emptyLog(), other)).slice(0, 5), [
    "trap-bar-deadlift 1 185x5", "trap-bar-deadlift 2 165x9", "trap-bar-deadlift 3 165x10", "trap-bar-deadlift 4 165x10",
    "barbell-split-squat 1 45x12,25x6",
  ]);
  // Any other session is untouched.
  const elsewhere = loggedAsWas(CORRECTED_AT + DAY);
  assert.deepEqual(addSession(emptyLog(), elsewhere).sessions[0].sets, elsewhere.sets);
});

// The Push day corrected on 2026-12-07: a press weight, two crossover weights
// the steps could not make, and the skull-crusher slot now push-ups.
const PUSH_CORRECTED_AT = 1796688786302;
const skipped = (exercise, number) => ({ exercise, set: number, lines: [], skipped: true });

function pushAsWas() {
  return session(PUSH_CORRECTED_AT, "push", [
    ...sets("sitting-barbell-overhead-press", [[115, 9], [95, 9], [95, 6], [95, 6]]),
    set("cable-crossover", 1, [[50, 5]]),
    set("cable-crossover", 2, [[35, 6]]),
    set("cable-crossover", 3, [[35, 9]]),
    set("overhead-rope-triceps-extension", 1, [[30, 20]]),
    skipped("dumbbell-skull-crusher", 1),
    skipped("dumbbell-skull-crusher", 2),
    skipped("dumbbell-skull-crusher", 3),
  ]);
}

test("the corrected Push day reads as done, skipped sets moved to the new slot", () => {
  const log = addSession(emptyLog(), pushAsWas());
  assert.deepEqual(linesOf(log), [
    "sitting-barbell-overhead-press 1 95x9", "sitting-barbell-overhead-press 2 95x9", "sitting-barbell-overhead-press 3 95x6", "sitting-barbell-overhead-press 4 95x6",
    "cable-crossover 1 50x5", "cable-crossover 2 30x6", "cable-crossover 3 30x9",
    "overhead-rope-triceps-extension 1 30x20",
    "push-up 1 ", "push-up 2 ", "push-up 3 ",
  ]);
  assert.ok(log.sessions[0].sets.slice(-3).every((s) => s.skipped === true));
  assert.deepEqual(mergeLogs(log, log), log);
});

test("a corrected set edited afterwards keeps the edit", () => {
  const edited = pushAsWas();
  edited.sets[0] = set("sitting-barbell-overhead-press", 1, [[105, 8]]);
  edited.sets[10] = set("push-up", 3, [[0, 15]]);
  const log = addSession(emptyLog(), edited);
  assert.equal(linesOf(log)[0], "sitting-barbell-overhead-press 1 105x8");
  assert.equal(linesOf(log)[10], "push-up 3 0x15");
});
