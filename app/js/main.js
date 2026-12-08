// Starts the app: loads the workouts, picks up a workout in progress, and
// shows the screen the address asks for (ui/routes.js lists the addresses).

import { CREDITS_URL, DATA_URL, SERVICE_WORKER_URL, VERSION_URL } from "./config.js";
import * as engine from "./engine/index.js";
import { findDay } from "./logic/sequence.js";
import { createSession, latestBodyweight } from "./logic/session.js";
import { createStore } from "./logic/store.js";
import { createAppBackup } from "./platform/backup.js";
import { createUpdater } from "./platform/updates.js";
import { createWakeLock } from "./platform/wake-lock.js";
import { changeScreen } from "./ui/handover.js";
import { DONE, HOME, readAddress, WORKOUT } from "./ui/routes.js";
import { badgesScreen } from "./ui/screens/badges.js";
import { exerciseScreen } from "./ui/screens/exercise.js";
import { failedScreen } from "./ui/screens/failed.js";
import { finishScreen } from "./ui/screens/finish.js";
import { historiesOf, historyScreen } from "./ui/screens/history.js";
import { dayScreen, daysScreen, homeScreen } from "./ui/screens/lists.js";
import { pastWorkoutScreen, pastWorkoutsScreen } from "./ui/screens/past.js";
import { playerScreen } from "./ui/screens/player.js";
import { progressScreen } from "./ui/screens/progress.js";
import { settingsScreen } from "./ui/screens/settings.js";
import { weighInSheet } from "./ui/screens/weigh-in.js";

const app = document.getElementById("app");
const sheets = document.getElementById("sheets");
const now = () => Date.now();

// Reaching for localStorage can itself throw when storage is blocked, so it
// is reached for only on each read and write, where the store and the
// engine each catch what is thrown.
const phoneStorage = {
  getItem: (key) => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
  removeItem: (key) => localStorage.removeItem(key),
};

async function loadJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} did not load (${response.status}).`);
  return response.json();
}

async function loadAbout() {
  const [credits, { version }] = await Promise.all([loadJson(CREDITS_URL), loadJson(VERSION_URL)]);
  return { credits, version };
}

// Whether the player is on show, and what the screen on show needs done
// when it is replaced.
let onPlayer = false;
let leaveScreen = null;

// The log, read from storage once and kept until it is next saved: a long log
// takes a while to parse, and every set, save and screen change reads it.
// It is let go when the app leaves the front, so it never goes stale.
function keptLog(store) {
  let log = null;
  return {
    load: () => (log ??= store.load()),
    save(next) {
      log = null;
      store.save(next);
    },
    forget: () => (log = null),
  };
}

// `enter` runs once the screen is on the page; `leave` as it goes.
function show(name, element, leave = null, enter = null) {
  leaveScreen?.();
  leaveScreen = leave;
  onPlayer = name === "player";
  changeScreen(app, element);
  enter?.();
}

function start(data) {
  const logStore = keptLog(engine.createLogStore(phoneStorage));
  const session = createSession({ data, store: createStore(phoneStorage), logStore, engine, clock: { now } });
  const backup = createAppBackup({ engine, storage: phoneStorage, logStore, location, now });
  const wakeLock = createWakeLock();
  // The workout just finished, while the Finish screen shows it.
  let finished = null;

  const updater =
    "serviceWorker" in navigator
      ? createUpdater({
          workers: navigator.serviceWorker,
          workerUrl: SERVICE_WORKER_URL,
          canInterrupt: () => !session.active && finished === null,
          reload: () => location.reload(),
        })
      : null;

  // Weigh in is a sheet over Home, kept outside the screens so a change of
  // screen never takes it away half-way.
  const weighIn = weighInSheet({
    onSave: (pounds) => {
      logStore.save(engine.addWeighIn(logStore.load(), { at: now(), pounds }));
      backup.saveIfUnsaved();
      route();
    },
  });
  sheets.append(weighIn.element);
  const openWeighIn = () => weighIn.show({ from: latestBodyweight(logStore.load()) });

  // A past workout changed on its own screen: kept on the phone, then saved
  // to GitHub like any other change. Hands back the workout as the log now
  // holds it.
  const keepChanged = (workout) => {
    const next = engine.addSession(logStore.load(), workout);
    logStore.save(next);
    backup.saveIfUnsaved();
    return next.sessions.find((kept) => kept.id === workout.id) ?? workout;
  };

  // How many screens deep he is, kept on each history entry: a screen reached
  // by tapping a link is one deeper than the screen the link was on.
  let depth = -1;

  function noteDepth() {
    if (history.state?.depth === undefined) history.replaceState({ depth: depth + 1 }, "");
    depth = history.state.depth;
  }

  // Moves to an address without leaving the old one behind, so a back swipe
  // never returns to a workout that is over.
  function replace(address) {
    history.replaceState({ depth }, "", address);
    route();
  }

  // The back control steps back through history when the screen before is
  // part of the app, so it and the iOS back swipe always agree. Opened
  // directly (after a reload, say) there is nothing behind, and it goes Home.
  const goBack = () => (depth > 0 ? history.back() : replace(HOME));
  const startDay = (dayId) => session.start(dayId);

  // What the last Restore found, said on the Settings screen drawn after it
  // (the restored log redraws the screen): true, false, or null for no
  // message (none asked for, or GitHub could not be reached: the status says why).
  let restored = null;
  const onRestore = () =>
    backup.restore().then((found) => {
      restored = found;
      route();
    });

  function showPlayer() {
    if (location.hash !== WORKOUT) history.replaceState({ depth }, "", WORKOUT);
    if (onPlayer) return;
    const player = playerScreen({ data, engine, session, wakeLock, loadLog: () => logStore.load() });
    show("player", player.element, player.leave, player.enter);
  }

  function route() {
    noteDepth();
    // A workout in progress owns the screen, whatever the address says.
    if (session.active) {
      showPlayer();
      return;
    }
    const log = logStore.load();
    // Worked out only for the screens that show them.
    const progress = () => engine.progress(data, log, now());
    const nextDayId = () => engine.nextDay(data, log);
    const { section, id } = readAddress(location.hash);
    const day = section === "day" && findDay(data, id);
    const historyDay = section === "history" && findDay(data, id);

    if (location.hash === DONE && finished) {
      show("finish", finishScreen({ data, ...finished, goHome: () => replace(HOME) }), () => (finished = null));
    } else if (day) {
      show("day", dayScreen({ data, day, plan: engine.plan(data, log, day.id), goBack, onStart: startDay }));
    } else if (historyDay) {
      show("history", historyScreen({ data, day: historyDay, histories: historiesOf(engine, data, log, historyDay), goBack }));
    } else if (section === "days") {
      show("days", daysScreen({ data, nextDayId: nextDayId(), goBack }));
    } else if (section === "progress") {
      show("progress", progressScreen({ data, progress: progress(), now: now(), goBack, onWeighIn: openWeighIn }));
    } else if (section === "exercise" && data.exercises[id]) {
      show("exercise", exerciseScreen({ data, exerciseId: id, history: engine.exercise(data, log, id), goBack }));
    } else if (section === "past") {
      const workout = id && log.sessions.find((kept) => kept.id === id);
      show("past", workout ? pastWorkoutScreen({ data, engine, workout, goBack, onSave: keepChanged }) : pastWorkoutsScreen({ data, log, goBack }));
    } else if (section === "badges") {
      show("badges", badgesScreen({ data, progress: progress(), goBack }));
    } else if (section === "settings") {
      const settings = settingsScreen({ backup, progress: progress(), loadAbout, now, restored, onRestore, goBack });
      show("settings", settings.element, settings.leave);
    } else {
      const home = homeScreen({ data, progress: progress(), nextDayId: nextDayId(), backup, now, onStart: startDay, onWeighIn: openWeighIn });
      show("home", home.element, home.leave);
    }
    restored = null;
    // With no workout on screen, a new version that was held back may come in.
    updater?.settle();
  }

  // A workout saved by an earlier launch is picked up before anything listens,
  // so the first screen shown is simply the right one. One dropped after three
  // hours is already in the log by now.
  session.restore();

  session.subscribe((event) => {
    if (event.type === "started") route();
    if (["finished", "ended", "dropped", "weighed-in"].includes(event.type)) backup.saveIfUnsaved();
    if (event.type === "ended" || event.type === "dropped") replace(HOME);
    if (event.type === "finished") {
      finished = { summary: event.summary, elapsedMs: event.elapsedMs };
      replace(DONE);
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") {
      logStore.forget();
      return;
    }
    updater?.check();
    // Mid-workout there is nothing new to save: the workout's end saves.
    if (!session.active) backup.saveIfUnsaved();
  });
  window.addEventListener("hashchange", route);
  // iOS applies :active styles only when something listens for touches.
  document.addEventListener("touchstart", () => {}, { passive: true });

  route();
  backup.saveIfUnsaved();

  // Without a service worker the app still runs; it just needs a connection.
  updater?.start().catch(() => {});
  // Asks the browser not to clear the app's storage under pressure. Where it
  // says no, or cannot be asked, storage behaves as it always did.
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
}

async function boot() {
  let data;
  try {
    data = await loadJson(DATA_URL);
  } catch {
    show("failed", failedScreen({ retry: boot }));
    return;
  }
  start(data);
}

boot();
