# Jon Gym

A workout app for one iPhone. It is a web app added to the Home Screen from Safari: it has its own icon, opens full screen, and works with no signal. There is no sign-in and no account.

Five fixed workouts (Upper, Lower, Push, Pull, Legs) come round in a rolling order, five a week. The app walks through each one a set at a time: the exercise and its line drawing, today's target weight and reps, how to load it, last time's numbers, and timed rests. A set that went as planned is one tap on Done; Adjust logs what really happened, a drop within a set or a skipped set included, with taps, or by typing a weight the steps do not offer. Past workouts lists every workout logged, and any set of one can be changed afterwards without redoing anything. Targets rise by themselves in the real steps the plates and dumbbells allow, and records, XP and levels, a weekly streak, badges, stats and charts follow what was lifted, without a sound. The owner can leave the app at any moment, mid-set or mid-rest, and come back to the same place with the right times.

Every set is kept on the phone and saved to this repository's `log` branch after each workout, so a new phone can restore it.

The app is plain HTML, CSS and JavaScript modules. There is no framework and no build step. The only dependency is Playwright, which is used for testing alone.

## Change a workout and republish

1. Open `app/data/workouts.json`. Every workout, exercise, rep range, set count, rest, warm-up, the plates and the dumbbell steps, and the block's length are in this one file, and nowhere else.
2. Make the change. A day is a list of blocks: `"main"` and `"finisher"` blocks name one exercise with `sets`, `reps` as a range (`[6, 10]`) and `restSeconds`; a `"superset"` block has `rounds` and two `slots`. `"each": "side"` marks reps counted per side. The exercise IDs are the keys of `"exercises"`.
3. **Never change an exercise's ID once it has been logged.** The log is keyed by it. To rename an exercise, change its `name` and keep its ID.
4. Run `npm run check`. It says exactly what is wrong if the file no longer fits, and prints each workout's on-paper length and the weekly sets per muscle.
5. Run `npm run serve` and open the address it prints to see the change.
6. Run `npm run publish`. It runs every test first and publishes only if they all pass.
7. Run `npm run test:live`. It waits for GitHub Pages to serve the new version, then walks all five workouts on the published site and checks that it works offline.

The phone picks the new version up the next time the app opens with signal. A workout in progress is never interrupted: the new version waits until it is over.

**Refreshing the programme** at the end of a block works the same way: read `log.json` on the `log` branch with Claude, edit `workouts.json`, check, and publish. The history carries over, because it is keyed by exercise ID.

## Commands

| Command | What it does |
|---|---|
| `npm install` | Installs Playwright. Then run `npx playwright install chromium webkit` once to download its browsers. |
| `npm run check` | Checks `workouts.json` and every drawing, and prints each workout's on-paper length and the weekly sets per muscle. |
| `npm run serve` | Serves the app at `http://localhost:4180/jon-gym/`, under the same sub-path as the published site. |
| `npm test` | The logic tests, the tracking engine's tests, then the browser tests on the small test content in `tests/fixtures/`. |
| `npm run test:browser:real` | The browser tests on the real workouts, drawings and engine: all five workouts from Start to Finish, at two iPhone sizes, in WebKit and Chromium, on an empty log and on a few weeks of history, and the backup against a stand-in GitHub. |
| `npm run screens` | Screenshots of every screen and state into `test-results/screens/`. Set `SCREENS_CONTENT=real` for the real content. |
| `npm run publish` | Tests, stamps a new version, commits, and publishes. See below. |
| `npm run test:live` | Tests the published site. |
| `npm run icons` | Renders the Home Screen icons and launch images from `app/art/app-icon.svg` in the app's colours. |

## Where things live

```text
app/                    the site: only this folder is published
  data/workouts.json    every workout, exercise, rep range, rest, the plates and the block
  art/                  the exercise drawings (CC BY-SA 4.0, see below) and the icon's dumbbell
  css/tokens.css        every colour, size and duration
  js/engine/            the tracking engine: targets, plate loading, records, XP, streak,
                        badges, stats, and the GitHub backup; no page code, tested in Node
  js/logic/             the workout's order, state and timers; no page code, tested in Node
  js/ui/                the screens; copy.js and copy-progress.js hold every word that is
                        not workout content
  js/platform/          screen wake lock, the backup's timing, new versions
  sw.js                 the service worker that keeps the app on the phone
  version.json          the version shown in Settings; stamped by publishing
tools/app/              the local server, the icon renderer, the offline file list
tools/content/          the content check, and the scripts that prepared the drawings
tools/publish.mjs       npm run publish
tests/                  logic and engine tests (node --test) and browser tests (Playwright)
docs/quality-bar.md     the rules the app is built to and audited against
docs/decisions.md       what was decided along the way, and the alternatives
CLAUDE.md               the guide for a Claude Code session working in this folder
```

## How publishing works

The repository has three branches. `main` holds the whole project. GitHub Pages serves `gh-pages`, which holds the `app/` folder and nothing else. `log` holds one file, `log.json`, which the app writes from the phone. `npm run publish` does this, in order:

1. Stops unless `npm run check`, `npm test` and `npm run test:browser:real` all pass.
2. Stamps `app/version.json` with the date (`2026.12.03`, then `2026.12.03.2` for a second publish that day).
3. Regenerates the offline file list (`app/offline-files.json`) and stamps its build value into `app/sw.js`, then tests the app exactly as it will be served.
4. Commits, then pushes `main` and `gh-pages` (the `app/` folder alone) together. It never touches the `log` branch.

It refuses to commit any file outside `app/`, `tools/`, `tests/`, `docs/` and the few files at the top of the project, any photo or video, and any file holding the GitHub account's name. It refuses to commit unless this repository's git identity is a GitHub no-reply address. To add a line to the commit message: `npm run publish -- --note "What changed"`.

On a new computer, after cloning, set the identity for this repository only:

```text
git config user.name "<GitHub login>"
git config user.email "<id>+<GitHub login>@users.noreply.github.com"
```

The published address is `https://<account>.github.io/jon-gym/`.

## How the backup works

The log (every session, every set as logged, and every weigh-in) lives in the phone's storage. With a GitHub key pasted into Settings, the app saves the whole log to `log.json` on the `log` branch through GitHub's REST API: after every workout and weigh-in, at launch, and on coming back to the app with no workout running. Each save first reads what is on GitHub and merges it, so a phone with an empty log never wipes the backup. Commits carry the account's GitHub no-reply address, which the app reads from the API with the key.

- **The key** is a fine-grained personal access token with access to this repository only and the Contents permission set to read and write. It lives only in the app's storage on the phone. It is never written to the repository, a file or a log. Remove key in Settings takes it off the phone; revoking it on GitHub ends it everywhere.
- **The address decides the repository.** The app works out the account and repository from its own address, `https://<account>.github.io/<repository>/`. Anywhere else (a local run, a test) the backup shows as unavailable and makes no call.
- **The `log` branch must exist.** It was created at the first publish holding an empty log. If it is ever deleted, Settings says so; recreate it as an orphan branch holding only `log.json` with `{"schema": 1, "sessions": [], "weighIns": []}`.
- **The log is public**, like the rest of the repository: its weights, reps, dates and bodyweight.

**To restore on a new phone:** open the app from its published address and add it to the Home Screen, make a new key (or reuse one that has not expired), paste it into Settings, then tap Restore from GitHub. The log on GitHub is merged into the phone's, so nothing on either side is lost.

## Changing a drawing

The drawings in `app/art/` are made by script from two open sets, and `tools/content/art-map.json` records, for each exercise, the source drawing, which of its frames are used, and how each frame is cleaned up. To change one:

1. Clone the two source sets into one folder outside this project, as `<folder>/workout-guide` and `<folder>/everkinetic`. `app/art/LICENSE.md` gives their addresses and the commits used.
2. Edit the exercise's line in `tools/content/art-map.json`. The options are listed at the top of `tools/content/prepare-art.mjs`. Among them, `"open"` removes a faint outline traced around every line, which is how some Workout Guide frames are drawn, and `"rotate"` turns a frame or a pasted piece, in degrees about the canvas centre.
3. Run `node tools/content/prepare-art.mjs --sources <folder> --only <exercise-id>`.
4. Set `frames` and `still` for that exercise in `workouts.json` to match (the script says so if they differ).
5. Look at it: `node tools/content/contact-sheet.mjs --only <exercise-id>` writes an image to `test-results/contact-sheet/`, in the app's own colours.
6. Run `npm run check`, which needs neither source set.

Five exercises use the nearest free drawing of the movement rather than the movement itself: the barbell bent-over row, the swing-arm lateral raise (a dumbbell lateral raise), both calf raises, and the crunch (drawn with the calves resting on a bench).

## Licences and credit

**Drawings.** The artwork in `app/art/` is licensed under [Creative Commons Attribution-ShareAlike 4.0](https://creativecommons.org/licenses/by-sa/4.0/) (CC BY-SA 4.0), separately from the app's code. The exercise drawings are adapted from:

- [Workout Guide](https://github.com/bryllim/workout-guide) by Bryl Lim, CC BY-SA 4.0.
- [Everkinetic](https://github.com/everkinetic/data), created by Greg Priday and continued as the Everkinetic open data project, CC BY-SA 4.0.

They were recoloured and adapted: frames were chosen, resized and redrawn at one line weight, some machines were removed, and one cut-off plate was completed. `app/art/LICENSE.md` has the full note, and the app's Settings screen carries the same credit. Anyone who shares or adapts these drawings must give the same credit and keep the same licence.

**Typefaces.** Big Shoulders Display and Barlow, each under the SIL Open Font License 1.1. Their licence texts are in `app/fonts/`.

**Code.** The app's own code has no open-source licence.
