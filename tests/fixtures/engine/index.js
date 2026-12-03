// A stand-in for the tracking engine (app/js/engine/index.js), with every
// export the shared spec promises and values of exactly the shapes it
// documents (PROMPTS_jon-gym.md §3.6). The local server serves this file in
// place of js/engine/ when run with --fixtures, so the app is built and tested
// against the contract while the real engine is written elsewhere.
//
// It is real where the app's behaviour depends on it (the log and its store,
// steps and loadings, which day is next) and simple elsewhere: targets are
// canned until an exercise has history, and the numbers on Progress and
// Finish are plain sums. It holds no wording: titles and badges come back as
// ids and numbers, as the real engine's do.

const LOG_KEY = "jon-gym.log";
const KEY_KEY = "jon-gym.key";
const BACKUP_KEY = "jon-gym.backup";

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
const XP_PER_SET = 10;
const XP_PER_RECORD = 50;
const VOLUME_PER_XP = 100;
const TITLES = ["starter", "regular", "grinder", "workhorse", "iron", "steel", "titan", "machine", "monster", "legend", "hall-of-fame"];
const MUSCLE_WEEKS = 9;

// ---- The log ---------------------------------------------------------------

export const emptyLog = () => ({ schema: 1, sessions: [], weighIns: [] });

const isSession = (value) => value && typeof value.id === "string" && Array.isArray(value.sets);
const isWeighIn = (value) => value && Number.isFinite(value.at) && Number.isFinite(value.pounds);

function clean(log) {
  if (!log || typeof log !== "object") return emptyLog();
  return {
    schema: 1,
    sessions: (Array.isArray(log.sessions) ? log.sessions : []).filter(isSession),
    weighIns: (Array.isArray(log.weighIns) ? log.weighIns : []).filter(isWeighIn),
  };
}

export function createLogStore(storage) {
  return {
    load() {
      try {
        return clean(JSON.parse(storage.getItem(LOG_KEY)));
      } catch {
        return emptyLog();
      }
    },
    save(log) {
      try {
        storage.setItem(LOG_KEY, JSON.stringify(log));
      } catch {
        // Storage refused: the log stays in memory for this launch.
      }
    },
  };
}

const byStart = (a, b) => a.startedAt - b.startedAt;

export function addSession(log, session) {
  const base = clean(log);
  return { ...base, sessions: [...base.sessions.filter((s) => s.id !== session.id), session].sort(byStart) };
}

export function addWeighIn(log, weighIn) {
  const base = clean(log);
  return { ...base, weighIns: [...base.weighIns.filter((w) => w.at !== weighIn.at), weighIn].sort((a, b) => a.at - b.at) };
}

export function mergeLogs(a, b) {
  let merged = clean(a);
  for (const session of clean(b).sessions) {
    const mine = merged.sessions.find((s) => s.id === session.id);
    if (!mine || session.sets.length > mine.sets.length) merged = addSession(merged, session);
  }
  for (const weighIn of clean(b).weighIns) merged = addWeighIn(merged, weighIn);
  return merged;
}

// ---- Weights the equipment can make ----------------------------------------

const equipmentOf = (data, exerciseId) => data.equipment[data.exercises[exerciseId]?.equipment] ?? null;

// Every per-side (or per-horn) load from a set of plates, with the plates.
function loads(plates) {
  const found = new Map([[0, []]]);
  for (const { pounds, count } of plates) {
    for (const [sum, used] of [...found]) {
      for (let n = 1; n <= count; n += 1) {
        const next = sum + pounds * n;
        if (!found.has(next)) found.set(next, [...used, ...Array(n).fill(pounds)]);
      }
    }
  }
  for (const used of found.values()) used.sort((x, y) => y - x);
  return found;
}

const halfPlates = (data) => data.plates.map(({ pounds, count }) => ({ pounds, count: Math.floor(count / 2) }));
const ascending = (values) => [...new Set(values)].sort((a, b) => a - b);

export function weightSteps(data, exerciseId) {
  const equipment = equipmentOf(data, exerciseId);
  switch (equipment?.kind) {
    case "barbell":
      return ascending([...loads(halfPlates(data)).keys()].map((side) => equipment.bar + 2 * side));
    case "horn":
      return ascending([...loads(data.plates).keys()]);
    case "pair":
      return ascending([...loads(halfPlates(data)).keys()]);
    case "dumbbell":
      return [...equipment.steps];
    case "bodyweight":
      return [0, ...data.equipment[equipment.added].steps];
    default:
      return [];
  }
}

export function loading(data, exerciseId, weight) {
  const equipment = equipmentOf(data, exerciseId);
  if (!equipment || !weightSteps(data, exerciseId).includes(weight)) return equipment?.kind === "reps" ? { kind: "reps" } : null;
  switch (equipment.kind) {
    case "barbell":
      return { kind: "barbell", perSide: loads(halfPlates(data)).get((weight - equipment.bar) / 2) };
    case "horn":
      return { kind: "horn", plates: loads(data.plates).get(weight) };
    case "pair":
      return { kind: "pair", plates: loads(halfPlates(data)).get(weight) };
    case "dumbbell":
      return { kind: "dumbbell", dial: weight };
    case "bodyweight":
      return { kind: "bodyweight", added: weight };
    default:
      return { kind: "reps" };
  }
}

const roundDown = (data, exerciseId, weight) =>
  weightSteps(data, exerciseId).filter((step) => step <= weight).at(-1) ?? weightSteps(data, exerciseId)[0] ?? 0;

// ---- Today -----------------------------------------------------------------

const counts = (session) => session.sets.some((set) => !set.skipped && set.lines.length > 0);
const countingSessions = (log) => clean(log).sessions.filter(counts);

export function nextDay(data, log) {
  const last = countingSessions(log).at(-1);
  const index = last ? data.days.findIndex((day) => day.id === last.day) : -1;
  return data.days[(index + 1) % data.days.length].id;
}

const slotsOf = (block) => (block.kind === "superset" ? block.slots : [block]);
const setsOf = (block) => (block.kind === "superset" ? block.rounds : block.sets);

function lastTime(log, exerciseId) {
  const session = [...clean(log).sessions].reverse().find((s) => s.sets.some((set) => set.exercise === exerciseId && set.lines.length));
  if (!session) return null;
  const sets = session.sets.filter((set) => set.exercise === exerciseId && set.lines.length).map((set) => ({ ...set.lines[0] }));
  return { at: session.startedAt, sets };
}

// Targets while an exercise has no history: one of each kind the app must
// show, so the fixture days exercise every path. With history, the weight
// holds and each set asks for one more rep, inside the range.
const CANNED = {
  "barbell-bench-press": { weight: 185, change: "up", last: [175, [10, 10]], reps: (lo) => [lo, lo] },
  "lat-pulldown": { weight: 100, change: "down", last: [110, [8, 7]] },
  "cable-crossover": { weight: 35, change: "hold", last: [35, [12, 13]] },
  "swing-arm-lateral-raise": { weight: 25, change: "hold", last: [25, [14, 13]] },
  "barbell-split-squat": { weight: 95, change: "hold", last: [95, [8, 9]] },
  "leg-extension": { weight: 90, change: "up", last: [80, [15, 15]], reps: (lo) => [lo, lo] },
  "seated-leg-curl": { weight: 70, change: "hold", last: [70, [10, 11]] },
  "single-leg-dumbbell-calf-raise": { weight: 25, change: "hold", last: [25, [11, 12]] },
  "pull-up": { weight: 0, change: "hold", last: [0, [7, 8]] },
  "ab-wheel-rollout": { weight: 0, change: "hold", last: [0, [9, 10]] },
  "hanging-knee-raise": { weight: 0, change: "hold", last: [0, [11, 11]] },
};
const CANNED_AT = Date.UTC(2025, 11, 29, 18, 0, 0);

function target(data, log, block, slot) {
  const kind = equipmentOf(data, slot.exercise)?.kind;
  const sets = setsOf(block);
  const [lo, hi] = slot.reps;
  const within = (reps) => Math.min(hi, Math.max(lo, reps));
  const history = lastTime(log, slot.exercise);
  const canned = CANNED[slot.exercise];

  let weight = null;
  let reps = Array(sets).fill(lo);
  let change = "new";
  let last = null;
  if (history) {
    weight = kind === "reps" ? 0 : history.sets[0].weight;
    reps = Array.from({ length: sets }, (_, i) => within((history.sets[i]?.reps ?? lo) + 1));
    change = "hold";
    last = history;
  } else if (canned) {
    weight = canned.weight;
    const [lastWeight, lastReps] = canned.last;
    reps = canned.reps ? canned.reps(lo) : Array.from({ length: sets }, (_, i) => within((lastReps[i] ?? lo) + 1));
    change = canned.change;
    last = { at: CANNED_AT, sets: lastReps.map((r) => ({ weight: lastWeight, reps: r })) };
  }
  if (kind === "reps") weight = 0;

  const scheme = block.kind === "main" ? data.warmups[block.warmup] ?? [] : [];
  const warmups = scheme.map((w) => ({
    weight: weight === null ? null : w.percent === 0 ? 0 : roundDown(data, slot.exercise, (weight * w.percent) / 100),
    reps: w.reps,
  }));
  return { weight, reps, range: [lo, hi], change, last, warmups };
}

export function plan(data, log, dayId) {
  const day = data.days.find((d) => d.id === dayId);
  const targets = {};
  for (const block of day?.blocks ?? []) {
    for (const slot of slotsOf(block)) targets[slot.exercise] = target(data, log, block, slot);
  }
  return targets;
}

// ---- Records ---------------------------------------------------------------

const e1rm = (weight, reps) => weight * (1 + reps / 30);

function firstLines(sessions, exerciseId) {
  return sessions.flatMap((s) => s.sets.filter((set) => set.exercise === exerciseId && !set.skipped && set.lines[0]).map((set) => ({ ...set.lines[0], at: s.startedAt })));
}

export function recordsFor(data, log, session, exerciseId, line) {
  const earlier = firstLines([...clean(log).sessions.filter((s) => s.id !== session.id), session], exerciseId);
  if (earlier.length === 0) return [];
  const kinds = [];
  if (line.weight > Math.max(...earlier.map((l) => l.weight))) kinds.push("weight");
  const atWeight = earlier.filter((l) => l.weight === line.weight);
  if (atWeight.length && line.reps > Math.max(...atWeight.map((l) => l.reps))) kinds.push("reps");
  if (e1rm(line.weight, line.reps) > Math.max(...earlier.map((l) => e1rm(l.weight, l.reps)))) kinds.push("e1rm");
  return kinds;
}

// ---- Numbers ---------------------------------------------------------------

function sessionVolume(data, session) {
  const bodyweight = session.bodyweight ?? 0;
  return session.sets.reduce((sum, set) => {
    const kind = equipmentOf(data, set.exercise)?.kind;
    if (kind === "reps") return sum;
    const extra = kind === "bodyweight" ? bodyweight : 0;
    return sum + set.lines.reduce((s, l) => s + (l.weight + extra) * l.reps, 0);
  }, 0);
}

const workingSets = (session) => session.sets.filter((set) => !set.skipped && set.lines.length).length;

function sessionRecords(data, logBefore, session) {
  const found = [];
  const sofar = { ...session, sets: [] };
  for (const set of session.sets) {
    if (!set.skipped && set.lines[0]) {
      for (const kind of recordsFor(data, logBefore, sofar, set.exercise, set.lines[0])) {
        found.push({ exerciseId: set.exercise, kind, weight: set.lines[0].weight, reps: set.lines[0].reps });
      }
    }
    sofar.sets.push(set);
  }
  return found;
}

function totalXp(data, log) {
  let xp = 0;
  let before = emptyLog();
  for (const session of clean(log).sessions) {
    xp += sessionXp(data, before, session);
    before = addSession(before, session);
  }
  return xp;
}

const sessionXp = (data, logBefore, session) =>
  workingSets(session) * XP_PER_SET +
  Math.floor(sessionVolume(data, session) / VOLUME_PER_XP) +
  sessionRecords(data, logBefore, session).length * XP_PER_RECORD;

const levelCost = (level) => 500 + 50 * (level - 1);

function levelOf(xp) {
  let level = 1;
  let left = xp;
  while (left >= levelCost(level)) {
    left -= levelCost(level);
    level += 1;
  }
  return { level, into: left, needed: levelCost(level) };
}

const titleOf = (level) => TITLES[Math.min(TITLES.length - 1, Math.floor(level / 10))];

function mondayOf(ms) {
  const date = new Date(ms);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return date.getTime();
}

const isoDate = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function weekOf(data, log, now) {
  const start = mondayOf(now);
  const sessions = countingSessions(log).filter((s) => s.startedAt >= start && s.startedAt < start + WEEK_MS);
  return { done: sessions.length, goal: data.weeklyGoal, dayIds: sessions.map((s) => s.day) };
}

function streakOf(data, log, now) {
  const sessions = countingSessions(log);
  if (sessions.length === 0) return 0;
  let weeks = 0;
  for (let start = mondayOf(sessions[0].startedAt); start < mondayOf(now); start += WEEK_MS) {
    const done = sessions.filter((s) => s.startedAt >= start && s.startedAt < start + WEEK_MS).length;
    if (done >= data.weeklyGoal) weeks += 1;
    else if (done <= data.weeklyGoal - 2) weeks = 0;
  }
  return weeks;
}

function best(data, log, exerciseId) {
  const lines = firstLines(clean(log).sessions, exerciseId);
  if (lines.length === 0) return null;
  const top = lines.reduce((a, b) => (e1rm(b.weight, b.reps) > e1rm(a.weight, a.reps) ? b : a));
  return { weight: Math.max(...lines.map((l) => l.weight)), reps: top.reps, e1rm: Math.round(e1rm(top.weight, top.reps)) };
}

// ---- Badges ----------------------------------------------------------------

const MILESTONES = {
  plates: [135, 185, 225, 275, 315, 365],
  total: [600, 800, 1000],
  workouts: [10, 50, 100, 250, 500],
  volume: [100000, 500000, 1000000, 5000000],
  streak: [4, 12, 26, 52],
  records: [10, 50, 100],
};
const TOTAL_LIFTS = ["barbell-bench-press", "trap-bar-deadlift", "standing-barbell-overhead-press"];

function badgesOf(data, log, now) {
  const sessions = countingSessions(log);
  const lastAt = sessions.at(-1)?.startedAt ?? null;
  const volume = sessions.reduce((sum, s) => sum + sessionVolume(data, s), 0);
  let records = 0;
  let before = emptyLog();
  for (const s of sessions) {
    records += sessionRecords(data, before, s).length;
    before = addSession(before, s);
  }
  const barbellMains = data.days
    .flatMap((day) => day.blocks.filter((b) => b.kind === "main").map((b) => b.exercise))
    .filter((id, i, all) => equipmentOf(data, id)?.kind === "barbell" && all.indexOf(id) === i);
  const total = TOTAL_LIFTS.reduce((sum, id) => sum + (best(data, log, id)?.weight ?? 0), 0);

  const badge = (group, exerciseId, value, current) => ({
    id: [group, exerciseId, value].filter((part) => part !== null).join(":"),
    group,
    exerciseId,
    value,
    earnedAt: current >= value ? lastAt ?? now : null,
    progress: { value: Math.min(current, value), target: value },
  });
  return [
    ...barbellMains.flatMap((id) => MILESTONES.plates.map((v) => badge("plates", id, v, best(data, log, id)?.weight ?? 0))),
    ...MILESTONES.total.map((v) => badge("total", null, v, total)),
    ...MILESTONES.workouts.map((v) => badge("workouts", null, v, sessions.length)),
    ...MILESTONES.volume.map((v) => badge("volume", null, v, volume)),
    ...MILESTONES.streak.map((v) => badge("streak", null, v, streakOf(data, log, now))),
    ...MILESTONES.records.map((v) => badge("records", null, v, records)),
    { id: `block:${data.programme.id}`, group: "block", exerciseId: null, value: data.programme.id, earnedAt: null, progress: { value: blockOf(data, log, now).week, target: data.programme.weeks } },
  ];
}

function blockOf(data, log, now) {
  const first = countingSessions(log).find((s) => s.programme === data.programme.id);
  const week = first ? Math.floor((mondayOf(now) - mondayOf(first.startedAt)) / WEEK_MS) + 1 : 1;
  return { id: data.programme.id, name: data.programme.name, week: Math.min(week, data.programme.weeks), weeks: data.programme.weeks, done: week > data.programme.weeks };
}

// ---- After a workout -------------------------------------------------------

export function summary(data, logBefore, session, now) {
  const after = addSession(logBefore, session);
  const xpBefore = totalXp(data, logBefore);
  const xpAfter = totalXp(data, after);
  const levelBefore = levelOf(xpBefore);
  const levelAfter = levelOf(xpAfter);
  const earnedBefore = new Set(badgesOf(data, logBefore, now).filter((b) => b.earnedAt).map((b) => b.id));
  const streakBefore = streakOf(data, logBefore, now);
  const streakAfter = streakOf(data, after, now);
  return {
    volume: sessionVolume(data, session),
    sets: workingSets(session),
    xp: xpAfter - xpBefore,
    records: sessionRecords(data, logBefore, session),
    level: { before: levelBefore.level, after: levelAfter.level, title: titleOf(levelAfter.level), titleChanged: titleOf(levelBefore.level) !== titleOf(levelAfter.level) },
    xpBar: { into: levelAfter.into, needed: levelAfter.needed },
    week: weekOf(data, after, now),
    streak: { weeks: streakAfter, change: streakAfter > streakBefore ? "up" : streakAfter < streakBefore ? "reset" : streakAfter > 0 ? "held" : "none" },
    badges: badgesOf(data, after, now).filter((b) => b.earnedAt && !earnedBefore.has(b.id)),
  };
}

// ---- The Progress screens --------------------------------------------------

export function progress(data, log, now) {
  const sessions = countingSessions(log);
  const xp = totalXp(data, log);
  const { level, into, needed } = levelOf(xp);
  const nextTitleLevel = Math.min(100, (Math.floor(level / 10) + 1) * 10);
  const thisMonday = mondayOf(now);
  const muscles = Array.from({ length: MUSCLE_WEEKS }, (_, back) => {
    const start = thisMonday - back * WEEK_MS;
    const sets = {};
    for (const s of sessions.filter((x) => x.startedAt >= start && x.startedAt < start + WEEK_MS)) {
      for (const set of s.sets.filter((x) => !x.skipped && x.lines.length)) {
        const muscle = data.exercises[set.exercise]?.muscle;
        if (muscle) sets[muscle] = (sets[muscle] ?? 0) + 1;
      }
    }
    return { weekStart: isoDate(start), sets };
  });
  let records = 0;
  let before = emptyLog();
  for (const s of sessions) {
    records += sessionRecords(data, before, s).length;
    before = addSession(before, s);
  }
  return {
    level,
    title: titleOf(level),
    nextTitle: { level: nextTitleLevel, title: titleOf(nextTitleLevel) },
    xp: { total: xp, into, needed },
    streak: { weeks: streakOf(data, log, now) },
    week: weekOf(data, log, now),
    totals: {
      workouts: sessions.length,
      sets: sessions.reduce((sum, s) => sum + workingSets(s), 0),
      volume: sessions.reduce((sum, s) => sum + sessionVolume(data, s), 0),
      records,
    },
    calendar: sessions.map((s) => ({ date: isoDate(s.startedAt), dayId: s.day })),
    muscles,
    bodyweight: clean(log).weighIns.map(({ at, pounds }) => ({ at, pounds })),
    block: blockOf(data, log, now),
    exercises: Object.keys(data.exercises).map((id) => ({
      id,
      best: best(data, log, id),
      lastAt: lastTime(log, id)?.at ?? null,
    })),
    badges: badgesOf(data, log, now),
  };
}

export function exercise(data, log, exerciseId) {
  const sessions = clean(log).sessions.filter((s) => s.sets.some((set) => set.exercise === exerciseId && !set.skipped && set.lines.length));
  const points = sessions.map((s) => {
    const lines = firstLines([s], exerciseId);
    const top = lines.reduce((a, b) => (e1rm(b.weight, b.reps) > e1rm(a.weight, a.reps) ? b : a));
    return { at: s.startedAt, e1rm: Math.round(e1rm(top.weight, top.reps)), weight: top.weight, reps: top.reps };
  });
  const lines = firstLines(sessions, exerciseId);
  const byWeight = new Map();
  for (const l of lines) if ((byWeight.get(l.weight)?.reps ?? -1) < l.reps) byWeight.set(l.weight, { weight: l.weight, reps: l.reps, at: l.at });
  return {
    points,
    records: {
      weight: lines.length ? Math.max(...lines.map((l) => l.weight)) : null,
      e1rm: lines.length ? Math.round(Math.max(...lines.map((l) => e1rm(l.weight, l.reps)))) : null,
      reps: [...byWeight.values()].sort((a, b) => b.weight - a.weight),
    },
    sessions: [...sessions].reverse().map((s) => ({
      at: s.startedAt,
      sets: s.sets.filter((set) => set.exercise === exerciseId && !set.skipped).map((set) => ({ lines: set.lines.map((l) => ({ ...l })) })),
    })),
  };
}

// ---- The GitHub backup -----------------------------------------------------

// Nothing here calls GitHub. The status starts as the real engine's would at
// a local address ("unavailable"), unless a test has put one in the backup's
// own storage key, which lets every state be shown on screen.
export function createBackup({ storage, now }) {
  const clock = typeof now === "function" ? now : () => now;
  const listeners = new Set();
  let status;
  try {
    status = JSON.parse(storage.getItem(BACKUP_KEY));
  } catch {
    status = null;
  }
  status ??= { state: "unavailable", savedAt: null, detail: null };

  const set = (next) => {
    status = next;
    try {
      storage.setItem(BACKUP_KEY, JSON.stringify(status));
    } catch {
      // Refused: the status lives in memory for this launch.
    }
    listeners.forEach((listener) => listener(status));
    return status;
  };
  const canSave = () => !["unavailable", "no-key"].includes(status.state);

  return {
    status: () => status,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async setKey(key) {
      storage.setItem(KEY_KEY, key);
      return set({ state: "saved", savedAt: clock(), detail: null });
    },
    removeKey() {
      storage.removeItem(KEY_KEY);
      set({ state: "no-key", savedAt: status.savedAt, detail: null });
    },
    async save() {
      if (!canSave()) return status;
      return set({ state: "saved", savedAt: clock(), detail: null });
    },
    async restore() {
      if (!canSave()) return null;
      return { schema: 1, sessions: [], weighIns: [{ at: clock(), pounds: 181 }] };
    },
  };
}
