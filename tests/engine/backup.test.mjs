import test from "node:test";
import assert from "node:assert/strict";
import { addSession, createBackup, emptyLog, mergeLogs } from "../../app/js/engine/index.js";
import { DAY, KEY, LOCATION, MONDAY, OWNER, fakeGitHub, memoryStorage, refusingStorage, session, set, logOf } from "./helpers.mjs";

const NOW = MONDAY + 2 * 60 * 60 * 1000;
const LOG = logOf(session(MONDAY));

function setup({ key = KEY, location = LOCATION, gh = fakeGitHub(), storage = memoryStorage() } = {}) {
  if (key) storage.setItem("jon-gym.key", key);
  let clock = NOW;
  const backup = createBackup({ storage, fetch: gh.fetch, location, now: () => clock });
  return { backup, gh, storage, tick: (ms) => (clock += ms) };
}

const puts = (gh) => gh.calls.filter((c) => c.init.method === "PUT");

test("unavailable anywhere but <owner>.github.io/<repo>/, with no call made", async () => {
  for (const location of [
    { protocol: "http:", hostname: "localhost", pathname: "/jon-gym/" },
    { protocol: "http:", hostname: `${OWNER}.github.io`, pathname: "/jon-gym/" },
    { protocol: "https:", hostname: `${OWNER}.github.io`, pathname: "/" },
    { protocol: "https:", hostname: "example.com", pathname: "/jon-gym/" },
    null,
  ]) {
    const { backup, gh } = setup({ location });
    assert.deepEqual(backup.status(), { state: "unavailable", savedAt: null, detail: null });
    assert.deepEqual(await backup.save(LOG), { state: "unavailable", savedAt: null, detail: null });
    assert.equal(await backup.restore(), null);
    assert.equal((await backup.setKey(KEY)).state, "unavailable");
    assert.equal(gh.calls.length, 0);
  }
});

test("no key: nothing is called and the status says so", async () => {
  const { backup, gh } = setup({ key: null });
  assert.equal(backup.status().state, "no-key");
  assert.equal((await backup.save(LOG)).state, "no-key");
  assert.equal(await backup.restore(), null);
  assert.equal(gh.calls.length, 0);
});

test("setKey stores the key, reads the committer once, and is ready to save", async () => {
  const { backup, gh, storage } = setup({ key: null });
  const status = await backup.setKey(`  ${KEY}\n`);
  assert.deepEqual(status, { state: "unsaved", savedAt: null, detail: null });
  assert.equal(storage.getItem("jon-gym.key"), KEY);
  assert.deepEqual(gh.calls.map((c) => new URL(c.url).pathname), ["/user"]);
  await backup.save(LOG);
  assert.deepEqual(gh.lastPut.committer, { name: OWNER, email: `4242+${OWNER}@users.noreply.github.com` });
  assert.deepEqual(gh.lastPut.author, gh.lastPut.committer);
  assert.equal(gh.calls.filter((c) => new URL(c.url).pathname === "/user").length, 1);
});

test("a key GitHub rejects is refused, and says nothing about the key", async () => {
  const gh = fakeGitHub();
  gh.badKey = true;
  const { backup } = setup({ key: null, gh });
  assert.deepEqual(await backup.setKey(KEY), { state: "refused", savedAt: null, detail: "bad-key" });
});

test("save writes the whole log as log.json on the log branch", async () => {
  const { backup, gh } = setup();
  const status = await backup.save(LOG);
  assert.deepEqual(status, { state: "saved", savedAt: NOW, detail: null });
  const put = puts(gh)[0];
  assert.equal(put.url, `https://api.github.com/repos/${OWNER}/jon-gym/contents/log.json`);
  assert.equal(gh.lastPut.branch, "log");
  assert.equal(gh.lastPut.sha, undefined); // a new file
  assert.equal(typeof gh.lastPut.message, "string");
  assert.deepEqual(gh.remoteLog(), LOG);
  assert.ok(gh.file.text.endsWith("\n"));
  assert.equal(put.init.headers.Authorization, `Bearer ${KEY}`);
  assert.equal(put.init.headers["X-GitHub-Api-Version"], "2026-03-10");
  for (const call of gh.calls) assert.equal(call.init.cache, "no-store");
});

test("save makes no call when the log hasn't changed since the last save, and writes again when it has", async () => {
  const { backup, gh, tick } = setup();
  await backup.save(LOG);
  const before = gh.calls.length;
  assert.equal((await backup.save(structuredClone(LOG))).state, "saved");
  assert.equal(gh.calls.length, before);
  tick(60000);
  const next = addSession(LOG, session(MONDAY + DAY, "lower"));
  assert.deepEqual(await backup.save(next), { state: "saved", savedAt: NOW + 60000, detail: null });
  assert.equal(puts(gh).length, 2);
  assert.equal(gh.lastPut.sha, "sha-1");
  assert.deepEqual(gh.remoteLog(), next);
});

test("a new phone with an empty log never wipes the backup: save merges what's on GitHub", async () => {
  const remote = logOf(session(MONDAY - 7 * DAY, "upper"), session(MONDAY - 6 * DAY, "lower"));
  const gh = fakeGitHub({ file: { sha: "remote-sha", text: JSON.stringify(remote) } });
  const { backup } = setup({ gh });
  await backup.save(emptyLog());
  assert.deepEqual(gh.remoteLog(), remote);
  assert.equal(gh.lastPut.sha, "remote-sha");
  await backup.save(LOG);
  assert.deepEqual(gh.remoteLog(), mergeLogs(remote, LOG));
});

test("a stale sha is retried once, merging what landed meanwhile", async () => {
  const { backup, gh } = setup();
  await backup.save(LOG);
  gh.staleOnce = true;
  const next = addSession(LOG, session(MONDAY + DAY, "lower"));
  assert.equal((await backup.save(next)).state, "saved");
  assert.equal(puts(gh).length, 3);
  assert.deepEqual(gh.remoteLog(), next);
});

test("a sha that stays stale fails as a conflict after one retry", async () => {
  const gh = fakeGitHub();
  gh.putStatus = 409;
  const { backup } = setup({ gh });
  assert.deepEqual(await backup.save(LOG), { state: "failed", savedAt: null, detail: "conflict" });
  assert.equal(puts(gh).length, 2);
});

test("an expired or revoked key is refused; a key without write access too", async () => {
  const gh = fakeGitHub();
  const { backup } = setup({ gh });
  await backup.save(LOG);
  gh.badKey = true;
  const refused = await backup.save(addSession(LOG, session(MONDAY + DAY, "lower")));
  assert.deepEqual(refused, { state: "refused", savedAt: NOW, detail: "bad-key" });
  const gh2 = fakeGitHub();
  gh2.noPermission = true;
  assert.deepEqual(await setup({ gh: gh2 }).backup.save(LOG), { state: "refused", savedAt: null, detail: "no-access" });
});

test("a rate limit fails with its own detail", async () => {
  const gh = fakeGitHub();
  const { backup } = setup({ gh });
  await backup.setKey(KEY);
  gh.rateLimited = true;
  assert.deepEqual(await backup.save(LOG), { state: "failed", savedAt: null, detail: "rate-limited" });
});

test("offline: the log stays on the phone and the next save tries again", async () => {
  const gh = fakeGitHub();
  gh.offline = true;
  const { backup } = setup({ gh });
  assert.deepEqual(await backup.save(LOG), { state: "offline", savedAt: null, detail: null });
  assert.deepEqual(await backup.save(LOG), { state: "offline", savedAt: null, detail: null });
  gh.offline = false;
  assert.equal((await backup.save(LOG)).state, "saved");
});

test("a missing log branch is explained, never created", async () => {
  const gh = fakeGitHub({ branch: false });
  const { backup } = setup({ gh });
  assert.deepEqual(await backup.save(LOG), { state: "failed", savedAt: null, detail: "missing-branch" });
  assert.equal(puts(gh).length, 0);
  assert.equal(await backup.restore(), null);
  assert.equal(backup.status().detail, "missing-branch");
});

test("commits go without author or committer when GET /user is refused (R1-12)", async () => {
  const gh = fakeGitHub();
  gh.userStatus = 403;
  const { backup } = setup({ gh });
  assert.equal((await backup.save(LOG)).state, "saved");
  assert.equal(gh.lastPut.committer, undefined);
  assert.equal(gh.lastPut.author, undefined);
});

test("a server error on GET /user is asked again next save; a refusal is remembered", async () => {
  const gh = fakeGitHub();
  gh.userStatus = 502;
  const { backup } = setup({ gh });
  await backup.save(LOG);
  assert.equal(gh.lastPut.committer, undefined);
  gh.userStatus = 200;
  await backup.save(addSession(LOG, session(MONDAY + DAY, "lower")));
  assert.deepEqual(gh.lastPut.committer, { name: OWNER, email: `4242+${OWNER}@users.noreply.github.com` });
  const users = (g) => g.calls.filter((c) => new URL(c.url).pathname === "/user").length;
  assert.equal(users(gh), 2);
  const refused = fakeGitHub();
  refused.userStatus = 403;
  const second = setup({ gh: refused });
  await second.backup.save(LOG);
  await second.backup.save(addSession(LOG, session(MONDAY + DAY, "lower")));
  assert.equal(users(refused), 1);
});

test("a repository the key can't see is not called a missing branch", async () => {
  const gh = fakeGitHub();
  gh.repo = false;
  assert.deepEqual(await setup({ gh }).backup.save(LOG), { state: "refused", savedAt: null, detail: "no-repository" });
});

test("on a tie the phone's copy of a session wins", async () => {
  const fixed = session(MONDAY, "upper", [set("barbell-bench-press", 1, [[185, 9]])]);
  const stale = session(MONDAY, "upper", [set("barbell-bench-press", 1, [[185, 8]])]);
  const gh = fakeGitHub({ file: { sha: "s", text: JSON.stringify(logOf(stale)) } });
  await setup({ gh }).backup.save(logOf(fixed));
  assert.deepEqual(gh.remoteLog().sessions[0].sets, fixed.sets);
});

test("removing the key while a save is under way leaves no record behind", async () => {
  const gh = fakeGitHub();
  const { backup, storage } = setup({ gh });
  gh.onPut = () => backup.removeKey();
  await backup.save(LOG);
  assert.equal(storage.getItem("jon-gym.backup"), null);
  assert.deepEqual(backup.status(), { state: "no-key", savedAt: null, detail: null });
});

test("restore reads the log back: an empty log when there is no file yet, null when it cannot be read", async () => {
  const remote = logOf(session(MONDAY - 7 * DAY, "upper"));
  const gh = fakeGitHub({ file: { sha: "s", text: JSON.stringify(remote, null, 2) } });
  assert.deepEqual(await setup({ gh }).backup.restore(), remote);
  assert.deepEqual(await setup({ gh: fakeGitHub() }).backup.restore(), emptyLog());
  // An empty file (as created with the branch) is an empty log.
  assert.deepEqual(await setup({ gh: fakeGitHub({ file: { sha: "s", text: "" } }) }).backup.restore(), emptyLog());
  // A file that isn't a log: null, and the status says so.
  const bad = setup({ gh: fakeGitHub({ file: { sha: "s", text: "{oops" } }) });
  assert.equal(await bad.backup.restore(), null);
  assert.equal(bad.backup.status().detail, "bad-file");
});

test("restore reads a file over 1 MB through the raw media type", async () => {
  const remote = logOf(session(MONDAY - 7 * DAY, "upper"));
  const gh = fakeGitHub({ file: { sha: "s", text: JSON.stringify(remote), large: true } });
  assert.deepEqual(await setup({ gh }).backup.restore(), remote);
  assert.deepEqual(gh.calls.map((c) => c.init.headers.Accept), ["application/vnd.github.object+json", "application/vnd.github.raw+json"]);
});

test("restore then merge: the phone's log and the backup's become one", async () => {
  const remote = logOf(session(MONDAY - 7 * DAY, "upper"));
  const gh = fakeGitHub({ file: { sha: "s", text: JSON.stringify(remote) } });
  const { backup } = setup({ gh });
  const merged = mergeLogs(LOG, await backup.restore());
  assert.deepEqual(merged.sessions.map((s) => s.startedAt), [MONDAY - 7 * DAY, MONDAY]);
});

test("restore offline leaves the status offline and returns null", async () => {
  const gh = fakeGitHub();
  gh.offline = true;
  const { backup } = setup({ gh });
  assert.equal(await backup.restore(), null);
  assert.equal(backup.status().state, "offline");
});

test("subscribers hear saving, then the result; unsubscribe stops it", async () => {
  const { backup } = setup();
  const heard = [];
  const stop = backup.subscribe((s) => heard.push(s.state));
  await backup.save(LOG);
  assert.deepEqual(heard, ["saving", "saved"]);
  stop();
  await backup.save(addSession(LOG, session(MONDAY + DAY)));
  assert.equal(heard.length, 2);
  assert.doesNotThrow(() => backup.subscribe(() => { throw new Error("listener"); }));
});

test("saves asked for at once run one at a time, and an unchanged one makes no call", async () => {
  const { backup, gh } = setup();
  const results = await Promise.all([backup.save(LOG), backup.save(LOG), backup.save(LOG)]);
  assert.ok(results.every((r) => r.state === "saved"));
  assert.equal(puts(gh).length, 1);
});

test("the status survives a reload; a reload mid-save doesn't stick on saving", async () => {
  const storage = memoryStorage();
  const first = setup({ storage });
  await first.backup.save(LOG);
  const again = createBackup({ storage, fetch: first.gh.fetch, location: LOCATION, now: () => NOW });
  assert.deepEqual(again.status(), { state: "saved", savedAt: NOW, detail: null });
  storage.setItem("jon-gym.backup", JSON.stringify({ state: "saving", savedAt: 5 }));
  assert.deepEqual(createBackup({ storage, fetch: first.gh.fetch, location: LOCATION, now: () => NOW }).status(), { state: "unsaved", savedAt: 5, detail: null });
  storage.setItem("jon-gym.backup", "{corrupt");
  assert.equal(createBackup({ storage, fetch: first.gh.fetch, location: LOCATION, now: () => NOW }).status().state, "unsaved");
});

test("removeKey forgets the key and the backup's record", async () => {
  const { backup, storage } = setup();
  await backup.save(LOG);
  backup.removeKey();
  assert.equal(storage.getItem("jon-gym.key"), null);
  assert.equal(storage.getItem("jon-gym.backup"), null);
  assert.deepEqual(backup.status(), { state: "no-key", savedAt: null, detail: null });
});

test("the key never appears in a status, a detail, the stored record or a URL", async () => {
  const scenarios = [
    (gh) => gh,
    (gh) => ((gh.badKey = true), gh),
    (gh) => ((gh.offline = true), gh),
    (gh) => ((gh.putStatus = 500), gh),
    (gh) => ((gh.branch = false), gh),
    (gh) => ((gh.noPermission = true), gh),
  ];
  for (const scenario of scenarios) {
    const gh = scenario(fakeGitHub());
    const { backup, storage } = setup({ gh });
    const seen = [];
    backup.subscribe((s) => seen.push(s));
    seen.push(await backup.setKey(KEY), await backup.save(LOG), backup.status());
    await backup.restore().catch((error) => seen.push(String(error)));
    const visible = JSON.stringify({ seen, record: storage.getItem("jon-gym.backup"), urls: gh.calls.map((c) => c.url), bodies: gh.calls.map((c) => c.init.body ?? "") });
    assert.ok(!visible.includes(KEY), "the key leaked");
    for (const call of gh.calls) {
      const headers = Object.entries(call.init.headers).filter(([name]) => name !== "Authorization");
      assert.ok(!JSON.stringify(headers).includes(KEY));
    }
  }
});

test("a storage that refuses everything never throws", async () => {
  const backup = createBackup({ storage: refusingStorage(), fetch: fakeGitHub().fetch, location: LOCATION, now: () => NOW });
  assert.equal(backup.status().state, "no-key");
  assert.equal((await backup.save(LOG)).state, "no-key");
  assert.equal((await backup.setKey(KEY)).state, "no-key");
  assert.doesNotThrow(() => backup.removeKey());
});
