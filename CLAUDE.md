# Jon Gym: guide for a Claude Code session

## What this is

A workout web app for one person's iPhone, added to the Home Screen from Safari and published on GitHub Pages under `/jon-gym/`. Five fixed workouts (Upper, Lower, Push, Pull, Legs) come round in a rolling order, five a week, about an hour each. The app walks through a workout one set at a time with today's target, how to load it, last time's numbers, timed rests and a line drawing of each exercise. It logs every set (one tap on Done, or Adjust for what really happened), lets any set of a past workout be changed afterwards (Past workouts), raises the targets by double progression in the equipment's real steps, and tracks records, XP and levels, a weekly streak, badges, stats and charts, all in silence. The log is saved to this repository's `log` branch. The person who maintains it changes it by opening Claude Code in this folder and saying what to change.

Three things matter more than anything else:

1. **Switching apps must never interfere.** The owner leaves the app constantly, for music or anything else, mid-set and mid-rest, with the screen locked. Every time shown is computed from timestamps, the workout is saved on every change, and reopening the app returns to the same set with the right times.
2. **Logging is as few taps as possible.** A set that goes as planned is one tap. Adjust is taps, except that a tap on the weight lets him type one in (asked for 2026-12-07, for weights the steps do not offer). Nothing else is typed but the GitHub key, once.
3. **It must look and feel like a designed product, not a web page.** `docs/quality-bar.md` is the list of checkable rules. Build to it and audit against it.

Some files in this folder are local only and listed in `.gitignore`. If a `BRIEF.md` is among them, it is the full approved spec and it wins over this file.

## Hard constraints

- **Costs nothing.** No paid service, account, font, art or API, and no AI inside the app, now or later. GitHub's repository, Pages and REST API are free for this use.
- **No sound of any kind.** No Web Audio, no speech, no `<audio>` or `<video>` element, no sound file, and so no mute control. Nothing may touch the phone's audio session or interrupt the owner's music.
- **Nothing loads from another site,** except the backup's calls to `https://api.github.com`, which the service worker never answers. No CDN, analytics, remote font or image. Every URL in `app/` is relative, because the site is served under a sub-path.
- **Plain HTML, CSS and JavaScript modules.** No framework, no build step, no runtime dependency. Playwright (pinned to 1.64.0) is the only dependency and is for tests alone.
- **The app remembers four things,** each under its own `jon-gym.*` key: a workout in progress, the log, the GitHub key and the backup's status. Never read or delete another app's keys or caches on the same address; the cache prefix is `jon-gym-`.
- **The GitHub key never leaves the phone's storage.** Never write a key or token into a file, a test, a log or a screenshot, and never print one.
- **The repository is public.** It holds `app/`, `tools/`, `tests/`, `docs/`, `README.md`, `CLAUDE.md`, `package.json`, `package-lock.json`, `.gitignore` and `.gitattributes`, plus `log.json` on the `log` branch, and nothing else. Never stage anything `.gitignore` excludes, never weaken `.gitignore`, never add a photo or video, and never write a person's name, an address, an email, the GitHub account's name or a path from this computer into a public file. The app works out the account from its own address at run time. Commits use the repository's GitHub no-reply identity.
- **Never touch the `log` branch** except to recreate it, empty, if it is lost. It holds the owner's training history, written from the phone.
- **Nothing is created, posted or sent in the maintainer's name** beyond pushing to this one repository when asked to publish.

## Never add

The owner said no to each of these. Do not add them, even as a small convenience, and say so if asked for something that amounts to one of them.

- Sound or vibration.
- Phone notifications, or a server of any kind.
- AI in the app.
- Typing to log a set, or notes fields. The one exception, asked for by the owner on 2026-12-07: the weight on the adjust sheet can be typed. Reps stay taps.
- Progress photos, or body measurements other than bodyweight.
- Nutrition.
- Accounts or sign-in (the GitHub key is not a sign-in).
- Sharing, social features or leaderboards.
- Form cues or tips.
- A swap feature for a station someone else is using.
- Planned deload weeks. The automatic drop of one step after two misses stays.
- Cardio, or the treadmill.
- Timed sets.
- Motivational filler outside real events.
- Emoji.

Exercises the owner does not do: barbell back squats, front squats, curls with a straight barbell and the ab wheel. No decline bench.

Copy is plain and in sentence case. Celebration lines, the only words with "!", are for real events alone (a record, a level, a title, a streak week, a badge, finishing), live in one list in `app/js/ui/copy-progress.js`, and appear only on Finish.

## Where things live

```text
app/                    the site: only this folder is published (to the gh-pages branch)
  index.html            the shell: meta tags, icons, launch-image links
  manifest.webmanifest  standalone display, relative start_url, scope and id
  sw.js                 service worker: keeps every file in offline-files.json; a new version
                        waits; never answers api.github.com
  offline-files.json    generated by tools/app/offline-list.mjs, never edited by hand
  version.json          the one version value; stamped by npm run publish; shown in Settings
  .nojekyll             tells GitHub Pages to serve the folder as it is; do not remove
  data/workouts.json    ALL workout content: exercises, equipment, plates, dumbbell steps,
                        sets, rep ranges, rests, warm-ups, the block
  art/<exercise-id>/    1.svg, 2.svg and sometimes 3.svg, in playing order; colour-neutral
  art/credits.json      what Settings credits
  css/tokens.css        every colour, size and duration; no raw value anywhere else
  js/config.js          behaviour settings and storage keys
  js/engine/            the tracking engine; the app imports only index.js. targets.js
                        (double progression), loading.js (plates per side, per horn, dials),
                        records.js, rewards.js (XP, levels, streak, badges), stats.js,
                        history.js, summary.js (Finish), log.js (the log store), corrections.js
                        (fixes to sets already logged), backup.js
                        (GitHub contents API), constants.js (the level curve and other tunables)
  js/logic/             sequence.js (the order of sets and rests), past.js (changing a logged set), workout.js (state, pure,
                        takes `now`), session.js (state + clock + save), store.js, format.js
  js/platform/          backup.js (when the backup saves), wake-lock.js, updates.js
  js/ui/                copy.js and copy-progress.js (every word that is not workout content),
                        dom.js, routes.js, chart.js (plain SVG charts), drawing.js, handover.js,
                        target.js, compare.js (today beside last time, set by set), screens/
                        (lists, player, plan, adjust, finish, progress, exercise, history,
                        badges, weigh-in, settings, failed, past: past workouts, to change a set)
tools/app/              serve.mjs, offline-list.mjs, render-icons.mjs, png.mjs, tokens.mjs, site.mjs
tools/content/          check-workouts.mjs, art-map.json, prepare-art.mjs, contact-sheet.mjs,
                        draw-app-icon.mjs and the drawing helpers
tools/publish.mjs       npm run publish
tests/logic/            node --test: the app's logic, copy, tokens, shell, publishing
tests/engine/           node --test: the tracking engine, including a fake GitHub
tests/browser/          Playwright: walk, history, player, reopen, layout, navigation,
                        settings, backup, shell, new-version
tests/screens/          npm run screens
tests/fixtures/         small stand-in content and a stand-in engine the tests run on by default
docs/quality-bar.md     the quality bar
docs/decisions.md       decisions and their alternatives
```

Rules that keep it maintainable:

- Workout content lives only in `app/data/workouts.json`. No exercise name, rep count or rest length appears in code.
- **An exercise's ID never changes once it has been logged.** The log is keyed by it. A renamed exercise keeps its ID.
- Screen wording lives only in `app/js/ui/copy.js` and `copy-progress.js`.
- A colour, size or duration is a token in `app/css/tokens.css`; a behaviour setting is a named constant in `app/js/config.js` or `app/js/engine/constants.js`.
- `app/js/logic/` and `app/js/engine/` have no DOM code and run in Node.
- Timers never count ticks. An interval only decides when to look at the clock.
- The app has no test-only switch: tests swap the content and the engine at the server (`tools/app/serve.mjs --fixtures`).
- Only the first line of a set counts for progression and records; volume is the logged weight × reps of every line of a working set.

## How to check and publish

```text
npm run check               the content check: workouts.json and every drawing
npm run test:logic          the app's logic tests
npm run test:engine         the tracking engine's tests
npm test                    logic and engine tests, then browser tests on tests/fixtures
npm run test:browser:real   browser tests on the real content and engine, all five workouts,
                            an empty log and a few weeks of history, the backup's screens
npm run serve               http://localhost:4180/jon-gym/
npm run screens             screenshots of every screen (SCREENS_CONTENT=real for real content)
npm run publish             check, test, stamp the version, regenerate the offline list,
                            commit, push main, push app/ to gh-pages
npm run test:live           the walk and the offline check on the published site
```

- After any change: `npm run check` and `npm test`. After a change to content, drawings or the engine, also `npm run test:browser:real`. After a change to how a screen looks: `npm run screens` and look at the screenshots at both sizes against `docs/quality-bar.md`.
- **Publish only when asked to.** `npm run publish` runs all the tests itself and refuses to continue if one fails. It stamps `app/version.json` first and regenerates the offline list second; never reverse that, and never edit `app/offline-files.json` or the `BUILD` line of `app/sw.js` by hand. Then run `npm run test:live`.
- Pass the session's commit attribution through `--note`: `npm run publish -- --note "<what changed>"`.
- Playwright is pinned to the version whose browsers are installed. If a browser is missing: `npx playwright install chromium webkit`. Long browser runs end themselves (`globalTimeout` in the configs), because on Windows a run has been seen to finish its tests and never exit.
- A test that fails is a finding. Fix the cause; do not loosen the test.

## Changing things

- **A workout, a rep range, a rest:** edit `app/data/workouts.json`, then check, test and publish. Change the programme only when asked, and only as asked.
- **A set logged wrong:** he can change it himself on the phone (Home, Past workouts). When Claude is asked to fix one instead, add it to `app/js/engine/corrections.js`, matched exactly on the session id, exercise, set number and the line as logged. A fix to `log.json` alone is written over by the phone's copy on its next save. Prove it on the backed-up log (same sessions and set count, only the named sets change, a second pass changes nothing) before publishing.
- **Refreshing the programme** at the end of a block: read `log.json` on the `log` branch, write the new block into `workouts.json` with a new programme id, keep every logged exercise's ID, then check, test and publish. The history carries over.
- **The plates, the bar weights or the dumbbell steps:** `"plates"` and `"equipment"` in `workouts.json`. The engine works out every loading and every step from them. One horn cannot make 325 with these plates, and the engine knows it.
- **The level curve, XP or badge thresholds:** named constants in `app/js/engine/constants.js`; their words are in `copy-progress.js`.
- **A drawing:** edit `tools/content/art-map.json` and re-run `tools/content/prepare-art.mjs` with the two source sets cloned outside this project (README, "Changing a drawing"). The drawings are CC BY-SA 4.0: keep `app/art/credits.json`, `app/art/LICENSE.md`, Settings and the README's credit in step.
- **A colour or size:** `app/css/tokens.css`. The icons are rendered from the tokens: run `npm run icons` after a palette change.
- **A new iPhone screen size:** add a row to `IPHONE_SCREENS` in `tools/app/render-icons.mjs` and run `npm run icons`.

## The quality bar

`docs/quality-bar.md` holds the full list with how each rule is checked. In short:

- **Design:** always dark, graphite with two accents: the rack's red for action (the one filled button of a screen, progress lines, pressed and focus) and gold for reward only (records, XP, the level bar, titles, badges, the streak), never on a button. Two bundled typefaces: Big Shoulders Display for the big numbers and headings, Barlow for the rest. No gradients, glow, blur or shadows; almost nothing boxed; no emoji; left-aligned with one clear action per screen; the target and the countdown at least 96 px so they read from a couple of metres; timer digits that never shift; tap targets of at least 44 px, and the main buttons at least 56 px tall in thumb reach; nothing cut off at 375×667; short, calm motion over within 300 ms, only transform and opacity, respecting reduced motion. Charts are plain SVG with a legend and a readout.
- **Feels like an app:** no white flash, no text selection or tap highlight, no double-tap zoom, no rubber-banding on fixed screens, nothing under the notch or the home indicator, and reopening returns to where he was.
- **Code:** small modules, no dead code, no duplicate blocks, no magic numbers, no swallowed errors, no console output, tests on the timer, state and tracking logic, and no claim that was not checked.
- **iPhone Home Screen web app:** relative manifest, an opaque 180 px touch icon, launch images, safe areas, a cache-first service worker, a new version that never interrupts a workout, and the screen kept awake only while the player is on screen.

What cannot be tested on a computer needs an iPhone: the icon and name, the launch, the screen staying awake, returning after switching apps or locking the phone mid-rest, the countdown read at a glance, Spotify playing on untouched, the backup saving to GitHub from the phone and restoring on another, and the sheets opening and closing under a thumb. Say plainly when a change touches one of these and has not been checked on the phone.
