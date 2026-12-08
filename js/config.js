// Behaviour settings that are not workout content. Everything about the
// workouts themselves (exercises, sets, rep ranges, rests, warm-ups, plates)
// lives in data/workouts.json and nowhere else.

export const DATA_URL = "data/workouts.json";
export const CREDITS_URL = "art/credits.json";
export const VERSION_URL = "version.json";
export const ART_DIR = "art";
export const SERVICE_WORKER_URL = "sw.js";

// The app remembers four things, each under its own key. The engine owns the
// last three (js/engine/); the app reads and writes only the first.
export const STORAGE_KEYS = {
  workout: "jon-gym.workout",
  log: "jon-gym.log",
  key: "jon-gym.key",
  backup: "jon-gym.backup",
};

// Bumped when the saved workout's shape changes, so an old save is dropped
// instead of being misread.
export const STATE_SCHEMA = 2;

// An unfinished workout nobody has touched for this long is dropped. What was
// logged before then is kept.
export const DROP_AFTER_MS = 3 * 60 * 60 * 1000;

// A rest that ended at least this long before the app next looked at the
// clock ended while he was away: he gets a note saying when.
export const AWAY_NOTE_MIN_MS = 3000;

// How often the screen re-reads the clock during a workout. This is not a
// unit of time: every time shown is computed from timestamps.
export const REPAINT_MS = 200;

// A progress line is redrawn only when it has moved by this fraction of its
// length, which is less than a pixel on any phone.
export const PROGRESS_STEP = 0.001;

// Bodyweight: the weigh-in sheet moves in this step, and opens here when
// there has never been a weigh-in.
export const BODYWEIGHT_STEP = 0.5;
export const BODYWEIGHT_START = 180;
export const BODYWEIGHT_MIN = 80;
export const BODYWEIGHT_MAX = 400;

// Reps on the adjust sheet stay inside these.
export const REPS_MIN = 1;
export const REPS_MAX = 50;

// A weight typed on the adjust sheet is taken up to this many pounds.
export const WEIGHT_MAX = 1000;

// A drop line opens at about this share of the line above, rounded down to a
// weight the equipment can make.
export const DROP_SHARE = 0.85;

// How many recent sessions the Exercise screen lists.
export const RECENT_SESSIONS = 6;

// The calendar on Progress shows this many weeks, this week last.
export const CALENDAR_WEEKS = 9;
