// How times and numbers are written. No DOM and no words: screen copy lives
// in ui/copy.js and ui/copy-progress.js.

const pad = (number) => String(number).padStart(2, "0");

function clockFromSeconds(totalSeconds) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

// Time that has passed: a second shows once it is complete ("0:59" until a
// full minute is up).
export const formatElapsed = (ms) => clockFromSeconds(Math.floor(Math.max(0, ms) / 1000));

// Time that is left: a second shows until it is used up, so a 60-second rest
// opens on "1:00" and reaches "0:00" at the moment it ends.
const countdownSeconds = (ms) => Math.ceil(Math.max(0, ms) / 1000);
export const formatCountdown = (ms) => clockFromSeconds(countdownSeconds(ms));

// 12450 -> "12,450"; 37.5 -> "37.5". Weights come in steps of 2.5 at the
// finest, so one decimal place is all a weight ever needs.
export function formatNumber(value) {
  const rounded = Math.round(value * 10) / 10;
  const [whole, fraction] = String(Math.abs(rounded)).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${rounded < 0 ? "-" : ""}${grouped}${fraction ? `.${fraction}` : ""}`;
}

// A weight typed on the adjust sheet: "52.5" -> 52.5, "52,5" -> 52.5 (a
// keypad set to a comma), to a tenth of a pound as formatNumber() writes it.
// Null for anything that is not a weight from 0 to `max`.
export function parseWeight(text, max) {
  const cleaned = String(text).trim().replace(",", ".");
  if (!/^(\d+\.?\d*|\.\d+)$/.test(cleaned)) return null;
  const weight = Math.round(Number(cleaned) * 10) / 10;
  return weight <= max ? weight : null;
}

// A day in the phone's local time, as the engine writes dates: "2026-12-04".
export function isoDate(ms) {
  const date = new Date(ms);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// "2026-12-04" -> the local midnight that starts it.
export function fromIsoDate(text) {
  const [year, month, day] = text.split("-").map(Number);
  return new Date(year, month - 1, day).getTime();
}
