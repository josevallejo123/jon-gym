// A weight typed on the adjust sheet (app/js/logic/format.js, parseWeight).
import test from "node:test";
import assert from "node:assert/strict";
import { WEIGHT_MAX } from "../../app/js/config.js";
import { parseWeight } from "../../app/js/logic/format.js";

test("a typed weight is read as pounds, to a tenth", () => {
  assert.equal(parseWeight("30", WEIGHT_MAX), 30);
  assert.equal(parseWeight(" 52.5 ", WEIGHT_MAX), 52.5);
  assert.equal(parseWeight("95.", WEIGHT_MAX), 95);
  assert.equal(parseWeight(".5", WEIGHT_MAX), 0.5);
  assert.equal(parseWeight("0", WEIGHT_MAX), 0);
  assert.equal(parseWeight("37.25", WEIGHT_MAX), 37.3);
});

test("a keypad that writes a comma for the decimal point is read the same", () => {
  assert.equal(parseWeight("52,5", WEIGHT_MAX), 52.5);
});

test("anything that is not a weight up to the most is no weight", () => {
  for (const text of ["", " ", ".", "-5", "5 lb", "1e3", "3.5.5", "5,5,5", "abc"]) assert.equal(parseWeight(text, WEIGHT_MAX), null, text);
  assert.equal(parseWeight(String(WEIGHT_MAX), WEIGHT_MAX), WEIGHT_MAX);
  assert.equal(parseWeight(String(WEIGHT_MAX + 1), WEIGHT_MAX), null);
});
