// The tracking engine: the only engine module the app imports. Its exports
// are exactly the interface in the build's shared spec (§3.6). Everything is
// pure, with no page access and no clock of its own: time comes in as `now`.
// Nothing throws on a malformed log; bad entries are treated as absent.

export { createLogStore, emptyLog, addSession, addWeighIn, mergeLogs } from "./log.js";
export { weightSteps, loading } from "./loading.js";
export { nextDay, plan } from "./targets.js";
export { recordsFor } from "./records.js";
export { summary } from "./summary.js";
export { progress, exercise } from "./stats.js";
export { createBackup } from "./backup.js";
