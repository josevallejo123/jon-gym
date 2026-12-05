// The numbers behind the Progress, Exercise and Badges screens, all worked
// out from the log at the moment `now`.

import { bodyweightFor, countingSessions, isLogged, normalize } from "./log.js";
import { kindOf } from "./loading.js";
import { badges, replay } from "./history.js";
import { addSessionToBest, emptyBest } from "./records.js";
import { blockWeeks, levelFor, nextTitle, streakAt, titleFor, weeklyGoal } from "./rewards.js";
import { addDays, dateKey, daysBetween, weekNumber, weekStart } from "./time.js";

const MUSCLE_WEEKS = 9;

// The current block at `now`: its week counts from its first session, week 1
// before there is one, and it's done once its last week is over.
function blockAt(data, result, now) {
  const id = data?.programme?.id ?? null;
  const weeks = blockWeeks(data, id);
  const start = result.blockStart.get(id);
  const week = start === undefined ? 1 : weekNumber(start, now);
  return {
    id,
    name: typeof data?.programme?.name === "string" ? data.programme.name : null,
    week: Math.min(weeks, Math.max(1, week)),
    weeks,
    done: week > weeks,
  };
}

// Working sets per muscle for this week and the 8 before it, this week first.
function weeklyMuscles(data, sessions, now) {
  const thisWeek = weekStart(now);
  const rows = Array.from({ length: MUSCLE_WEEKS }, (_, i) => ({
    weekStart: dateKey(addDays(thisWeek, -7 * i)),
    sets: Object.fromEntries(Object.keys(data?.muscles ?? {}).map((m) => [m, 0])),
  }));
  for (const session of sessions) {
    const row = rows[daysBetween(weekStart(session.startedAt), thisWeek) / 7];
    if (!row) continue;
    for (const set of session.sets) {
      const muscle = data?.exercises?.[set.exercise]?.muscle;
      if (isLogged(set) && typeof muscle === "string") row.sets[muscle] = (row.sets[muscle] ?? 0) + 1;
    }
  }
  return rows;
}

export function progress(data, log, now) {
  const clean = normalize(log);
  const result = replay(data, clean);
  const sessions = countingSessions(clean);
  const level = levelFor(result.state.xp);
  const streak = streakAt(result.streak, now);
  const thisWeek = sessions.filter((s) => weekStart(s.startedAt) === weekStart(now));
  return {
    level: level.level,
    title: titleFor(level.level),
    nextTitle: nextTitle(level.level),
    xp: { total: result.state.xp, into: level.into, needed: level.needed },
    streak: { weeks: streak },
    week: { done: thisWeek.length, goal: weeklyGoal(data), dayIds: thisWeek.map((s) => s.day) },
    totals: { workouts: result.state.workouts, sets: result.state.sets, volume: result.state.volume, records: result.state.records },
    calendar: sessions.map((s) => ({ date: dateKey(s.startedAt), dayId: s.day })),
    muscles: weeklyMuscles(data, sessions, now),
    bodyweight: clean.weighIns.map((w) => ({ at: w.at, pounds: w.pounds })),
    block: blockAt(data, result, now),
    exercises: Object.keys(data?.exercises ?? {}).map((id) => {
      const top = result.state.bests.get(id)?.top;
      return { id, best: top ? { ...top } : null, lastAt: result.lastAt.get(id) ?? null };
    }),
    badges: badges(result, streak),
  };
}

export function exercise(data, log, exerciseId) {
  const clean = normalize(log);
  const kind = kindOf(data, exerciseId);
  const all = emptyBest();
  const points = [];
  const sessions = [];
  for (const session of countingSessions(clean)) {
    const sets = session.sets.filter((s) => s.exercise === exerciseId && isLogged(s));
    if (sets.length === 0) continue;
    const bodyweight = bodyweightFor(clean, session);
    const own = emptyBest();
    addSessionToBest(own, kind, session, bodyweight, exerciseId);
    addSessionToBest(all, kind, session, bodyweight, exerciseId);
    if (own.top) points.push({ at: session.startedAt, ...own.top });
    sessions.push({ at: session.startedAt, sets: sets.map((s) => ({ set: s.set, extra: s.extra === true, lines: s.lines.map((l) => ({ weight: l.weight, reps: l.reps })) })) });
  }
  const any = all.repsAt.size > 0;
  return {
    points,
    records: {
      weight: any ? all.weight : null,
      e1rm: any ? all.e1rm : null,
      reps: [...all.repsAt.values()].map((r) => ({ ...r })).sort((a, b) => b.weight - a.weight),
    },
    sessions: sessions.reverse(),
  };
}
