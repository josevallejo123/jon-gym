// One pass over the log, oldest session first, that works out everything the
// log implies: each session's volume, sets, records and XP, each exercise's
// bests, the lifetime totals, the weekly counts behind the streak, and when
// each badge was earned. The Finish summary and the Progress screens both
// read from it, so they can never disagree.

import { TOTAL_LIFTS, VOLUME_PER_XP, XP_PER_RECORD, XP_PER_SET } from "./constants.js";
import { bodyweightFor, countingSessions, isLogged } from "./log.js";
import { kindOf } from "./loading.js";
import { addToBest, beats, e1rm, emptyBest, moved } from "./records.js";
import { badgeDefinitions, streakAt, streakTracker, trackSession } from "./rewards.js";
import { weekNumber, weekStart } from "./time.js";

// Which block a session belongs to: the one it names, or the current one.
const blockOf = (data, session) => session.programme ?? data?.programme?.id ?? null;

// `log` must already be normalized.
export function replay(data, log) {
  const sessions = countingSessions(log);
  const lastAt = new Map();
  const weeks = new Map();
  const blockStart = new Map();
  const streak = streakTracker();
  const state = { bests: new Map(), total: 0, workouts: 0, volume: 0, sets: 0, records: 0, xp: 0, streak: 0, blockWeek: new Map() };
  const blockIds = [...new Set([data?.programme?.id, ...sessions.map((s) => blockOf(data, s))].filter((id) => typeof id === "string"))];
  const defs = badgeDefinitions(data, blockIds);
  const earned = new Map();
  const entries = [];

  for (const session of sessions) {
    const bodyweight = bodyweightFor(log, session);
    const found = new Map();
    let volume = 0;
    let sets = 0;
    for (const set of session.sets) {
      if (!isLogged(set)) continue;
      sets += 1;
      const kind = kindOf(data, set.exercise);
      // R1-8: every line counts for volume.
      for (const line of set.lines) volume += moved(kind, line, bodyweight) * line.reps;
      const first = set.lines[0];
      const estimate = e1rm(kind, first, bodyweight);
      if (!state.bests.has(set.exercise)) state.bests.set(set.exercise, emptyBest());
      const best = state.bests.get(set.exercise);
      // One record per exercise and kind per session: the last (best) one.
      for (const record of beats(best, first, estimate, session.startedAt)) {
        found.set(`${set.exercise}|${record}`, { exerciseId: set.exercise, kind: record, weight: first.weight, reps: first.reps });
      }
      addToBest(best, kind, first, estimate, session.startedAt);
      lastAt.set(set.exercise, session.startedAt);
    }
    const records = [...found.values()];
    const xp = XP_PER_SET * sets + Math.floor(volume / VOLUME_PER_XP) + XP_PER_RECORD * records.length;
    entries.push({ session, volume, sets, xp, records });

    const week = weekStart(session.startedAt);
    weeks.set(week, (weeks.get(week) ?? 0) + 1);
    trackSession(streak, session.startedAt);
    const block = blockOf(data, session);
    if (block !== null) {
      if (!blockStart.has(block)) blockStart.set(block, session.startedAt);
      const blockWeek = weekNumber(blockStart.get(block), session.startedAt);
      state.blockWeek.set(block, Math.max(state.blockWeek.get(block) ?? 0, blockWeek));
    }

    state.total = TOTAL_LIFTS.reduce((sum, id) => sum + (state.bests.get(id)?.weight ?? 0), 0);
    state.workouts += 1;
    state.volume += volume;
    state.sets += sets;
    state.records += records.length;
    state.xp += xp;
    state.streak = streakAt(streak, session.startedAt);
    for (const def of defs) {
      if (!earned.has(def.id) && def.measure(state) >= def.target) earned.set(def.id, session.startedAt);
    }
  }

  return {
    entries,
    state,
    defs,
    earned,
    weeks,
    firstWeek: sessions.length ? weekStart(sessions[0].startedAt) : null,
    streak,
    blockStart,
    lastAt,
  };
}

// Every badge, earned or not, with its progress. `streak` is the streak now,
// so an unearned streak badge shows how far the current streak has got. A
// block's progress is the furthest week a session reached in it.
export function badges(result, streak) {
  const measures = { ...result.state, streak };
  return result.defs.map((def) => ({
    id: def.id,
    group: def.group,
    exerciseId: def.exerciseId,
    value: def.value,
    earnedAt: result.earned.get(def.id) ?? null,
    progress: { value: Math.min(def.target, def.measure(measures)), target: def.target },
  }));
}
