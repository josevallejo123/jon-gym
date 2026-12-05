// The app's addresses, in one place. They live in the URL's hash, so the app
// works from whatever folder it is served from.
//
//   #/                     Home
//   #/days                 Days
//   #/day/<day>            Day
//   #/history/<day>        History: each exercise of a day over time
//   #/workout              Player (only while a workout is in progress)
//   #/done                 Finish (only straight after a workout)
//   #/progress             Progress
//   #/exercise/<exercise>  Exercise
//   #/badges               Badges
//   #/settings             Settings

export const HOME = "#/";
export const DAYS = "#/days";
export const WORKOUT = "#/workout";
export const DONE = "#/done";
export const PROGRESS = "#/progress";
export const BADGES = "#/badges";
export const SETTINGS = "#/settings";

export const dayAddress = (dayId) => `#/day/${dayId}`;
export const historyAddress = (dayId) => `#/history/${dayId}`;
export const exerciseAddress = (exerciseId) => `#/exercise/${exerciseId}`;

// "#/day/upper" -> { section: "day", id: "upper" }.
export function readAddress(hash) {
  const [, section = "", id = null] = hash.split("/");
  return { section, id };
}
