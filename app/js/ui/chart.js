// Charts, drawn in plain SVG by the app's own code (no chart library), to the
// rules in docs/quality-bar.md: 2px lines, dots ringed in the page's colour,
// a recessive hairline grid, one axis, a legend only when there are two
// lines, and a readout that follows the finger. Every value is also in a
// table that only assistive technology reads. No words live here: the
// callers pass them in from the copy files.

import { el, fill } from "./dom.js";

const SVG = "http://www.w3.org/2000/svg";

// The drawing's own units. The SVG is drawn at the width of the column
// (about 340 px on a phone), so one unit is about one pixel.
const WIDTH = 340;
const HEIGHT = 172;
const PAD = { top: 12, right: 12, bottom: 26, left: 40 };
const PLOT_WIDTH = WIDTH - PAD.left - PAD.right;
const PLOT_HEIGHT = HEIGHT - PAD.top - PAD.bottom;
// Dots are 8 units across, ringed by 2 more (css: .chart-dot).
const DOT_RADIUS = 4;
// Past this many points, only the picked dot is drawn (css: .is-dense).
const DENSE = 40;

function shape(tag, attributes = {}, text) {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  if (text !== undefined) node.textContent = text;
  return node;
}

// Gridline values: a round step that gives about three gaps and covers the
// data. A single value gets a little room either side. With `whole`, the
// step is never less than one (there is no half a rep).
function niceTicks(low, high, { gaps = 3, whole = false } = {}) {
  if (low === high) {
    const room = Math.max(1, Math.abs(high) * 0.05);
    low = Math.max(0, low - room);
    high += room;
  }
  const raw = (high - low) / gaps;
  const power = 10 ** Math.floor(Math.log10(raw));
  const nice = [1, 2, 2.5, 5, 10].map((multiple) => multiple * power).find((candidate) => candidate >= raw);
  const step = whole ? Math.max(1, Math.round(nice)) : nice;
  const ticks = [];
  for (let value = Math.floor(low / step) * step; value < high + step; value += step) {
    ticks.push(Math.round(value * 100) / 100);
    if (value >= high) break;
  }
  return ticks;
}

// The point nearest a finger, by its x alone: the reader aims at a date,
// never at a 2px line.
const nearest = (xs, target) => xs.reduce((best, x, index) => (Math.abs(x - target) < Math.abs(xs[best] - target) ? index : best), 0);

// Where on the drawing, in its own units, a pointer is.
function drawingX(svg, clientX) {
  const box = svg.getBoundingClientRect();
  return ((clientX - box.left) / box.width) * WIDTH;
}

// A short stroke in a series' colour, beside its name in the readout and
// the legend (a line chart's key is a line, not a box).
const key = (index) => el("span", { class: `chart-key series-${index + 1}`, "aria-hidden": "true" });

// A line chart over time. `series` is one or two lines, each
// { name, points: [{ at, value }] }, sharing the same `at`s, oldest first.
// `formatValue` and `formatDate` turn numbers into the words shown.
export function lineChart({ title, series, formatValue, formatDate, formatShortDate = formatDate, whole = false }) {
  const ats = series[0].points.map((point) => point.at);
  const values = series.flatMap((line) => line.points.map((point) => point.value));
  const ticks = niceTicks(Math.min(...values), Math.max(...values), { whole });
  const [low, high] = [ticks[0], ticks.at(-1)];
  const [first, last] = [ats[0], ats.at(-1)];
  const x = (at) => (first === last ? PAD.left + PLOT_WIDTH / 2 : PAD.left + ((at - first) / (last - first)) * PLOT_WIDTH);
  const y = (value) => PAD.top + (1 - (value - low) / (high - low)) * PLOT_HEIGHT;
  const xs = ats.map(x);

  const svg = shape("svg", { class: `chart-plot${ats.length > DENSE ? " is-dense" : ""}`, viewBox: `0 0 ${WIDTH} ${HEIGHT}`, role: "img", "aria-label": title, tabindex: "0" });

  // The grid and its one axis of values, in the muted ink.
  for (const tick of ticks) {
    svg.append(shape("line", { class: "chart-grid", x1: PAD.left, x2: WIDTH - PAD.right, y1: y(tick), y2: y(tick) }));
    svg.append(shape("text", { class: "chart-label", x: PAD.left - 8, y: y(tick), "text-anchor": "end", "dominant-baseline": "middle" }, formatValue(tick)));
  }
  const dateLabels = first === last ? [[first, "middle"]] : [[first, "start"], [last, "end"]];
  for (const [at, anchor] of dateLabels) {
    svg.append(shape("text", { class: "chart-label", x: x(at), y: HEIGHT - 6, "text-anchor": anchor }, formatShortDate(at)));
  }

  const crosshair = shape("line", { class: "chart-crosshair", y1: PAD.top, y2: PAD.top + PLOT_HEIGHT });
  svg.append(crosshair);

  // Each line, then its dots on top. The dots wear a ring of the page's
  // colour, so where the lines cross each dot stays whole.
  const dots = series.map((line, index) => {
    const coordinates = line.points.map((point) => `${x(point.at).toFixed(1)},${y(point.value).toFixed(1)}`);
    if (coordinates.length > 1) svg.append(shape("polyline", { class: `chart-line series-${index + 1}`, points: coordinates.join(" ") }));
    return line.points.map((point) => {
      const dot = shape("circle", { class: `chart-dot series-${index + 1}`, cx: x(point.at), cy: y(point.value), r: DOT_RADIUS });
      svg.append(dot);
      return dot;
    });
  });

  // The readout above the plot: the date, then every line's value at it.
  // Values lead and names follow, the legend's order turned round.
  const date = el("p", { class: "chart-date muted" });
  const readings = el("p", { class: "chart-readings" });
  const readout = el("div", { class: "chart-readout", "aria-live": "polite" }, date, readings);

  let active = null;
  function pick(index) {
    if (index === active) return;
    if (active !== null) dots.forEach((line) => line[active].classList.remove("is-active"));
    active = index;
    dots.forEach((line) => line[index].classList.add("is-active"));
    crosshair.setAttribute("x1", xs[index]);
    crosshair.setAttribute("x2", xs[index]);
    date.textContent = formatDate(ats[index]);
    fill(
      readings,
      series.map((line, seriesIndex) =>
        el("span", { class: "chart-reading" }, series.length > 1 && key(seriesIndex), el("strong", { class: "numbers chart-value" }, formatValue(line.points[index].value)), series.length > 1 && el("span", { class: "muted" }, line.name)),
      ),
    );
  }

  const follow = (event) => pick(nearest(xs, drawingX(svg, event.clientX)));
  svg.addEventListener("pointerdown", follow);
  svg.addEventListener("pointermove", follow);
  svg.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    pick(Math.min(ats.length - 1, Math.max(0, active + step)));
  });
  pick(ats.length - 1);

  return el(
    "figure",
    { class: "chart" },
    el("figcaption", { class: "group-name" }, title),
    readout,
    svg,
    series.length > 1 && el("ul", { class: "chart-legend" }, series.map((line, index) => el("li", {}, key(index), line.name))),
    dataTable(title, series, formatValue, formatDate),
  );
}

// The same numbers as a table, for assistive technology.
function dataTable(title, series, formatValue, formatDate) {
  return el(
    "table",
    { class: "visually-hidden" },
    el("caption", {}, title),
    el("tr", {}, el("th", {}), series.map((line) => el("th", { scope: "col" }, line.name))),
    series[0].points.map((point, index) => el("tr", {}, el("th", { scope: "row" }, formatDate(point.at)), series.map((line) => el("td", {}, formatValue(line.points[index].value))))),
  );
}

// A row of small bars, oldest on the left, on a scale shared with the rows
// around it so they can be compared. Touching it picks the nearest bar.
export function sparkBars({ values, max, onPick }) {
  const width = 108;
  const height = 24;
  const slot = width / values.length;
  const svg = shape("svg", { class: "spark", viewBox: `0 0 ${width} ${height}`, "aria-hidden": "true" });
  const bars = values.map((value, index) => {
    const barHeight = max > 0 && value > 0 ? Math.max(2, (value / max) * height) : 0;
    // The bar is 2 units narrower than its slot: the gap between bars.
    const bar = shape("rect", { class: "spark-bar", x: index * slot + 1, y: height - barHeight, width: slot - 2, height: barHeight, rx: 1.5 });
    svg.append(shape("rect", { class: "spark-track", x: index * slot + 1, y: height - 1, width: slot - 2, height: 1 }), bar);
    return bar;
  });
  bars.at(-1).classList.add("is-current");
  // A drag moves across many pixels of the same bar: only a new bar is news.
  let picked = null;
  const follow = (event) => {
    const box = svg.getBoundingClientRect();
    const index = Math.min(values.length - 1, Math.max(0, Math.floor(((event.clientX - box.left) / box.width) * values.length)));
    if (index === picked) return;
    picked = index;
    bars.forEach((bar, barIndex) => bar.classList.toggle("is-active", barIndex === index));
    onPick(index);
  };
  svg.addEventListener("pointerdown", follow);
  svg.addEventListener("pointermove", follow);
  const clear = () => {
    picked = null;
    bars.forEach((bar) => bar.classList.remove("is-active"));
  };
  return { element: svg, clear };
}
