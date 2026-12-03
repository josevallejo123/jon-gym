// XP levels and titles (R1-9), the weekly streak (BRIEF §5) and the badges.
// Titles and badges are ids and numbers; the app's copy turns them into words.

import {
  DEFAULT_BLOCK_WEEKS,
  DEFAULT_WEEKLY_GOAL,
  LEVEL_BASE,
  LEVEL_STEP,
  MAX_LEVEL,
  PLATE_MILESTONES,
  RECORD_MILESTONES,
  STREAK_ADD,
  STREAK_HOLD,
  STREAK_MILESTONES,
  TITLES,
  TOTAL_MILESTONES,
  VOLUME_MILESTONES,
  WORKOUT_MILESTONES,
} from "./constants.js";
import { kindOf } from "./loading.js";
import { addDays, weekStart } from "./time.js";

// --- Levels and titles

export const levelCost = (level) => LEVEL_BASE + LEVEL_STEP * (level - 1);

// The level a total of XP reaches, the XP into it and the XP it needs.
export function levelFor(total) {
  let level = 1;
  let into = Number.isFinite(total) ? Math.max(0, Math.floor(total)) : 0;
  while (level < MAX_LEVEL && into >= levelCost(level)) {
    into -= levelCost(level);
    level += 1;
  }
  return { level, into, needed: levelCost(level) };
}

export function titleFor(level) {
  let title = TITLES[0].title;
  for (const t of TITLES) if (t.level <= level) title = t.title;
  return title;
}

// The next title to earn, or null once the last is held.
export function nextTitle(level) {
  const next = TITLES.find((t) => t.level > level);
  return next ? { level: next.level, title: next.title } : null;
}

// --- The weekly streak

// A finished week: 5 or more sessions adds a week, 4 holds, 3 or fewer resets.
function close(streak, count) {
  if (count >= STREAK_ADD) return streak + 1;
  return count >= STREAK_HOLD ? streak : 0;
}

// The streak after closing every week before `until` (a week's Monday).
// `weeks` maps each week's Monday to its count of sessions, and `first` is
// the first week with a session.
export function closedStreak(weeks, first, until) {
  let streak = 0;
  for (let week = first; week !== null && week < until; week = addDays(week, 7)) {
    streak = close(streak, weeks.get(week) ?? 0);
  }
  return streak;
}

// The streak carried forward through sessions in time order, so a long log
// is walked once rather than week by week for every session.
export const streakTracker = () => ({ week: null, count: 0, closed: 0 });

function advance(tracker, week) {
  if (tracker.week === null) tracker.week = week;
  if (week <= tracker.week) return;
  tracker.closed = close(tracker.closed, tracker.count);
  // A week with no sessions at all between the two resets.
  if (addDays(tracker.week, 7) < week) tracker.closed = 0;
  tracker.week = week;
  tracker.count = 0;
}

export function trackSession(tracker, ms) {
  advance(tracker, weekStart(ms));
  tracker.count += 1;
}

// The streak at `ms`: every finished week, plus this week once it has
// reached 5. An unfinished week below 5 doesn't reset anything yet.
export function streakAt(tracker, ms) {
  const copy = { ...tracker };
  if (copy.week !== null) advance(copy, weekStart(ms));
  return copy.closed + (copy.count >= STREAK_ADD ? 1 : 0);
}

// --- Badges

// The lifts that carry plate milestones: barbell and trap bar main lifts.
export function plateLifts(data) {
  const out = [];
  for (const day of Array.isArray(data?.days) ? data.days : []) {
    for (const block of Array.isArray(day?.blocks) ? day.blocks : []) {
      if (block?.kind === "main" && kindOf(data, block.exercise) === "barbell" && !out.includes(block.exercise)) {
        out.push(block.exercise);
      }
    }
  }
  return out;
}

export function weeklyGoal(data) {
  return Number.isInteger(data?.weeklyGoal) && data.weeklyGoal > 0 ? data.weeklyGoal : DEFAULT_WEEKLY_GOAL;
}

export function blockWeeks(data, blockId) {
  const programme = data?.programme;
  return programme?.id === blockId && Number.isInteger(programme.weeks) && programme.weeks > 0
    ? programme.weeks
    : DEFAULT_BLOCK_WEEKS;
}

// Every badge that can be earned, with how far `measures` has got toward
// each. `measures` holds the running totals: each exercise's bests, the
// big-three total, workouts, volume, streak, records, and the block weeks.
export function badgeDefinitions(data, blockIds) {
  const defs = [];
  const add = (group, exerciseId, value, target, measure) =>
    defs.push({ id: [group, exerciseId, value].filter((p) => p !== null).join(":"), group, exerciseId, value, target, measure });
  for (const lift of plateLifts(data)) {
    for (const m of PLATE_MILESTONES) add("plates", lift, m, m, (s) => s.bests.get(lift)?.weight ?? 0);
  }
  for (const m of TOTAL_MILESTONES) add("total", null, m, m, (s) => s.total);
  for (const m of WORKOUT_MILESTONES) add("workouts", null, m, m, (s) => s.workouts);
  for (const m of VOLUME_MILESTONES) add("volume", null, m, m, (s) => s.volume);
  for (const m of STREAK_MILESTONES) add("streak", null, m, m, (s) => s.streak);
  for (const m of RECORD_MILESTONES) add("records", null, m, m, (s) => s.records);
  for (const id of blockIds) add("block", null, id, blockWeeks(data, id), (s) => s.blockWeek.get(id) ?? 0);
  return defs;
}
