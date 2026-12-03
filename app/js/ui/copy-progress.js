// The words for the tracking around the workouts: Home's summary, Finish,
// Progress, Exercise, Badges and Settings, the backup's states, and the one
// set of celebration lines. The engine returns ids and numbers (titles,
// badges, the backup's details); this file turns them into words.

import { formatNumber } from "../logic/format.js";
import { COPY, plural, poundsText } from "./copy.js";

export const PROGRESS_COPY = {
  next: "Next",
  thisWeek: "This week",
  streak: "Streak",
  level: "Level",
  lifetime: "Lifetime",
  workouts: "Workouts",
  sets: "Sets",
  volume: "Volume",
  records: "Records",
  calendar: "Calendar",
  muscles: "Sets per muscle",
  bodyweight: "Bodyweight",
  noWeighIns: "No weigh-ins yet.",
  exercises: "Exercises",
  notYet: "Not done yet",
  badges: "Badges",
  earned: "Earned",
  toCome: "Next to earn",
  noBadges: "None yet.",
  noWorkout: "No workout",
  sessionChart: "Each session's best",
  e1rmName: "Estimated 1-rep max",
  heaviestName: "Heaviest weight",
  repsChart: "Most reps each session",
  repsAtWeight: "Most reps at each weight",
  recentSessions: "Recent sessions",
  noSessions: "Not logged yet.",
  heaviest: "Heaviest",
  bestE1rm: "Best estimated 1-rep max",
  mostReps: "Most reps",
  time: "Time",
  workingSets: "Working sets",
  xp: "XP gained",
  recordsSet: "Records set",
  badgesEarned: "Badges earned",
  continue: "Continue",
  // Settings
  backup: "Backup",
  keyLabel: "GitHub key",
  keyPlaceholder: "Paste the key here",
  saveKey: "Save key",
  removeKey: "Remove key",
  removeQuestion: "Remove the GitHub key?",
  removeDetail: "The log stays on this phone. Backups stop until a key is pasted again.",
  saveNow: "Save now",
  restore: "Restore from GitHub",
  restored: "Restored. The log on GitHub is merged with this phone's.",
  nothingToRestore: "There is no log on GitHub to restore yet.",
  block: "Block",
  about: "About",
  drawings: "Drawings",
  type: "Type",
  typeCredit: "Big Shoulders Display and Barlow, under the SIL Open Font License.",
  creditsFailed: "The credits did not load. Check the connection, then open Settings again.",
};

// R1-9: a title every 10 levels. The engine names them by id.
const TITLES = {
  starter: "Starter",
  regular: "Regular",
  grinder: "Grinder",
  workhorse: "Workhorse",
  iron: "Iron",
  steel: "Steel",
  titan: "Titan",
  machine: "Machine",
  monster: "Monster",
  legend: "Legend",
  "hall-of-fame": "Hall of fame",
};

// An id this file does not know is shown as itself, with its first letter
// raised, rather than as nothing.
const raised = (id) => String(id).charAt(0).toUpperCase() + String(id).slice(1).replaceAll("-", " ");
export const titleText = (id) => TITLES[id] ?? raised(id);

export const levelText = (level) => `${PROGRESS_COPY.level} ${level}`;
export const nextTitleText = ({ level, title }) => `${titleText(title)} at level ${level}`;
export const xpText = (into, needed) => `${formatNumber(into)} of ${formatNumber(needed)} XP`;
// Under the label "XP gained", so the number stands alone: "+838".
export const xpGainedText = (xp) => `+${formatNumber(xp)}`;
const weekText = ({ done, goal }) => `${done} of ${goal}`;
export const streakText = (weeks) => plural(weeks, "week");
export const volumeText = (pounds) => poundsText(Math.round(pounds));
const setsText = (count) => plural(count, "set");
export const blockText = ({ name, week, weeks }) => `${name} · week ${week} of ${weeks}`;

// About, in Settings: "Jon Gym, version 2026.12.03", and each drawing's
// credit as "<work> by <author>" and "<licence>. <changes>".
export const versionText = (version) => `${COPY.appName}, version ${version}`;
export const creditAuthorText = (author) => ` by ${author}`;
export const creditChangesText = (changes) => `. ${changes}`;
export const blockDoneText = ({ name }) => `${name} is done. Refresh the programme with Claude.`;
export const nextLevelText = (level) => `to level ${level + 1}`;
// "2 of 4 this week".
export const weekThisText = (week) => `${weekText(week)} this week`;
// Sets per muscle, over the weeks the engine counts (this one among them).
export const musclesDetailText = (weeks) => `This week, and the ${weeks - 1} before it`;
export const noMuscleSetsText = (weeks) => `No sets logged in these ${weeks} weeks.`;

const STREAK_CHANGES = {
  up: "One more week.",
  held: "Held this week.",
  reset: "Starts again this week.",
};
export const streakChangeText = (change) => STREAK_CHANGES[change] ?? "";

const RECORD_KINDS = { weight: "heaviest", reps: "most reps at its weight", e1rm: "best estimated max" };
// One set can set several records: "heaviest and best estimated max".
export const recordKindsText = (kinds) => kinds.map((kind) => RECORD_KINDS[kind] ?? raised(kind)).join(" and ");

// Finish's records, one row per lift and set: the engine lists each kind apart.
export function recordRows(records) {
  const rows = [];
  for (const { exerciseId, kind, weight, reps } of records) {
    const same = rows.find((row) => row.exerciseId === exerciseId && row.weight === weight && row.reps === reps);
    if (same) same.kinds.push(kind);
    else rows.push({ exerciseId, kinds: [kind], weight, reps });
  }
  return rows;
}

// ---- Badges ----------------------------------------------------------------

const big = (value) => (value >= 1_000_000 ? `${formatNumber(value / 1_000_000)} million` : formatNumber(value));

// `name` turns an exercise id into its name, for plate badges.
export function badgeText(badge, name) {
  switch (badge.group) {
    case "plates":
      {
      // Only the first letter: "Barbell Romanian deadlift" keeps its capital R.
      const lift = name(badge.exerciseId);
      return `${formatNumber(badge.value)} on the ${lift.charAt(0).toLowerCase()}${lift.slice(1)}`;
    }
    case "total":
      return `${formatNumber(badge.value)} lb total`;
    case "workouts":
      return plural(badge.value, "workout");
    case "volume":
      return `${big(badge.value)} lb lifted`;
    case "streak":
      return `${badge.value}-week streak`;
    case "records":
      return plural(badge.value, "record");
    case "block":
      return `${raised(badge.value)} completed`;
    default:
      return raised(badge.id);
  }
}

// How far along the next badge of a group is.
// How far along a badge is: "3 of 8 weeks", "485 of 600 lb".
const BADGE_UNITS = { block: "week", streak: "week", workouts: "workout", records: "record" };
const POUND_BADGES = ["plates", "total", "volume"];
export function badgeProgressText({ group, progress: { value, target } }) {
  if (BADGE_UNITS[group]) return `${value} of ${plural(target, BADGE_UNITS[group])}`;
  if (POUND_BADGES.includes(group)) return `${big(value)} of ${big(target)} lb`;
  return `${big(value)} of ${big(target)}`;
}
export const earnedCountText = (count) => `${count} earned`;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const dateText = (ms) => {
  const date = new Date(ms);
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
};
export const shortDateText = (ms) => {
  const date = new Date(ms);
  return `${WEEKDAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}`;
};
export const dayMonthText = (ms) => {
  const date = new Date(ms);
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
};
export const earnedText = (ms) => `Earned ${dateText(ms)}`;
export const calendarText = (count, weeks) => `${plural(count, "workout")} in ${weeks} weeks`;
export const muscleWeekText = (muscle, weekStartMs, sets) => `${muscle} · week of ${dayMonthText(weekStartMs)}: ${setsText(sets)}`;
export const muscleRowText = (muscle, sets) => `${muscle}: ${setsText(sets)} this week`;
export const setLineText = (number, lines) => `Set ${number}: ${lines}`;
export const WEEKDAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
export const monthText = (ms) => MONTHS[new Date(ms).getMonth()];

// ---- Finish's one celebration line -----------------------------------------

// Short, for something real, and in this order: the first that applies is
// the one line shown.
export const CELEBRATIONS = {
  title: (title) => `New title: ${titleText(title)}!`,
  level: (level) => `Level ${level}!`,
  badge: () => "Badge earned!",
  records: (count) => (count === 1 ? "New record!" : `${count} new records!`),
  streak: (weeks) => `Streak: ${plural(weeks, "week")}!`,
  finished: () => "Workout done!",
};

// The line, and whether it is for a reward (and so set in gold) or for
// finishing alone.
export function celebration(summary) {
  const { level, badges, records, streak } = summary;
  if (level.titleChanged) return { text: CELEBRATIONS.title(level.title), reward: true };
  if (level.after > level.before) return { text: CELEBRATIONS.level(level.after), reward: true };
  if (badges.length > 0) return { text: CELEBRATIONS.badge(), reward: true };
  if (records.length > 0) return { text: CELEBRATIONS.records(records.length), reward: true };
  if (streak.change === "up") return { text: CELEBRATIONS.streak(streak.weeks), reward: true };
  return { text: CELEBRATIONS.finished(), reward: false };
}

// ---- The backup ------------------------------------------------------------

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function agoText(savedAt, now) {
  const ago = Math.max(0, now - savedAt);
  if (ago < MINUTE) return "just now";
  if (ago < HOUR) return `${Math.floor(ago / MINUTE)} min ago`;
  if (ago < DAY) return `${Math.floor(ago / HOUR)} h ago`;
  return `on ${dateText(savedAt)}`;
}

// What the engine's `detail` can say (app/js/engine/backup.js). Anything
// else falls back to the state's own words.
const DETAILS = {
  "bad-key": "GitHub turned the key down. It may have expired: make a new one and paste it here.",
  "no-access": "The key cannot write to this repository. Give it Contents read and write on jon-gym only.",
  "no-repository": "The key cannot see the repository. Give it access to jon-gym and paste it again.",
  "missing-branch": "The repository has no log branch. It is made when the app is first published.",
  "not-found": "The log branch was not found on GitHub. It is made when the app is first published.",
  conflict: "The log on GitHub changed at the same time. It will try again next time.",
  "rate-limited": "GitHub asked the app to wait. It will try again later.",
  server: "GitHub was having trouble. It will try again next time.",
  "bad-file": "The log on GitHub is not one this app can read, so nothing was restored.",
};

// A missing log branch: the one failure the next try does not mend.
const NOT_SET_UP = ["missing-branch", "not-found"];
const notSetUp = (status) => status.state === "failed" && NOT_SET_UP.includes(status.detail);

// One line for Home, and a fuller one for Settings.
export function backupLine(status, now) {
  switch (status.state) {
    case "saved":
      return `Saved to GitHub · ${agoText(status.savedAt, now)}`;
    case "saving":
      return "Saving to GitHub";
    case "unsaved":
      return "Not saved to GitHub yet";
    case "offline":
      return "No signal. It saves to GitHub next time";
    case "no-key":
      return "Not backed up. Add your GitHub key in Settings";
    case "refused":
      return "GitHub refused the key. Paste a new one in Settings";
    case "failed":
      if (notSetUp(status)) return "Backup is not set up. See Settings";
      return "The last save to GitHub failed. It tries again next time";
    case "unavailable":
      return "Backup works only from the app's own address";
    // A state this app does not know yet still says something true.
    default:
      return "Backup status unknown";
  }
}

// Settings shows the same line, less the pointer to Settings itself.
const IN_SETTINGS = { "no-key": "Not backed up yet", refused: "GitHub refused the key" };
export function settingsBackupLine(status, now) {
  if (notSetUp(status)) return "Backup is not set up";
  // The detail under it already says what happens next.
  if (status.state === "failed" && DETAILS[status.detail]) return "The last save to GitHub failed";
  return IN_SETTINGS[status.state] ?? backupLine(status, now);
}

export function backupDetail(status) {
  if (status.detail && DETAILS[status.detail]) return DETAILS[status.detail];
  switch (status.state) {
    case "unavailable":
      return "Opened from its GitHub Pages address, the app saves its log to the repository's log branch.";
    case "no-key":
      return "Paste a fine-grained GitHub key with Contents read and write on this repository. It stays on this phone.";
    case "refused":
      return "The key may have expired or lost its access. Make a new one and paste it here. Nothing is lost.";
    default:
      return "The log is kept on this phone, and saved to GitHub after each workout and weigh-in.";
  }
}
