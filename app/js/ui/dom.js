// Small helpers for building the screens. Text always goes in as text nodes,
// never as HTML, so nothing from a data file can be read as markup.

import { PROGRESS_STEP } from "../config.js";
import { COPY } from "./copy.js";

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

// el("p", { class: "muted" }, "Rest")
// A null, undefined or false attribute or child is left out, and children
// may come in nested arrays.
export function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === null || value === undefined || value === false) continue;
    if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else node.setAttribute(name, value === true ? "" : value);
  }
  return fill(node, ...children);
}

// Replaces a node's children, by the same rules as el(): nested arrays are
// flattened, and null, undefined and false are left out.
export function fill(node, ...children) {
  node.replaceChildren(...children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

// A drawing made of paths, hidden from assistive technology: every one in the
// app sits beside words that say the same thing.
function svg(className, viewBox, paths) {
  const root = document.createElementNS(SVG_NAMESPACE, "svg");
  root.setAttribute("class", className);
  root.setAttribute("viewBox", viewBox);
  root.setAttribute("aria-hidden", "true");
  for (const attributes of paths) {
    const path = document.createElementNS(SVG_NAMESPACE, "path");
    for (const [name, value] of Object.entries(attributes)) path.setAttribute(name, value);
    root.append(path);
  }
  return root;
}

// Line icons, all drawn on a 24-unit grid in one stroke weight (css: .icon).
const ICON_PATHS = {
  back: ["M15 5l-7 7 7 7"],
  close: ["M6 6l12 12", "M18 6L6 18"],
  pause: ["M9 5v14", "M15 5v14"],
  plan: ["M10 6.5h10", "M10 12h10", "M10 17.5h10", "M4.5 6.5h.01", "M4.5 12h.01", "M4.5 17.5h.01"],
  undo: ["M8 5L4 9l4 4", "M4 9h10a5 5 0 0 1 0 10H9"],
  minus: ["M5 12h14"],
  plus: ["M5 12h14", "M12 5v14"],
  forward: ["M9 5l7 7-7 7"],
};

export const icon = (name) =>
  svg(
    "icon",
    "0 0 24 24",
    ICON_PATHS[name].map((d) => ({ d })),
  );

// A button with words on it. "button-main" makes it the screen's one filled
// red action.
export function button(text, onclick, extraClass = "") {
  return el("button", { class: `button ${extraClass}`.trim(), type: "button", onclick }, text);
}

// A button that shows only an icon still has a name for assistive technology.
export function iconButton(iconName, label, onclick) {
  return el("button", { class: "icon-button", type: "button", "aria-label": label, onclick }, icon(iconName));
}

// A − or + button of a stepper, named for assistive technology.
export function stepButton(iconName, label, onclick, disabled = false) {
  return el("button", { class: "step-button", type: "button", "aria-label": label, onclick, disabled }, icon(iconName));
}

// An id no other element on the page has, for a sheet that may be made twice.
let made = 0;
export const uniqueId = (name) => `${name}-${(made += 1)}`;

// A sheet (a <dialog> opened over a screen) closes on a tap of the dimmed
// screen behind it: a tap that reaches the dialog element itself.
export function closeOnBackdrop(sheet) {
  sheet.addEventListener("click", (event) => {
    if (event.target === sheet) sheet.close();
  });
  return sheet;
}

// A question that asks before something is given up. Staying is the main
// action, where the thumb already rests, so a slip followed by a habitual tap
// gives up nothing.
export function confirmSheet({ question, detail, action, onAction, stay }) {
  const id = uniqueId("question");
  const sheet = el(
    "dialog",
    { class: "sheet", "aria-labelledby": id },
    el("h2", { class: "sheet-title", id, tabindex: "-1", autofocus: true }, question),
    el("p", { class: "sheet-detail" }, detail),
    el(
      "div",
      { class: "sheet-actions" },
      button(action, () => {
        sheet.close();
        onAction();
      }),
      button(stay, () => sheet.close(), "button-main"),
    ),
  );
  return closeOnBackdrop(sheet);
}

// A titled section of a screen, and a figure in a list of them (<dl>).
export const section = (name, ...children) => el("section", { class: "progress-section" }, el("h2", { class: "group-name" }, name), ...children);
export const stat = (label, value, extraClass = "") =>
  el("div", { class: `stat ${extraClass}`.trim() }, el("dt", { class: "muted" }, label), el("dd", { class: "stat-value numbers" }, value));

// The top of an inner screen: one back control, top left.
export function topbar(goBack) {
  return el("header", { class: "topbar" }, iconButton("back", COPY.back, goBack));
}

// A link that fills its row, with an arrow that says it goes somewhere.
export function rowLink(href, ...children) {
  return el("a", { class: "row-link", href }, el("span", { class: "row-words" }, ...children), icon("forward"));
}

// A time that changes, touching the page only when the text does. Each digit
// goes in its own fixed-width cell (css: .digit), so the time never shifts as
// it counts.
export function liveTime(node) {
  let shown = null;
  return (text) => {
    if (text === shown) return;
    shown = text;
    node.replaceChildren(...[...text].map((character) => (/\d/.test(character) ? el("span", { class: "digit" }, character) : character)));
  };
}

// A thin line that fills from the left. It is redrawn only when it has moved
// far enough to see, so the long total-time line is not animating all workout.
export function progressLine(extraClass, step) {
  const fill = el("div", { class: "progress-fill" });
  const line = el("div", { class: `progress ${extraClass}`, "aria-hidden": "true" }, fill);
  let shown = null;
  const set = (fraction) => {
    const steps = Math.round(Math.min(1, Math.max(0, fraction)) / step);
    if (steps === shown) return;
    shown = steps;
    fill.style.transform = `scaleX(${steps * step})`;
  };
  return { line, set };
}

// A line filled once, to a fraction, that does not move after.
export function fixedLine(extraClass, fraction) {
  const { line, set } = progressLine(extraClass, PROGRESS_STEP);
  set(fraction);
  return line;
}
