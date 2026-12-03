// A workout that opens on a question: with no history, pull-ups come with
// the once-only bodyweight ask, and an exercise calibrating with its weight
// picker. Reopening the app on such a set asks again at once. (The first
// paint of the player happens before it is on the page; a sheet opened then
// threw, and the workout never showed.)

import { COPY, bodyweightAsked, button, data, dialog, expect, forwardUntil, startDay, test, weightsOffered } from "./app.mjs";

test("reopened on a set still calibrating, the weight picker opens at once", async ({ page }) => {
  await startDay(page, data.days[0].id);
  await forwardUntil(page, weightsOffered);
  await page.reload();
  await expect(dialog(page).locator(".chip").first()).toBeVisible();
  await expect(button(page, COPY.pickWeight)).toBeVisible();
});

test("reopened on the bodyweight ask, it asks again at once", async ({ page }) => {
  const day = data.days.find((entry) => JSON.stringify(entry).includes('"pull-up"'));
  await startDay(page, day.id);
  await forwardUntil(page, bodyweightAsked);
  await page.reload();
  await expect(dialog(page).getByText(COPY.bodyweightTitle)).toBeVisible();
});
