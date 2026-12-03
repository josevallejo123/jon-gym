// Shared test helpers: the fixture data, sessions built in local time, an
// in-memory storage and a fake GitHub that never touches the network.

import { readFileSync } from "node:fs";
import { addSession, emptyLog } from "../../app/js/engine/index.js";

export const data = JSON.parse(readFileSync(new URL("./fixtures/workouts.json", import.meta.url), "utf8"));

// A local-time timestamp, so tests pass in any timezone.
export const at = (y, m, d, h = 18, min = 0) => new Date(y, m - 1, d, h, min).getTime();

// Monday 2026-12-07, 18:00 local.
export const MONDAY = at(2026, 12, 7);
export const DAY = 24 * 60 * 60 * 1000;

// A day's planned exercises with their set counts, from the fixture.
export function dayPlan(dayId) {
  const day = data.days.find((d) => d.id === dayId);
  const out = [];
  for (const block of day.blocks) {
    if (block.kind === "superset") for (const slot of block.slots) out.push({ exercise: slot.exercise, sets: block.rounds, reps: slot.reps });
    else out.push({ exercise: block.exercise, sets: block.sets, reps: block.reps });
  }
  return out;
}

// One set: `lines` is [[weight, reps], ...].
export const set = (exercise, n, lines, extra = {}) => ({ exercise, set: n, lines: lines.map(([weight, reps]) => ({ weight, reps })), ...extra });

// A session. `sets` defaults to one set of the bench press.
export function session(startedAt, dayId = "upper", sets = [set("barbell-bench-press", 1, [[135, 8]])], extra = {}) {
  return {
    id: String(startedAt),
    day: dayId,
    programme: "block-1",
    startedAt,
    endedAt: startedAt + 60 * 60 * 1000,
    finished: true,
    bodyweight: null,
    sets,
    ...extra,
  };
}

// Sets 1, 2, 3… of one exercise, one `[weight, reps]` first line each.
export function sets(exercise, list) {
  return list.map((line, i) => set(exercise, i + 1, [line]));
}

// A log holding these sessions.
export const logOf = (...list) => list.reduce((log, s) => addSession(log, s), emptyLog());

// The barbell and trap bar main lifts, in the order the days list them.
export const PLATE_LIFTS = [
  "barbell-bench-press", "barbell-bent-over-row", "trap-bar-deadlift", "barbell-split-squat",
  "standing-barbell-overhead-press", "incline-barbell-bench-press", "barbell-romanian-deadlift", "barbell-hip-thrust",
];

export function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

export function refusingStorage() {
  return {
    getItem: () => {
      throw new Error("refused");
    },
    setItem: () => {
      throw new Error("refused");
    },
    removeItem: () => {
      throw new Error("refused");
    },
  };
}

// A made-up key and account: never shaped like a real token, never the real account.
export const KEY = "test-key-not-real-0001";
export const OWNER = "example-owner";
export const LOCATION = { protocol: "https:", hostname: `${OWNER}.github.io`, pathname: "/jon-gym/" };

// A fake of the parts of GitHub's REST API the backup uses.
export function fakeGitHub({ file = null, branch = true, user = { id: 4242, login: OWNER } } = {}) {
  const gh = {
    branch,
    repo: true, // false: the key can't see the repository at all
    file, // { sha, text } or null
    user,
    userStatus: 200,
    offline: false,
    badKey: false,
    rateLimited: false,
    noPermission: false,
    staleOnce: false, // the next PUT gets a 409, as if another write landed first
    putStatus: null, // force a status on PUT
    calls: [],
    onPut: null, // called before each PUT is answered
    shaCount: 0,
  };
  const b64 = (text) => Buffer.from(text, "utf8").toString("base64").replace(/(.{60})/g, "$1\n");
  const reply = (status, body, headers = {}) => ({
    status,
    headers: { get: (name) => headers[name.toLowerCase()] ?? null },
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
  });
  const base = `/repos/${OWNER}/jon-gym`;
  gh.fetch = async (url, init = {}) => {
    gh.calls.push({ url, init });
    if (gh.offline) throw new TypeError("Failed to fetch");
    const parsed = new URL(url);
    if (parsed.origin !== "https://api.github.com") throw new Error(`unexpected origin ${parsed.origin}`);
    if (init.headers?.Authorization !== `Bearer ${KEY}` || gh.badKey) return reply(401, { message: "Bad credentials" });
    if (gh.rateLimited) return reply(403, { message: "API rate limit exceeded" }, { "x-ratelimit-remaining": "0" });
    const method = init.method ?? "GET";
    const path = parsed.pathname;
    if (path === "/user") return gh.userStatus === 200 ? reply(200, gh.user) : reply(gh.userStatus, { message: gh.userStatus >= 500 ? "Server Error" : "Resource not accessible by personal access token" });
    if (path === base) return gh.repo ? reply(200, { name: "jon-gym" }) : reply(404, { message: "Not Found" });
    if (!gh.repo) return reply(404, { message: "Not Found" });
    if (path === `${base}/branches/log`) return gh.branch ? reply(200, { name: "log" }) : reply(404, { message: "Branch not found" });
    if (path === `${base}/contents/log.json`) {
      if (method === "GET") {
        if (!gh.branch) return reply(404, { message: "No commit found for the ref log" });
        if (!gh.file) return reply(404, { message: "Not Found" });
        if (init.headers.Accept === "application/vnd.github.raw+json") return reply(200, gh.file.text);
        const size = Buffer.byteLength(gh.file.text);
        const large = size > 1024 * 1024 || gh.file.large;
        return reply(200, { type: "file", sha: gh.file.sha, size, encoding: large ? "none" : "base64", content: large ? "" : b64(gh.file.text) });
      }
      if (method === "PUT") {
        gh.onPut?.();
        if (gh.noPermission) return reply(403, { message: "Resource not accessible by personal access token" });
        if (gh.putStatus) return reply(gh.putStatus, { message: "Forced" });
        const body = JSON.parse(init.body);
        if (!gh.branch) return reply(404, { message: "Branch log not found" });
        if (gh.staleOnce) {
          gh.staleOnce = false;
          gh.shaCount += 1;
          gh.file = { sha: `sha-${gh.shaCount}`, text: gh.file?.text ?? "" };
          return reply(409, { message: `log.json does not match ${body.sha}` });
        }
        if (gh.file && body.sha !== gh.file.sha) return reply(409, { message: `log.json does not match ${body.sha}` });
        if (!gh.file && body.sha) return reply(422, { message: "sha does not match" });
        gh.shaCount += 1;
        const created = !gh.file;
        gh.file = { sha: `sha-${gh.shaCount}`, text: Buffer.from(body.content, "base64").toString("utf8") };
        gh.lastPut = body;
        return reply(created ? 201 : 200, { content: { sha: gh.file.sha, path: "log.json" } });
      }
    }
    return reply(404, { message: "Not Found" });
  };
  gh.remoteLog = () => JSON.parse(gh.file.text);
  return gh;
}
