// Calendar arithmetic in the phone's local time. Weeks run Monday to Sunday.
// Dates are read from local date fields, never from toISOString() (which is
// UTC), and days are stepped by date fields, never by 24-hour multiples,
// so a daylight-saving change never moves a session into the wrong day.

const pad = (n) => String(n).padStart(2, "0");

export function addDays(ms, days) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
}

// Midnight on the Monday of the week holding `ms`.
export function weekStart(ms) {
  const d = new Date(ms);
  return addDays(ms, -((d.getDay() + 6) % 7));
}

// "2026-12-04", the local date.
export function dateKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Whole calendar days from `from` to `to`, whatever the clocks did between.
export function daysBetween(from, to) {
  const a = new Date(from);
  const b = new Date(to);
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
}

// Which week `ms` falls in, counting from the day of `start` as week 1.
export const weekNumber = (start, ms) => Math.floor(daysBetween(start, ms) / 7) + 1;
