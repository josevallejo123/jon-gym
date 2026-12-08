// Past workouts (asked for 2026-12-07): a set of a workout already logged
// changes, by taps or by a typed weight, and the change is kept; and a weight
// typed during a workout is logged as typed.

import { COPY, button, data, dialog, doneAndSkip, endWorkout, expect, heading, openApp, startDay, test, withHistory } from "./app.mjs";

const weightField = (page) => dialog(page).getByRole("textbox", { name: COPY.weightField });

async function openNewestWorkout(page) {
  await openApp(page, "past");
  await expect(heading(page)).toHaveText(COPY.pastWorkouts);
  await page.locator(".screen .row-link").first().click();
  await expect(page.locator(".set-row").first()).toBeVisible();
}

test("a set of a past workout changes to a typed weight, can be skipped, and stays changed", async ({ page }) => {
  await withHistory(page);
  await openNewestWorkout(page);
  const total = await page.locator(".set-row").count();
  const first = page.locator(".set-row").first();
  const before = await first.locator(".set-row-lines").textContent();

  await first.click();
  await expect(dialog(page)).toBeVisible();
  await expect(weightField(page)).toHaveValue(before.split(" × ")[0]);
  await weightField(page).fill("123.5");
  await button(dialog(page), COPY.save).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(first.locator(".set-row-lines")).toHaveText(`123.5 × ${before.split(" × ")[1]}`);
  await expect(page.locator(".set-row")).toHaveCount(total);

  // Kept on the phone: there after the app is opened again.
  await page.reload();
  await expect(page.locator(".set-row").first().locator(".set-row-lines")).toHaveText(/^123\.5 × /);

  await page.locator(".set-row").first().click();
  await button(dialog(page), COPY.skipSet).click();
  await button(dialog(page), COPY.save).click();
  await expect(page.locator(".set-row").first().locator(".set-row-lines")).toHaveText("Skipped");
  await expect(page.locator(".set-row")).toHaveCount(total);
});

test("a tap on the weight picks the number, so what is typed replaces it", async ({ page }) => {
  await withHistory(page);
  await openNewestWorkout(page);
  await page.locator(".set-row").first().click();
  const field = weightField(page);
  await field.click();
  await expect.poll(() => field.evaluate((node) => node.selectionStart === 0 && node.selectionEnd === node.value.length && node.value.length > 0)).toBe(true);
  await page.keyboard.type("30");
  await expect(field).toHaveValue("30");
  await page.keyboard.press("Enter");
  await expect(field).not.toBeFocused();
  await button(dialog(page), COPY.save).click();
  await expect(page.locator(".set-row").first().locator(".set-row-lines")).toHaveText(/^30 × /);
});

test("a weight that is no step of the equipment can be typed, and − and + go to the steps either side", async ({ page }) => {
  await withHistory(page);
  await openNewestWorkout(page);
  await page.locator(".set-row").first().click();
  await button(dialog(page), COPY.anyWeight).click();
  const steps = (await dialog(page).locator(".chip").allTextContents()).map(Number);
  const [below, above] = [steps[4], steps[5]];
  const between = String(below + 1);
  await weightField(page).fill(between);
  // Typed, the weight is picked among the steps by none of them.
  await expect(dialog(page).locator('.chip[aria-pressed="true"]')).toHaveCount(0);
  await button(dialog(page), COPY.heavier).click();
  await expect(weightField(page)).toHaveValue(String(above));
  await weightField(page).fill(between);
  await button(dialog(page), COPY.lighter).click();
  await expect(weightField(page)).toHaveValue(String(below));
  // Nothing that is not a weight can be saved; left like that, the field goes
  // back to the last weight it had.
  await weightField(page).fill("abc");
  await expect(button(dialog(page), COPY.save)).toBeDisabled();
  await weightField(page).blur();
  await expect(weightField(page)).toHaveValue(String(below));
  await expect(button(dialog(page), COPY.save)).toBeEnabled();
});

test("a weight typed during a workout is logged as typed", async ({ page }) => {
  await withHistory(page);
  await startDay(page, data.days[0].id);
  for (let turn = 0; turn < 10 && !(await button(page, COPY.adjust).count()); turn += 1) await doneAndSkip(page);
  await button(page, COPY.adjust).click();
  await weightField(page).fill("172.5");
  await button(dialog(page), COPY.save).click();
  await expect(page.locator(".countdown")).toBeVisible();
  await endWorkout(page);

  await openNewestWorkout(page);
  await expect(page.locator(".set-row-lines").first()).toHaveText(/^172\.5 × /);
});
