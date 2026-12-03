// Settings with a key in place: the backup's own controls. The engine's
// backup cannot run at a local address, so a held status stands in for it.

import { COPY, PROGRESS_COPY, START_TIME, button, expect, openApp, test, withBackupState, withHistory } from "./app.mjs";

test.use({ serviceWorkers: "block" });

test.beforeEach(async ({ page }) => {
  await withHistory(page);
  await withBackupState(page, { state: "saved", savedAt: START_TIME.getTime() - 3 * 60_000 });
});

// Restore redraws the screen with the merged log, so what it found is said
// on the screen drawn after it, and only there.
test("Restore says what it found, and the note goes once he leaves", async ({ page }) => {
  await openApp(page, "settings");
  const message = page.locator(".settings-message");
  await expect(message).toBeEmpty();
  await button(page, PROGRESS_COPY.restore).click();
  await expect(message).toHaveText(PROGRESS_COPY.nothingToRestore);
  await openApp(page);
  await openApp(page, "settings");
  await expect(page.locator(".settings-message")).toBeEmpty();
});

test("Remove key asks first, and staying is the main action", async ({ page }) => {
  await openApp(page, "settings");
  await button(page, PROGRESS_COPY.removeKey).click();
  const question = page.locator("dialog[open]");
  await expect(question.getByText(PROGRESS_COPY.removeQuestion)).toBeVisible();
  await expect(question.locator(".button-main")).toHaveText(COPY.close);
  await question.locator(".button-main").click();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
});
