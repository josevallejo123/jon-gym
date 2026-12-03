// The Finish screen's payoff: what this session added. Worked out by
// replaying the log without the session and with it, so it always agrees
// with progress() on the log after the session is added.

import { STREAK_ADD } from "./constants.js";
import { addSession, counts, normalize, normalizeSession } from "./log.js";
import { badges, replay } from "./history.js";
import { closedStreak, levelFor, streakAt, titleFor, weeklyGoal } from "./rewards.js";
import { addDays, weekStart } from "./time.js";

// How the streak moved: "up" when this session brought its week to 5; on the
// first session of a week, "held" or "reset" for how last week closed a
// streak that was running; "none" otherwise.
function streakChange(before, after, session) {
  if (!counts(session)) return "none";
  const week = weekStart(session.startedAt);
  const was = before.weeks.get(week) ?? 0;
  if (was < STREAK_ADD && (after.weeks.get(week) ?? 0) >= STREAK_ADD) return "up";
  if (was > 0 || after.firstWeek === null) return "none";
  const running = closedStreak(after.weeks, after.firstWeek, addDays(week, -7));
  const closed = closedStreak(after.weeks, after.firstWeek, week);
  if (running === 0 || closed > running) return "none";
  return closed === running ? "held" : "reset";
}

export function summary(data, logBefore, session, now) {
  const clean = normalize(logBefore);
  const current = normalizeSession(session);
  const without = current ? { ...clean, sessions: clean.sessions.filter((s) => s.id !== current.id) } : clean;
  const withIt = current ? addSession(without, current) : without;
  const before = replay(data, without);
  const after = replay(data, withIt);
  const entry = current ? after.entries.find((e) => e.session.id === current.id) : undefined;

  const levelBefore = levelFor(before.state.xp);
  const levelAfter = levelFor(after.state.xp);
  const at = current ? Math.max(now, current.startedAt) : now;
  const week = weekStart(current ? current.startedAt : now);
  const streak = streakAt(after.streak, at);

  return {
    volume: entry?.volume ?? 0,
    sets: entry?.sets ?? 0,
    xp: entry?.xp ?? 0,
    records: entry ? entry.records.map((r) => ({ ...r })) : [],
    level: {
      before: levelBefore.level,
      after: levelAfter.level,
      title: titleFor(levelAfter.level),
      titleChanged: titleFor(levelBefore.level) !== titleFor(levelAfter.level),
    },
    xpBar: { into: levelAfter.into, needed: levelAfter.needed },
    week: { done: after.weeks.get(week) ?? 0, goal: weeklyGoal(data) },
    streak: { weeks: streak, change: current ? streakChange(before, after, current) : "none" },
    badges: badges(after, streak).filter((b) => b.earnedAt !== null && !before.earned.has(b.id)),
  };
}
