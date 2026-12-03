// The GitHub backup (BRIEF §3, §5; R1-11 to R1-13): the whole log written as
// log.json on the repository's `log` branch through the REST contents API,
// with the key pasted into Settings. Storage, fetch, the page address and the clock
// are all handed in, so tests run against a fake GitHub with no network.
//
// The key is read from storage for each call and goes only into the
// Authorization header. It is never put in a status, a detail, the saved
// backup record or anything thrown.
//
// Every save reads the file on GitHub first and writes the union of it and
// the phone's log, so a new phone with an empty log can never wipe the backup.

import { BACKUP_KEY, GITHUB_API, GITHUB_API_VERSION, KEY_KEY, LOG_BRANCH, LOG_PATH, SAVE_MESSAGE } from "./constants.js";
import { emptyLog, isObject, mergeLogs, normalize, safeStorage } from "./log.js";

const STORED_STATES = ["saved", "unsaved", "offline", "refused", "failed"];

// "<owner>.github.io/<repo>/" → { owner, repo }; null anywhere else.
export function repositoryFrom(location) {
  try {
    const match = /^([a-z0-9-]+)\.github\.io$/.exec(String(location?.hostname ?? "").toLowerCase());
    if (!match || location.protocol !== "https:") return null;
    const first = String(location.pathname ?? "").split("/").filter(Boolean)[0];
    return first ? { owner: match[1], repo: decodeURIComponent(first) } : null;
  } catch {
    return null;
  }
}

// FNV-1a: enough to tell whether the log changed since the last save.
function hashOf(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${text.length}:${hash.toString(16)}`;
}

// log.json: valid JSON with one session or weigh-in per line, compact enough
// to stay under the contents API's 1 MB for years, and readable line by line
// (by Claude, or in the branch's history).
export function serialize(log) {
  const list = (items) => (items.length ? `[\n${items.map((item) => JSON.stringify(item)).join(",\n")}\n]` : "[]");
  return `{\n"schema": ${JSON.stringify(log.schema)},\n"sessions": ${list(log.sessions)},\n"weighIns": ${list(log.weighIns)}\n}\n`;
}

function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function fromBase64(encoded) {
  const binary = atob(String(encoded).replace(/\s/g, ""));
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

// The text of log.json → a log; empty text is an empty log; null when it isn't one.
function parseLog(text) {
  if (text.trim() === "") return emptyLog();
  try {
    const parsed = JSON.parse(text);
    return isObject(parsed) ? normalize(parsed) : null;
  } catch {
    return null;
  }
}

const freshRecord = () => ({ state: "unsaved", detail: null, savedAt: null, hash: null, committer: null, committerChecked: false });

function headerOf(response, name) {
  try {
    return response.headers?.get?.(name) ?? null;
  } catch {
    return null;
  }
}

const messageOf = (response) => String(response.data?.message ?? "").toLowerCase();

// A refused or failed response → the status it leaves.
function failure(response) {
  if (response.offline) return { state: "offline", detail: null };
  const { status } = response;
  if (status === 401) return { state: "refused", detail: "bad-key" };
  if (status === 429 || (status === 403 && (headerOf(response, "x-ratelimit-remaining") === "0" || messageOf(response).includes("rate limit")))) {
    return { state: "failed", detail: "rate-limited" };
  }
  if (status === 403) return { state: "refused", detail: "no-access" };
  if (status === 409) return { state: "failed", detail: "conflict" };
  if (status >= 500) return { state: "failed", detail: "server" };
  return { state: "failed", detail: "unexpected" };
}

const isStale = (response) => response.status === 409 || (response.status === 422 && messageOf(response).includes("sha"));

function readCommitter(saved) {
  const c = saved.committer;
  return c && typeof c.name === "string" && typeof c.email === "string" ? { name: c.name, email: c.email } : null;
}

export function createBackup({ storage, fetch: fetchFn, location, now }) {
  const store = safeStorage(storage);
  const clock = typeof now === "function" ? now : () => (Number.isFinite(now) ? now : null);
  const repository = repositoryFrom(location);
  const listeners = new Set();
  let record = readRecord();
  let busy = false;
  let queue = Promise.resolve();
  // Bumped when the key is set or removed, so a save already under way can't
  // write its record over the new state.
  let generation = 0;

  function readRecord() {
    let saved;
    try {
      saved = JSON.parse(store.get(BACKUP_KEY) ?? "null");
    } catch {
      saved = null;
    }
    if (!isObject(saved)) return freshRecord();
    return {
      // A save cut off by a reload never sticks on "saving".
      state: STORED_STATES.includes(saved.state) ? saved.state : "unsaved",
      detail: typeof saved.detail === "string" ? saved.detail : null,
      savedAt: Number.isFinite(saved.savedAt) ? saved.savedAt : null,
      hash: typeof saved.hash === "string" ? saved.hash : null,
      committer: readCommitter(saved),
      committerChecked: saved.committerChecked === true,
    };
  }

  function update(changes, since = generation) {
    if (since !== generation) return;
    record = { ...record, ...changes };
    store.set(BACKUP_KEY, JSON.stringify(record));
  }

  const settle = (outcome) => update({ state: outcome.state, detail: outcome.detail ?? null });

  function readKey() {
    const key = store.get(KEY_KEY);
    return typeof key === "string" && key.trim() !== "" ? key.trim() : null;
  }

  function status() {
    if (!repository) return { state: "unavailable", savedAt: null, detail: null };
    if (!readKey()) return { state: "no-key", savedAt: record.savedAt, detail: null };
    if (busy) return { state: "saving", savedAt: record.savedAt, detail: null };
    return { state: record.state, savedAt: record.savedAt, detail: record.detail };
  }

  function notify() {
    const current = status();
    for (const listener of [...listeners]) {
      try {
        listener(current);
      } catch {
        // A listener's own error is the listener's business.
      }
    }
  }

  // One call to the API. A network failure comes back as { offline: true }.
  async function call(key, method, path, { body, accept = "application/vnd.github+json" } = {}) {
    const headers = { Accept: accept, Authorization: `Bearer ${key}`, "X-GitHub-Api-Version": GITHUB_API_VERSION };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    let response;
    let text;
    try {
      response = await fetchFn(`${GITHUB_API}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: "no-store",
      });
      text = await response.text();
    } catch {
      return { offline: true };
    }
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      // Not JSON: a raw file, or an error page.
    }
    return { status: response.status, headers: response.headers, text, data };
  }

  const repoPath = () => `/repos/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.repo)}`;
  const filePath = () => `${repoPath()}/contents/${LOG_PATH}`;

  // After a 404 on the file: the branch is missing (explained, never
  // created), or it's there and `ifThere` is the answer, or GitHub can't say.
  async function explain404(key, ifThere) {
    const response = await call(key, "GET", `${repoPath()}/branches/${LOG_BRANCH}`);
    if (response.status === 200) return ifThere;
    if (response.status !== 404) return { error: failure(response) };
    // No branch, or no repository this key can see at all.
    const repo = await call(key, "GET", repoPath());
    if (repo.status === 200) return { error: { state: "failed", detail: "missing-branch" } };
    return { error: repo.status === 404 ? { state: "refused", detail: "no-repository" } : failure(repo) };
  }

  // The file on GitHub: { sha, log } (log is null when the file isn't a log),
  // { sha: null, log: null } when the branch has no file yet, or { error }.
  async function readRemote(key) {
    const ref = `?ref=${encodeURIComponent(LOG_BRANCH)}`;
    const response = await call(key, "GET", `${filePath()}${ref}`, { accept: "application/vnd.github.object+json" });
    if (response.status === 404) return explain404(key, { sha: null, log: null });
    if (response.status !== 200) return { error: failure(response) };
    const { sha, content, encoding, size } = response.data ?? {};
    if (typeof sha !== "string") return { error: { state: "failed", detail: "unexpected" } };
    if (encoding === "base64" && typeof content === "string" && content !== "") {
      try {
        return { sha, log: parseLog(fromBase64(content)) };
      } catch {
        return { sha, log: null };
      }
    }
    if (size === 0) return { sha, log: emptyLog() };
    // Over 1 MB the contents API leaves the content out: read the raw file.
    const raw = await call(key, "GET", `${filePath()}${ref}`, { accept: "application/vnd.github.raw+json" });
    return raw.status === 200 ? { sha, log: parseLog(raw.text) } : { error: failure(raw) };
  }

  // R1-12: commits come from the account's no-reply address, read once. A
  // refused /user call leaves the commit to GitHub's defaults. Returns a
  // failure only for a key GitHub rejects outright.
  async function checkCommitter(key, since) {
    if (record.committerChecked) return null;
    const response = await call(key, "GET", "/user");
    if (response.offline) return null;
    if (response.status === 401) return failure(response);
    // Only a definite answer is kept; a rate limit or a server error is asked again next save.
    const definite = response.status === 200 || response.status === 404 || failure(response).detail === "no-access";
    if (!definite) return null;
    const { id, login } = response.data ?? {};
    const known = response.status === 200 && Number.isInteger(id) && typeof login === "string" && login !== "";
    update({ committerChecked: true, committer: known ? { name: login, email: `${id}+${login}@users.noreply.github.com` } : null }, since);
    return null;
  }

  function write(key, log, sha) {
    const body = { message: SAVE_MESSAGE, content: toBase64(serialize(log)), branch: LOG_BRANCH };
    if (sha) body.sha = sha;
    if (record.committer) {
      body.committer = { ...record.committer };
      body.author = { ...record.committer };
    }
    return call(key, "PUT", filePath(), { body });
  }

  async function runSave(log) {
    const key = readKey();
    if (!repository || !key) return;
    const local = normalize(log);
    const hash = hashOf(JSON.stringify(local));
    if (record.state === "saved" && record.hash === hash) return;

    busy = true;
    notify();
    const since = generation;
    const settle = (outcome) => update({ state: outcome.state, detail: outcome.detail ?? null }, since);
    try {
      const refused = await checkCommitter(key, since);
      if (refused) return settle(refused);
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const remote = await readRemote(key);
        if (remote.error) return settle(remote.error);
        const response = await write(key, remote.log ? mergeLogs(local, remote.log) : local, remote.sha);
        if (response.status === 200 || response.status === 201) {
          return update({ hash, savedAt: clock(), state: "saved", detail: null }, since);
        }
        if (isStale(response) && attempt === 0) continue;
        if (response.status === 404) return settle((await explain404(key, { error: { state: "failed", detail: "not-found" } })).error);
        return settle(failure(response));
      }
    } finally {
      busy = false;
      notify();
    }
  }

  async function runRestore() {
    const key = readKey();
    if (!repository || !key) return null;
    const remote = await readRemote(key);
    const problem = remote.error ?? (remote.sha !== null && remote.log === null ? { state: "failed", detail: "bad-file" } : null);
    if (problem) {
      settle(problem);
      notify();
    }
    // Null only when the log could not be had: the status says why. No file
    // yet on the log branch is a log with nothing in it.
    if (problem) return null;
    return remote.log ?? emptyLog();
  }

  // Saves and restores run one at a time, in the order asked. The queue
  // keeps no result, so a restored log isn't held after it's handed back.
  function enqueue(task) {
    const run = queue.then(task);
    queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  return {
    status,

    subscribe(listener) {
      if (typeof listener !== "function") return () => undefined;
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    setKey(key) {
      return enqueue(async () => {
        const trimmed = typeof key === "string" ? key.trim() : "";
        if (trimmed === "") return status();
        store.set(KEY_KEY, trimmed);
        // R1-11: away from the published address the key is kept, but no call is made.
        if (!repository) return status();
        generation += 1;
        record = { ...freshRecord(), savedAt: record.savedAt };
        update({});
        if (readKey()) {
          const refused = await checkCommitter(trimmed, generation);
          if (refused) settle(refused);
        }
        notify();
        return status();
      });
    },

    removeKey() {
      generation += 1;
      store.remove(KEY_KEY);
      store.remove(BACKUP_KEY);
      record = freshRecord();
      notify();
    },

    save(log) {
      return enqueue(async () => {
        await runSave(log);
        return status();
      });
    },

    restore() {
      return enqueue(runRestore);
    },
  };
}
