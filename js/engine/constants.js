// The engine's behaviour settings: everything that is a rule rather than
// workout content. Workout content (exercises, sets, rests, plates, the block)
// lives in data/workouts.json. Retune a number here and every screen follows,
// because history, records, XP and badges are all recomputed from the log.

// Storage keys. The app's fourth key, the workout in progress, is the app's.
export const LOG_KEY = "jon-gym.log";
export const KEY_KEY = "jon-gym.key";
export const BACKUP_KEY = "jon-gym.backup";

// Bumped only if the log's shape ever changes.
export const LOG_SCHEMA = 1;

// XP (BRIEF §5): per working set that isn't skipped, per 100 lb of volume, per record.
export const XP_PER_SET = 10;
export const VOLUME_PER_XP = 100;
export const XP_PER_RECORD = 50;

// Levels (R1-9): going from level n to n + 1 costs LEVEL_BASE + LEVEL_STEP × (n − 1) XP.
export const LEVEL_BASE = 500;
export const LEVEL_STEP = 50;
// A ceiling on the level loop, far above anything reachable, so a corrupt
// XP total can never spin.
export const MAX_LEVEL = 1000;

// Titles (R1-9), by the level that earns them. Ids only: the words are app copy.
export const TITLES = [
  { level: 1, title: "starter" },
  { level: 10, title: "regular" },
  { level: 20, title: "grinder" },
  { level: 30, title: "workhorse" },
  { level: 40, title: "iron" },
  { level: 50, title: "steel" },
  { level: 60, title: "titan" },
  { level: 70, title: "machine" },
  { level: 80, title: "monster" },
  { level: 90, title: "legend" },
  { level: 100, title: "hall-of-fame" },
];

// The weekly streak (BRIEF §5): a week with at least STREAK_ADD sessions adds
// a week, STREAK_HOLD holds it, fewer resets it.
export const STREAK_ADD = 5;
export const STREAK_HOLD = 4;

// Badge milestones (BRIEF §5).
export const PLATE_MILESTONES = [135, 185, 225, 275, 315, 365];
export const TOTAL_MILESTONES = [600, 800, 1000];
export const TOTAL_LIFTS = ["barbell-bench-press", "trap-bar-deadlift", "standing-barbell-overhead-press"];
export const WORKOUT_MILESTONES = [10, 50, 100, 250, 500];
export const VOLUME_MILESTONES = [100000, 500000, 1000000, 5000000];
export const STREAK_MILESTONES = [4, 12, 26, 52];
export const RECORD_MILESTONES = [10, 50, 100];

// A block's length when the data file doesn't give one (an older block in the log).
export const DEFAULT_BLOCK_WEEKS = 8;

// The weekly goal when the data file doesn't give one.
export const DEFAULT_WEEKLY_GOAL = 5;

// The GitHub backup (R1-11, R1-12).
export const GITHUB_API = "https://api.github.com";
export const GITHUB_API_VERSION = "2026-03-10";
export const LOG_BRANCH = "log";
export const LOG_PATH = "log.json";
export const SAVE_MESSAGE = "Save log";
