// Settings: the backup (its status, the key pasted once, Save now and
// Restore), the block, and About with the credits and the version.

import { COPY } from "../copy.js";
import { backupDetail, blockText, creditAuthorText, creditChangesText, PROGRESS_COPY, settingsBackupLine, versionText } from "../copy-progress.js";
import { button, confirmSheet, el, fill, topbar } from "../dom.js";

// Links on About leave the app, so they open outside it and pass nothing on.
const outsideLink = (href, text) => el("a", { class: "text-link", href, target: "_blank", rel: "noopener noreferrer" }, text);

function credit(entry) {
  return el(
    "li",
    { class: "credit" },
    el("p", {}, outsideLink(entry.url, entry.work), creditAuthorText(entry.author)),
    el("p", { class: "credit-detail muted" }, outsideLink(entry.licenceUrl, entry.licence), creditChangesText(entry.changes)),
  );
}

// The states in which a key is in place and the backup can be asked to run.
const KEYED = ["saved", "unsaved", "saving", "offline", "failed"];
const NEEDS_KEY = ["no-key", "refused"];

// `restored` is what a Restore just found (true or false), or null.
export function settingsScreen({ backup, progress, loadAbout, now, restored, onRestore, goBack }) {
  const status = el("section", { class: "settings-section" });
  const message = el("p", { class: "settings-message", role: "status" }, restored === true && PROGRESS_COPY.restored, restored === false && PROGRESS_COPY.nothingToRestore);
  const remove = confirmSheet({
    question: PROGRESS_COPY.removeQuestion,
    detail: PROGRESS_COPY.removeDetail,
    action: PROGRESS_COPY.removeKey,
    onAction: () => backup.removeKey(),
    stay: COPY.close,
  });

  function keyForm() {
    const field = el("input", {
      class: "field",
      type: "password",
      id: "github-key",
      autocomplete: "off",
      autocapitalize: "off",
      spellcheck: "false",
      placeholder: PROGRESS_COPY.keyPlaceholder,
    });
    const saveKey = button(PROGRESS_COPY.saveKey, async () => {
      const key = field.value.trim();
      if (!key) return;
      field.value = "";
      await backup.setKey(key);
    });
    return el("div", { class: "key-form" }, el("label", { class: "field-label", for: "github-key" }, PROGRESS_COPY.keyLabel), field, el("div", { class: "settings-actions" }, saveKey));
  }

  function paint(current) {
    // Nothing to press while a save is already on its way.
    const saveNow = button(PROGRESS_COPY.saveNow, () => backup.saveNow());
    saveNow.disabled = current.state === "saving";
    const parts = [
      el("h2", { class: "group-name" }, PROGRESS_COPY.backup),
      el("p", { class: "backup-status", "data-state": current.state }, settingsBackupLine(current, now())),
      el("p", { class: "muted settings-detail" }, backupDetail(current)),
      NEEDS_KEY.includes(current.state) && keyForm(),
      KEYED.includes(current.state) &&
        el(
          "div",
          { class: "settings-actions" },
          saveNow,
          button(PROGRESS_COPY.restore, onRestore),
          button(PROGRESS_COPY.removeKey, () => remove.showModal()),
        ),
      message,
    ];
    fill(status, parts);
  }

  const about = el("section", { class: "settings-section" }, el("h2", { class: "group-name" }, PROGRESS_COPY.about));
  loadAbout().then(
    ({ credits, version }) =>
      about.append(
        el("p", { class: "about-version" }, versionText(version)),
        el("h3", { class: "about-heading" }, PROGRESS_COPY.drawings),
        el("ul", {}, credits.map(credit)),
        el("h3", { class: "about-heading" }, PROGRESS_COPY.type),
        el("p", { class: "credit" }, PROGRESS_COPY.typeCredit),
      ),
    () => about.append(el("p", { class: "muted" }, PROGRESS_COPY.creditsFailed)),
  );

  paint(backup.status());
  const unsubscribe = backup.subscribe(paint);

  const element = el(
    "main",
    { class: "screen settings" },
    topbar(goBack),
    el("h1", { class: "screen-title" }, COPY.settings),
    status,
    el("section", { class: "settings-section" }, el("h2", { class: "group-name" }, PROGRESS_COPY.block), el("p", {}, blockText(progress.block))),
    about,
    remove,
  );
  return { element, leave: unsubscribe };
}
