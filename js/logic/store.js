// The workout in progress, kept on the phone. It is the one thing the app
// stores itself; the log, the key and the backup's status are the engine's
// (js/engine/). `storage` is anything shaped like localStorage, so tests pass
// a plain in-memory one.

import { STORAGE_KEYS } from "../config.js";

// Storage can refuse to read or write (private browsing, a full disk). The
// app then carries on with what it holds in memory for this launch: losing
// the save is better than losing the workout on screen.
function guardedStorage(storage) {
  return {
    getItem(key) {
      try {
        return storage.getItem(key);
      } catch {
        return null;
      }
    },
    setItem(key, value) {
      try {
        storage.setItem(key, value);
      } catch {
        // Refused: the value lives in memory for this launch, as said above.
      }
    },
    removeItem(key) {
      try {
        storage.removeItem(key);
      } catch {
        // Refused: the old value stays, and is checked again when read.
      }
    },
  };
}

export function createStore(storage) {
  const safe = guardedStorage(storage);
  return {
    // Returns whatever was saved, or null. Whether it still fits today's
    // workouts is the session's call (workout.fits).
    loadWorkout() {
      const saved = safe.getItem(STORAGE_KEYS.workout);
      if (saved === null) return null;
      try {
        return JSON.parse(saved);
      } catch {
        // A save that is not JSON cannot be a workout: treat it as absent.
        return null;
      }
    },

    saveWorkout(state) {
      if (state === null) safe.removeItem(STORAGE_KEYS.workout);
      else safe.setItem(STORAGE_KEYS.workout, JSON.stringify(state));
    },
  };
}
