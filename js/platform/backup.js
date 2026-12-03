// The GitHub backup as the app uses it: the engine's createBackup, made once,
// with the log store beside it. The engine does the calls and keeps the key
// and the status; this decides when to save.
//
// It saves after a workout ends, after a weigh-in, when the app opens or
// comes back to the front with changes not yet saved, and with Save now.
// It never saves where it cannot (no key, or not at the app's own address).

const CANNOT_SAVE = ["unavailable", "no-key", "saving"];

export function createAppBackup({ engine, storage, logStore, location, now }) {
  // fetch is handed over as a plain function: called as a property of
  // another object, the browser's own fetch throws.
  const backup = engine.createBackup({ storage, fetch: (...args) => fetch(...args), location, now });

  // A failed save is shown through the status, which the engine sets; the
  // promise itself has nothing more to say.
  const save = () => (CANNOT_SAVE.includes(backup.status().state) ? Promise.resolve(backup.status()) : backup.save(logStore.load()).catch(() => backup.status()));

  return {
    status: () => backup.status(),
    subscribe: (listener) => backup.subscribe(listener),
    setKey: (key) => backup.setKey(key).then(save, () => backup.status()),
    removeKey: () => backup.removeKey(),
    saveNow: save,
    // The engine writes only when the log changed since its last save, so
    // asking when all is saved sends nothing to GitHub. It still reads and
    // hashes the whole log, which is why main.js doesn't ask mid-workout.
    saveIfUnsaved: save,
    // Reads the log on GitHub and merges it with the phone's. True when there
    // was one with something in it, false when there was nothing to restore,
    // and null when the log could not be had (no key, no signal, a refused
    // key, no log branch, a file it cannot read): the status line then says
    // why, and nothing claims the backup is empty.
    async restore() {
      const remote = await backup.restore().catch(() => null);
      if (!remote) return null;
      // The empty log put on the log branch when the app was first published.
      if (remote.sessions.length === 0 && remote.weighIns.length === 0) return false;
      const merged = engine.mergeLogs(logStore.load(), remote);
      logStore.save(merged);
      await save();
      return true;
    },
  };
}
