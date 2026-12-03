// The service worker, run in a stand-in for its own global scope: it answers
// the app's own files from the phone and leaves everything else, above all
// the backup's calls to api.github.com, to the network untouched.

import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";

import { readText } from "./helpers.mjs";

const ORIGIN = "https://someone.github.io";

function loadWorker() {
  const listeners = {};
  const scope = {
    location: new URL(`${ORIGIN}/jon-gym/sw.js`),
    addEventListener: (type, listener) => {
      listeners[type] = listener;
    },
    caches: { open: async () => ({ match: async () => undefined }), keys: async () => [] },
    fetch: async () => new Response("from the network"),
    URL,
    Request,
    Response,
  };
  scope.self = scope;
  vm.runInNewContext(readText("app/sw.js"), scope);
  return listeners;
}

// A fetch event; `answered` says whether the worker took it.
function fetchEvent(url, method = "GET") {
  const event = { request: new Request(url, { method }), answered: false, respondWith: () => (event.answered = true) };
  return event;
}

test("the backup's calls to GitHub are never answered by the worker, whatever the method", () => {
  const { fetch } = loadWorker();
  for (const method of ["GET", "PUT"]) {
    const event = fetchEvent("https://api.github.com/repos/someone/jon-gym/contents/log.json?ref=log", method);
    fetch(event);
    assert.equal(event.answered, false, method);
  }
});

test("any other site is left alone too", () => {
  const { fetch } = loadWorker();
  const event = fetchEvent("https://example.org/anything.js");
  fetch(event);
  assert.equal(event.answered, false);
});

test("the app's own files are answered from the phone", () => {
  const { fetch } = loadWorker();
  const event = fetchEvent(`${ORIGIN}/jon-gym/js/main.js`);
  fetch(event);
  assert.equal(event.answered, true);
});

test("only GET is answered, even at the app's own address", () => {
  const { fetch } = loadWorker();
  const event = fetchEvent(`${ORIGIN}/jon-gym/anything`, "POST");
  fetch(event);
  assert.equal(event.answered, false);
});
