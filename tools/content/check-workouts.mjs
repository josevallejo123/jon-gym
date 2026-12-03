// Checks app/data/workouts.json and the drawings in app/art/, then prints the weekly working
// sets per muscle and each workout's on-paper length. Plain Node, no packages. Exits 1 and
// lists every problem if anything is off.
//
//   node tools/content/check-workouts.mjs      (npm run check)

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ART_DIR, CANVAS, DATA_FILE, ICON_FILE, MAP_FILE, ROOT, VIEW_BOX, frameFile } from './drawings.mjs';
import { boundingBox, measureInk, parsePath } from './svg-path.mjs';

// The app's own sum of sets and rests. The on-paper lengths come from it, so they are the
// lengths of the workouts as the app runs them.
const SEQUENCE_FILE = path.join(ROOT, 'app', 'js', 'logic', 'sequence.js');

// The five days, in order (the shared spec fixes their IDs and names).
const DAYS = [
  ['upper', 'Upper'],
  ['lower', 'Lower'],
  ['push', 'Push'],
  ['pull', 'Pull'],
  ['legs', 'Legs'],
];
const TOP_KEYS = ['programme', 'weeklyGoal', 'targetSeconds', 'estimateSecondsPerRep', 'rests', 'warmups', 'plates', 'equipment', 'muscles', 'exercises', 'days'];
const PROGRAMME_KEYS = ['id', 'name', 'weeks'];
const REST_KEYS = ['afterWarmupSeconds', 'supersetSwitchSeconds', 'betweenBlocksSeconds', 'addRestSeconds'];
const EXERCISE_KEYS = ['name', 'equipment', 'muscle', 'frames', 'still'];
// What each kind of equipment carries besides its name and kind.
const EQUIPMENT_KINDS = { barbell: ['bar'], horn: [], pair: [], dumbbell: ['steps'], bodyweight: ['added'], reps: [] };
// A day's blocks: two main lifts, two supersets, then a finisher on some days.
const BLOCK_ORDER = ['main', 'main', 'superset', 'superset'];
const OPTIONAL_LAST = 'finisher';
const BLOCK_KEYS = {
  main: ['kind', 'exercise', 'sets', 'reps', 'restSeconds', 'warmup'],
  finisher: ['kind', 'exercise', 'sets', 'reps', 'restSeconds'],
  superset: ['kind', 'rounds', 'restSeconds', 'slots'],
};
const SLOT_KEYS = ['exercise', 'reps'];
const SLOTS_PER_SUPERSET = 2;
const EACH_VALUES = ['side'];
const CREDIT_KEYS = ['work', 'author', 'url', 'licence', 'licenceUrl', 'changes'];
const ART_FILES = ['app-icon.svg', 'credits.json', 'LICENSE.md'];
const SVG_ATTRIBUTES = ['xmlns', 'viewBox'];
const PATH_ATTRIBUTES = ['fill', 'fill-rule', 'd'];
const ICON_SHARE = 0.6; // the icon stays inside the middle 60% of the square
const MOST_INK = 0.4; // more of the canvas than this filled means a background was painted in
const EDGE_SLACK = 0.5;

const problems = [];
const relative = (file) => path.relative(ROOT, file).replaceAll('\\', '/');
// An ID names a folder of drawings and keys the log, so it is the name with everything but
// letters and digits turned into hyphens: "Swing-arm lateral raise" is "swing-arm-lateral-raise".
const slug = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const isCount = (value) => Number.isInteger(value) && value > 0;
const isPositive = (value) => typeof value === 'number' && Number.isFinite(value) && value > 0;
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

function sameKeys(value, keys, where, optional = []) {
  if (!isObject(value)) {
    problems.push(`${where} must be an object with ${keys.join(', ')}`);
    return false;
  }
  const missing = keys.filter((key) => !(key in value));
  const extra = Object.keys(value).filter((key) => !keys.includes(key) && !optional.includes(key));
  if (missing.length) problems.push(`${where} is missing ${missing.join(', ')}`);
  if (extra.length) problems.push(`${where} has ${extra.join(', ')}, which the data file's shape doesn't include`);
  return missing.length === 0;
}

function readJsonFile(file) {
  if (!fs.existsSync(file)) {
    problems.push(`${relative(file)} is missing`);
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    problems.push(`${relative(file)} is not valid JSON: ${error.message}`);
    return null;
  }
}

// ---- the data file ----

function checkSettings(data) {
  if (sameKeys(data.programme, PROGRAMME_KEYS, '"programme"')) {
    const { id, name, weeks } = data.programme;
    if (!isText(name)) problems.push('"programme.name" must be the name shown in the app');
    if (!isText(id) || slug(id) !== id) problems.push('"programme.id" must be lower case letters, digits and hyphens');
    if (!isCount(weeks)) problems.push('"programme.weeks" must be a whole number above zero');
  }
  if (!isCount(data.weeklyGoal)) problems.push('"weeklyGoal" must be a whole number above zero');
  if (!isCount(data.targetSeconds)) problems.push('"targetSeconds" must be a whole number of seconds above zero');
  if (!isPositive(data.estimateSecondsPerRep)) problems.push('"estimateSecondsPerRep" must be a number above zero');
  if (sameKeys(data.rests, REST_KEYS, '"rests"')) {
    for (const key of REST_KEYS) {
      if (!isCount(data.rests[key])) problems.push(`"rests.${key}" must be a whole number of seconds above zero`);
    }
  }

  if (!isObject(data.warmups) || Object.keys(data.warmups).length === 0) {
    problems.push('"warmups" must be an object of warm-up schemes, keyed by name');
  } else {
    for (const [key, sets] of Object.entries(data.warmups)) {
      if (!Array.isArray(sets) || sets.length === 0) {
        problems.push(`warm-up "${key}" must be a list of sets`);
        continue;
      }
      sets.forEach((set, index) => {
        const where = `warm-up "${key}", set ${index + 1}`;
        if (!sameKeys(set, ['percent', 'reps'], where)) return;
        if (typeof set.percent !== 'number' || set.percent < 0 || set.percent >= 100) {
          problems.push(`${where}: "percent" must be from 0 (bodyweight only) to below 100`);
        }
        if (!isCount(set.reps)) problems.push(`${where}: "reps" must be a whole number above zero`);
      });
    }
  }

  if (!Array.isArray(data.plates) || data.plates.length === 0) {
    problems.push('"plates" must be a list of plates');
  } else {
    data.plates.forEach((plate, index) => {
      const where = `plate ${index + 1}`;
      if (!sameKeys(plate, ['pounds', 'count'], where)) return;
      if (!isPositive(plate.pounds)) problems.push(`${where}: "pounds" must be a number above zero`);
      if (!isCount(plate.count)) problems.push(`${where}: "count" must be a whole number above zero`);
    });
    const sizes = data.plates.map((plate) => plate?.pounds);
    if (new Set(sizes).size !== sizes.length) problems.push('"plates" lists one size twice');
  }

  if (!isObject(data.muscles) || Object.keys(data.muscles).length === 0) {
    problems.push('"muscles" must be an object of muscle names, keyed by ID');
  } else {
    for (const [key, name] of Object.entries(data.muscles)) {
      if (!isText(name)) problems.push(`muscle "${key}" must have the name shown in the app`);
      if (slug(key) !== key) problems.push(`muscle "${key}": the key must be lower case letters, digits and hyphens`);
    }
  }

  if (!isObject(data.equipment) || Object.keys(data.equipment).length === 0) {
    problems.push('"equipment" must be an object keyed by equipment ID');
    return;
  }
  for (const [key, item] of Object.entries(data.equipment)) {
    const where = `equipment "${key}"`;
    if (!isObject(item) || !(item.kind in EQUIPMENT_KINDS)) {
      problems.push(`${where}: "kind" must be one of ${Object.keys(EQUIPMENT_KINDS).join(', ')}`);
      continue;
    }
    if (!sameKeys(item, ['name', 'kind', ...EQUIPMENT_KINDS[item.kind]], where)) continue;
    if (!isText(item.name)) problems.push(`${where}: "name" must be the name shown in the app`);
    if (item.kind === 'barbell' && !isPositive(item.bar)) problems.push(`${where}: "bar" must be the bar's weight in pounds`);
    if (item.kind === 'dumbbell') {
      const { steps } = item;
      if (!Array.isArray(steps) || steps.length === 0 || !steps.every(isPositive)) {
        problems.push(`${where}: "steps" must be a list of weights in pounds`);
      } else if (steps.some((step, index) => index > 0 && step <= steps[index - 1])) {
        problems.push(`${where}: "steps" must go up, each heavier than the one before`);
      }
    }
    if (item.kind === 'bodyweight') {
      const added = data.equipment[item.added];
      if (!added || added.kind !== 'dumbbell') problems.push(`${where}: "added" must name equipment of kind "dumbbell", whose steps are the weights added`);
    }
  }
}

function checkExercises(data) {
  if (!isObject(data.exercises) || Object.keys(data.exercises).length === 0) {
    problems.push('"exercises" must be an object keyed by exercise ID');
    return false;
  }
  for (const [id, exercise] of Object.entries(data.exercises)) {
    const where = `exercise "${id}"`;
    if (!sameKeys(exercise, EXERCISE_KEYS, where)) continue;
    if (!isText(exercise.name)) {
      problems.push(`${where}: "name" must be the name shown in the app`);
    } else if (slug(exercise.name) !== id) {
      problems.push(`${where}: the ID must be the name in lower case with hyphens ("${slug(exercise.name)}")`);
    }
    if (!isObject(data.equipment) || !(exercise.equipment in data.equipment)) {
      problems.push(`${where}: equipment "${exercise.equipment}" is not in "equipment"`);
    }
    if (!isObject(data.muscles) || !(exercise.muscle in data.muscles)) {
      problems.push(`${where}: muscle "${exercise.muscle}" is not in "muscles"`);
    }
    if (exercise.frames !== 2 && exercise.frames !== 3) problems.push(`${where}: "frames" must be 2 or 3`);
    if (!Number.isInteger(exercise.still) || exercise.still < 1 || exercise.still > exercise.frames) {
      problems.push(`${where}: "still" must be a frame number from 1 to ${exercise.frames}`);
    }
  }
  return true;
}

function checkReps(reps, where) {
  if (!Array.isArray(reps) || reps.length !== 2 || !reps.every(isCount)) {
    problems.push(`${where}: "reps" must be a range, [low, high], of whole numbers above zero`);
  } else if (reps[0] > reps[1]) {
    problems.push(`${where}: the rep range's low end (${reps[0]}) is above its high end (${reps[1]})`);
  }
}

// One exercise in a block or a superset slot: defined, not already in the day, reps and "each" sound.
function checkUse(item, where, data, seen, used) {
  if (!(item.exercise in data.exercises)) {
    problems.push(`${where} uses "${item.exercise}", which "exercises" doesn't define`);
  } else if (seen.has(item.exercise)) {
    problems.push(`${where}: "${item.exercise}" appears twice in one day`);
  }
  seen.add(item.exercise);
  used.add(item.exercise);
  checkReps(item.reps, where);
  if ('each' in item && !EACH_VALUES.includes(item.each)) problems.push(`${where}: "each" must be "side"`);
}

function checkDays(data) {
  if (!Array.isArray(data.days) || data.days.length !== DAYS.length) {
    problems.push(`"days" must list exactly ${DAYS.length} days: ${DAYS.map(([, name]) => name).join(', ')}`);
    return false;
  }
  let sound = true;
  const used = new Set();
  data.days.forEach((day, dayIndex) => {
    const [id, name] = DAYS[dayIndex];
    if (!sameKeys(day, ['id', 'name', 'blocks'], `day ${dayIndex + 1}`)) {
      sound = false;
      return;
    }
    if (day.id !== id || day.name !== name) problems.push(`day ${dayIndex + 1} must be "${id}" named "${name}"`);
    const kinds = Array.isArray(day.blocks) ? day.blocks.map((block) => block?.kind) : [];
    const expected = BLOCK_ORDER.join(', ');
    const shapeOk =
      kinds.length >= BLOCK_ORDER.length &&
      kinds.length <= BLOCK_ORDER.length + 1 &&
      BLOCK_ORDER.every((kind, index) => kinds[index] === kind) &&
      (kinds.length === BLOCK_ORDER.length || kinds.at(-1) === OPTIONAL_LAST);
    if (!shapeOk) {
      problems.push(`${name}: the blocks must be ${expected}, then optionally a ${OPTIONAL_LAST}; they are ${kinds.join(', ') || 'missing'}`);
      sound = false;
      return;
    }
    const seen = new Set();
    let mains = 0;
    let supersets = 0;
    day.blocks.forEach((block) => {
      const label =
        block.kind === 'main'
          ? `${name}, ${(mains += 1) === 1 ? 'first' : 'second'} lift`
          : block.kind === 'superset'
            ? `${name}, superset ${(supersets += 1) === 1 ? 'A' : 'B'}`
            : `${name}, finisher`;
      const optional = block.kind === 'superset' ? [] : ['each'];
      if (!sameKeys(block, BLOCK_KEYS[block.kind], label, optional)) {
        sound = false;
        return;
      }
      if (!isCount(block.restSeconds)) problems.push(`${label}: "restSeconds" must be a whole number of seconds above zero`);
      if (block.kind === 'superset') {
        if (!isCount(block.rounds)) problems.push(`${label}: "rounds" must be a whole number above zero`);
        if (!Array.isArray(block.slots) || block.slots.length !== SLOTS_PER_SUPERSET) {
          problems.push(`${label} must have exactly ${SLOTS_PER_SUPERSET} slots`);
          sound = false;
          return;
        }
        block.slots.forEach((slot, index) => {
          const where = `${label}, exercise ${index + 1}`;
          if (sameKeys(slot, SLOT_KEYS, where, ['each'])) checkUse(slot, where, data, seen, used);
          else sound = false;
        });
        return;
      }
      if (!isCount(block.sets)) problems.push(`${label}: "sets" must be a whole number above zero`);
      if (block.kind === 'main' && !(isObject(data.warmups) && block.warmup in data.warmups)) {
        problems.push(`${label}: warm-up "${block.warmup}" is not in "warmups"`);
      }
      checkUse(block, label, data, seen, used);
    });
  });
  for (const id of Object.keys(data.exercises)) {
    if (!used.has(id)) problems.push(`exercise "${id}" is defined but no workout uses it`);
  }
  return sound;
}

function checkData(data) {
  if (!sameKeys(data, TOP_KEYS, 'workouts.json')) return false;
  checkSettings(data);
  if (!checkExercises(data)) return false;
  return checkDays(data);
}

// ---- the drawings ----

function checkDrawing(file, insideShare) {
  const name = relative(file);
  const text = fs.readFileSync(file, 'utf8');
  const tag = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:-]+="[^"]*")*)\s*\/?>/g;
  if (text.replace(tag, '').trim() !== '') {
    problems.push(`${name} holds more than plain shapes (text, a comment, a style or a script)`);
  }
  const shapes = [];
  let roots = 0;
  for (const [, closing, element, attributeText] of text.matchAll(tag)) {
    if (closing) continue;
    const attributes = Object.fromEntries([...attributeText.matchAll(/([\w:-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
    const names = Object.keys(attributes);
    if (element === 'svg') {
      roots += 1;
      if (attributes.viewBox !== VIEW_BOX) problems.push(`${name}: viewBox must be "${VIEW_BOX}"`);
      if (attributes.xmlns !== 'http://www.w3.org/2000/svg') problems.push(`${name}: the svg element needs its xmlns`);
      const extra = names.filter((key) => !SVG_ATTRIBUTES.includes(key));
      if (extra.length) problems.push(`${name}: the svg element has ${extra.join(', ')}; only xmlns and viewBox are allowed`);
    } else if (element === 'path') {
      if (attributes.fill !== 'currentColor') problems.push(`${name}: a shape is not fill="currentColor"`);
      const extra = names.filter((key) => !PATH_ATTRIBUTES.includes(key));
      if (extra.length) problems.push(`${name}: a shape has ${extra.join(', ')}; only fill, fill-rule and d are allowed`);
      if (attributes.d) shapes.push(attributes.d);
      else problems.push(`${name}: a shape has no path data`);
    } else {
      problems.push(`${name} uses <${element}>; a drawing holds only <path> shapes`);
    }
  }
  if (roots !== 1 || !text.startsWith('<svg')) problems.push(`${name} must be a single svg element`);
  if (shapes.length === 0) {
    problems.push(`${name} has no shape in it`);
    return;
  }
  let segments;
  try {
    segments = shapes.flatMap((d) => parsePath(d));
  } catch (error) {
    problems.push(`${name}: ${error.message}`);
    return;
  }
  const box = boundingBox(segments);
  const edge = (CANVAS * (1 - insideShare)) / 2 - EDGE_SLACK;
  if (box.minX < edge || box.minY < edge || box.maxX > CANVAS - edge || box.maxY > CANVAS - edge) {
    problems.push(
      insideShare === 1
        ? `${name} is drawn outside its ${CANVAS} by ${CANVAS} canvas`
        : `${name} must stay inside the middle ${insideShare * 100}% of the square`,
    );
  }
  if (measureInk(segments, CANVAS).area > MOST_INK * CANVAS * CANVAS) {
    problems.push(`${name} is mostly filled in; the background must stay transparent`);
  }
}

function checkCredits() {
  const creditsFile = path.join(ART_DIR, 'credits.json');
  if (!fs.existsSync(creditsFile)) return;
  const credits = readJsonFile(creditsFile);
  if (credits && (!Array.isArray(credits) || credits.length === 0)) {
    problems.push(`${relative(creditsFile)} must be a list with at least one credit`);
    return;
  }
  (credits ?? []).forEach((credit, index) => {
    const where = `${relative(creditsFile)}, credit ${index + 1}`;
    if (!sameKeys(credit, CREDIT_KEYS, where)) return;
    for (const key of CREDIT_KEYS) {
      if (!isText(credit[key])) problems.push(`${where}: "${key}" must be text`);
    }
    for (const key of ['url', 'licenceUrl']) {
      if (typeof credit[key] === 'string' && !credit[key].startsWith('https://')) problems.push(`${where}: "${key}" must be an https link`);
    }
  });
}

/** Checks every drawing; returns how many there are and their total size in bytes. */
function checkArt(exercises) {
  if (!fs.existsSync(ART_DIR)) {
    problems.push(`${relative(ART_DIR)} is missing`);
    return { drawings: 0, bytes: 0 };
  }
  let drawings = 0;
  let bytes = 0;
  for (const [id, exercise] of Object.entries(exercises)) {
    const folder = path.join(ART_DIR, id);
    if (!fs.existsSync(folder)) {
      problems.push(`${relative(folder)} is missing: "${id}" has no drawing`);
      continue;
    }
    if (exercise?.frames !== 2 && exercise?.frames !== 3) continue;
    const wanted = Array.from({ length: exercise.frames }, (_, index) => `${index + 1}.svg`);
    const found = fs.readdirSync(folder).sort();
    if (found.join(' ') !== wanted.join(' ')) {
      problems.push(`${relative(folder)} must hold exactly ${wanted.join(', ')}; it holds ${found.join(', ') || 'nothing'}`);
    }
    for (const file of wanted.filter((item) => found.includes(item))) {
      const full = frameFile(id, Number.parseInt(file, 10));
      checkDrawing(full, 1);
      bytes += fs.statSync(full).size;
      drawings += 1;
    }
  }
  for (const item of fs.readdirSync(ART_DIR, { withFileTypes: true })) {
    if (item.isDirectory() && !(item.name in exercises)) problems.push(`${relative(path.join(ART_DIR, item.name))} belongs to no exercise`);
    if (item.isFile() && !ART_FILES.includes(item.name)) problems.push(`${relative(path.join(ART_DIR, item.name))} is not a file this folder should hold`);
  }
  for (const file of ART_FILES) {
    if (!fs.existsSync(path.join(ART_DIR, file))) problems.push(`${relative(path.join(ART_DIR, file))} is missing`);
  }
  if (fs.existsSync(ICON_FILE)) checkDrawing(ICON_FILE, ICON_SHARE);
  checkCredits();
  return { drawings, bytes };
}

// The mapping the drawings were prepared from must tell the same story as the data file.
function checkMap(exercises) {
  const map = readJsonFile(MAP_FILE);
  if (!map || !isObject(map.exercises)) return;
  for (const [id, exercise] of Object.entries(exercises)) {
    const entry = map.exercises[id];
    if (!entry) {
      problems.push(`${relative(MAP_FILE)} has no entry for "${id}"`);
    } else if (!Array.isArray(entry.frames) || entry.frames.length !== exercise?.frames || entry.still !== exercise?.still) {
      problems.push(`"${id}": workouts.json (frames ${exercise?.frames}, still ${exercise?.still}) and ${relative(MAP_FILE)} disagree`);
    }
  }
  for (const id of Object.keys(map.exercises)) {
    if (!(id in exercises)) problems.push(`${relative(MAP_FILE)} maps "${id}", which workouts.json doesn't define`);
  }
}

// ---- what the programme adds up to ----

function printMuscles(data) {
  const sets = Object.fromEntries(Object.keys(data.muscles).map((key) => [key, 0]));
  const add = (exerciseId, count) => {
    const muscle = data.exercises[exerciseId]?.muscle;
    if (muscle in sets) sets[muscle] += count;
  };
  for (const day of data.days) {
    for (const block of day.blocks) {
      if (block.kind === 'superset') for (const slot of block.slots) add(slot.exercise, block.rounds);
      else add(block.exercise, block.sets);
    }
  }
  const rows = Object.entries(sets).sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((sum, [, count]) => sum + count, 0);
  console.log('Working sets a week, by main muscle:');
  for (const [key, count] of rows) console.log(`  ${data.muscles[key].padEnd(12)}${String(count).padStart(3)}`);
  console.log(`  ${'All'.padEnd(12)}${String(total).padStart(3)}`);
}

function clock(seconds) {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

// The lengths come from the app's paperSeconds(data, dayId). Until the app's sequence of sets
// for this data file's shape is in place, that call fails or returns nonsense: the check says
// the lengths are waiting rather than failing for it.
async function printLengths(data) {
  const waiting = (why) => console.log(`On-paper lengths: waiting on the app's paperSeconds(data, dayId) in ${relative(SEQUENCE_FILE)} (${why}).`);
  let paperSeconds;
  try {
    ({ paperSeconds } = await import(pathToFileURL(SEQUENCE_FILE).href));
  } catch (error) {
    waiting(`it can't be loaded: ${error.message.split('\n')[0]}`);
    return;
  }
  if (typeof paperSeconds !== 'function') {
    waiting('it has no paperSeconds export');
    return;
  }
  const lengths = data.days.map((day) => {
    try {
      return paperSeconds(data, day.id);
    } catch {
      return Number.NaN;
    }
  });
  if (!lengths.every(isPositive)) {
    waiting('it does not yet return a length for every day');
    return;
  }
  console.log(`On-paper lengths (${data.estimateSecondsPerRep} seconds a rep, doubled for "each side", plus the rests; target ${clock(data.targetSeconds)}):`);
  data.days.forEach((day, index) => console.log(`  ${day.name.padEnd(12)}${clock(lengths[index]).padStart(6)}`));
}

// ---- run ----

const data = readJsonFile(DATA_FILE);
const dataSound = data ? checkData(data) : false;
let art = { drawings: 0, bytes: 0 };
if (data && isObject(data.exercises)) {
  art = checkArt(data.exercises);
  checkMap(data.exercises);
}
if (dataSound && problems.length === 0) {
  printMuscles(data);
  await printLengths(data);
}

if (problems.length) {
  console.error(`\ncheck-workouts: ${problems.length} ${problems.length === 1 ? 'problem' : 'problems'}`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log(
  `check-workouts: ok. ${data.days.length} workouts, ${Object.keys(data.exercises).length} exercises, ` +
    `${art.drawings} drawings (${(art.bytes / 1024).toFixed(0)} KB).`,
);
