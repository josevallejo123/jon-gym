# Jon Gym quality bar

Every rule here can be checked from a screenshot at iPhone size, from the code, or by a test. A rule that can only be seen on a real iPhone is marked **(phone)**. The app is built to this list and audited against it before each release.

How to read a rule: the letter and number are its ID; the text in brackets says how to check it. "Shot" means a screenshot at 390×844 and at 375×667 (`npm run screens`). "Code" means reading or searching the files in `app/`. "Test" names the automated test that covers it: `tests/logic/` runs in Node (`npm run test:logic`), `tests/browser/` in WebKit and Chromium at both sizes (`npm run test:browser`).

The rules carry over from the quality bar of the app this one was built from, with the changes BRIEF §7 asks for. Those changes are marked **(§7)**, and each names its test.

## 1. Design

**Restraint**

- **D1.** No gradients, glow, blur, glass effects or shadows, anywhere. Sheets over a screen dim what is behind them with a flat scrim. [Test: `tokens.test.mjs`, "nothing decorative".]
- **D2.** No emoji anywhere, as icons or in copy. Icons are line drawings in one stroke weight, drawn as SVG. **(§7)** [Test: `copy.test.mjs`, "no emoji anywhere in the app", which reads every text file in `app/`.]
- **D3.** Almost nothing is boxed. Space separates things; a hairline is used only where it carries information (a progress line, a group boundary, a row of a list). [Shot.]
- **D4.** Two accents. **(§7)** The rack's red is for action: the one main button of a screen, what he taps while pressed, and focus. A picked choice (a weight tile, a ticked box) is off-white, and progress lines are neutral, so red never competes with the one action. Gold is for reward only: records, XP, the level bar, titles, badges and the streak. Gold is never on a button. Every other colour is a neutral, the chart series included. [Test: `tokens.test.mjs`, "two accents only", "gold is never on a button, and red only on what he taps" and "no button is given the reward class".]
- **D5.** One clear action per screen. A screen has at most one filled red button. [Shot.]
- **D6.** Layouts are left-aligned with a visible order of importance: one largest thing, then supporting text. Nothing is centred by default. [Shot.]
- **D7.** Space is generous, and the main action sits low, in thumb reach (D18). [Shot.]

**Type**

- **D8.** Exactly two typefaces, both open-licence and bundled with their licences: Big Shoulders Display for the big numbers and headings, and Barlow for everything else. No system font, Inter or Roboto shows as the brand face. [Test: `shell.test.mjs`, "the bundled fonts come with their licences"; code: `@font-face` rules.]
- **D9.** Type sizes come from one scale and spacing from one scale. No colour, length or duration is written as a raw value outside `css/tokens.css`, and every token is used. [Test: `tokens.test.mjs`, "no stylesheet but tokens.css holds a raw colour, length or duration", "every token a stylesheet uses is defined", "every token is used".]
- **D10.** Digits never shift width as they change: every number that counts uses tabular figures. [Test: `layout.spec.mjs`, "timer digits never shift width".]
- **D11.** No tracked-out all-caps body text, no label that only restates the thing under it, no single word of a heading picked out in another colour, no arrow glued to a button's text. The middle dot appears only in the forms the copy files write: "Superset A · round 2 of 3", "Next · Upper", "Record · heaviest: 195", "Level 10 · Regular", "Tue 1 Dec · Legs", "Block 1 · week 3 of 8" and "Saved to GitHub · 3 min ago". The small group names above sections, and the app's name at the top of Home, are the only places letters are spaced out in capitals. [Shot.]
- **D12.** The big numbers carry the look: the target and the countdown are at least 96 px in type size, the exercise name on the player at least 24 px, and the target, the countdown and the level are bigger than anything else, so they read with the phone propped a couple of metres away. [Test: `tokens.test.mjs`, "the player's type is large enough" and "the target, the countdown and the level are the loud things".]
- **D13.** No text is cut off, ellipsised or overflowing at 375×667, on any screen or sheet. [Test: `layout.spec.mjs` checks every screen, day, exercise and sheet for overflow; shot.]

**Colour and contrast**

- **D14.** Always dark, whatever the phone's setting. [Test: `tokens.test.mjs`, "the app is always dark"; `layout.spec.mjs`, "when the phone is set to light mode".]
- **D15.** Main text on the background, and gold on the background, reach 7:1; muted text 4.5:1; text on the red 4.5:1; the second chart series 3:1. While a workout is paused the stage dims, and muted text seen through the dimming still reaches 4.5:1. [Test: `tokens.test.mjs` computes each ratio.]
- **D16.** Colour is never the only signal: paused, warm-up, a record and a backup's state are also said in words. A chart with two series has a legend. [Shot.]

**Controls**

- **D17.** No default-looking controls: every button, link, field and dialog is styled, with no browser default outline, underline or grey button face. [Shot.]
- **D18.** Every tap target is at least 44×44 px; Start, Done, Resume and the Finish screen's Continue are at least 56 px tall and sit in the bottom third, in thumb reach. The player's top bar keeps its three 44 px controls on one line beside the total time at 375 px wide, even past an hour. The one exception is a link inside a sentence, which only the credits in Settings have. [Test: `layout.spec.mjs` measures every target on every screen and sheet, and the top bar at 1:02:00.]
- **D19.** Every control has a pressed state, and focus is visible for keyboard use. [Code: `:active` and `:focus-visible` rules.]
- **D20.** Nothing looks tappable that is not, and everything tappable looks it. [Shot.]
- **D21.** Icon-only buttons have an accessible name. [Test: the browser tests find every button by its name.]

**Motion**

- **D22.** Motion is short and calm: nothing bounces, nothing overshoots, and every change he triggers is over within 300 ms of his tap. Only `transform` and `opacity` are animated, never layout, and never `transition: all`. The Finish screen's level bar filling in gold is the one motion that runs past a tap, once. [Test: `tokens.test.mjs`, "only transform and opacity are ever transitioned", "keyframes move only opacity and transform", "a change of screen is over within 300 ms".]
- **D23.** A change of screen is one short fade. Nothing else moves on its own but the exercise drawings and the Finish bar. [Code.]
- **D24.** With reduced motion on, drawings show a still frame, screens change at once and the Finish bar shows full. [Test: `layout.spec.mjs`, "with reduced motion on"; code.]
- **D25.** Nothing jumps as content loads: drawings and timers have their space reserved, and fonts are bundled and preloaded. [Shot; code.]

**Copy**

- **D26.** Copy is plain and in sentence case, with no placeholder or filler text. **(§7)** Celebration lines are allowed on real events only, as BRIEF §5 lists them (a record, a level, a title, a streak week, a badge, finishing). They are the only words with "!", they live in one list in `copy-progress.js`, and only the Finish screen draws them. [Test: `copy.test.mjs`, "no exclamation mark in the words outside the celebration lines", "every celebration line is short", "celebration lines are drawn only on Finish", "the celebration is for the biggest real thing", "the fixed words are in sentence case".]
- **D27.** A button says what it does, and an action keeps one name everywhere. [Shot.]
- **D28.** When something fails, the screen says what happened and what to do: the workouts not loading, the credits not loading, and every state of the backup. [Test: `navigation.spec.mjs` blocks each file; `copy.test.mjs`, "every backup state has its own words on Home and in Settings".]

**New screens (§7)**

- **D29.** Stats, charts, badges, Settings and the adjust sheet meet every rule above. [Test: `layout.spec.mjs` runs D13 and D18 on each; shot.]
- **D30.** Charts are drawn in plain SVG by the app's own code (`js/ui/chart.js`), with no chart library: 2 px lines, one axis, a readout that follows the finger or the arrow keys, and the same numbers in a table for screen readers. [Test: `shell.test.mjs`, "the only dependency is the browser test runner"; code.]

## 2. Feels like an app, not a web page

- **A1.** No white flash on launch or between screens: the background colour is set inline on the root element before any stylesheet loads, and `theme-color` and the manifest colours match it. [Test: `shell.test.mjs`, "the page, the theme colour and the manifest all use the token background"; **(phone)** for the cold start.]
- **A2.** No text selection, no long-press callout and no grey tap highlight on controls. [Test: `layout.spec.mjs`, "it behaves like an app"; code.]
- **A3.** No double-tap zoom: controls use `touch-action: manipulation`. Pinch zoom is left on, because it is an accessibility feature. [Test: `shell.test.mjs`, "pinch zoom is left on"; `layout.spec.mjs`.]
- **A4.** A screen scrolls only inside itself, and its scrolling does not drag the page. [Code: `overscroll-behavior`; **(phone)**.]
- **A5.** Nothing sits under the notch, the status bar or the home indicator: edges are padded with `env(safe-area-inset-*)`, and the layout still holds when those insets are zero. [Code; shot at 375×667, which has no insets.]
- **A6.** Reopening the app returns to where he was. A workout in progress opens straight into the player, on the same set or rest, with the time that has really passed. [Test: `player.spec.mjs`, "reloaded mid-set" and "reloaded mid-rest".]
- **A7.** No browser chrome leaks in: no page scrollbars, no underlined blue links, no focus ring on tap, no "Loading" text on a normal launch. [Shot.]
- **A8.** Inner screens have a back control at the top left, and the system back gesture never leaves the app in a broken state. [Test: `navigation.spec.mjs`.]

## 3. Code

- **C1.** No giant file. Each module does one job; logic modules (`js/logic/`) contain no DOM code and run in Node. [Test: `shell.test.mjs`, "the logic modules have no page in them" and "no module is a giant file".]
- **C2.** No framework, no build step, no runtime dependency. The only dependency is the browser test runner. [Test: `shell.test.mjs`, "the only dependency is the browser test runner".]
- **C3.** No dead code, no commented-out code, no `TODO` left in shipped files, no `console.log`. [Test: `shell.test.mjs`, "no leftovers"; code.]
- **C4.** No near-duplicate blocks: a thing done twice is one function called twice. [Code review.]
- **C5.** No magic numbers. Every duration, threshold and size is a named constant (`js/config.js`) or a token (`css/tokens.css`). [Code.]
- **C6.** No timer counts ticks. Every time shown is computed from timestamps; the repaint interval only decides when to look at the clock. [Test: `session.test.mjs`, the clock jumping forward.]
- **C7.** No state held only in memory: the workout is saved on every tap and restored on launch. [Test: `session.test.mjs`, reopened mid-set and mid-rest.]
- **C8.** No swallowed errors. Every `catch` either handles the failure in a way the comment beside it explains, or rethrows. [Code: read every `catch`.]
- **C9.** No console errors or warnings in either browser engine, and no request outside `/jon-gym/`, in any browser test. [Test: the `page` of `tests/browser/app.mjs` fails a test on either.]
- **C10.** The timer and state logic is tested: the clock jumping forward in the background, closing and reopening mid-set and mid-rest, a rest that ended while away, the three-hour drop, pause, step back, more rest, skip, Adjust, calibration, the bodyweight ask and ending early. [Test: `session.test.mjs`, `workout.test.mjs`, `sequence.test.mjs`.]
- **C11.** No workout content in code: no exercise name, rep count or rest length appears outside `data/workouts.json`. [Code.]
- **C12.** One source of truth for each thing: the palette (icons are rendered from the CSS tokens), the version value, and the offline file list (generated by scanning `app/`, never kept by hand). [Test: `offline-list.test.mjs`.]
- **C13.** No test-only switch in the app. Tests swap the data, the drawings and the engine at the server, not in app code. [Code: `tools/app/serve.mjs --fixtures`.]
- **C14.** Every URL in `app/` is relative, and nothing loads from another site: no CDN, analytics, remote font or image. **(§7)** The one outside address is `https://api.github.com`, called only by the engine's backup module, never answered by the service worker and so never cached. [Test: `shell.test.mjs`, "every URL is relative"; `service-worker.test.mjs`, "the backup's calls to GitHub are never answered by the worker".]
- **C15.** Data never reaches the page as HTML: the DOM is built with `textContent`, not `innerHTML`. [Code.]
- **C16.** Every platform API that is not universal is feature-detected before use. [Code.]
- **C17.** Claims are checked before they are written down. "Works offline", "restores after reload" and "no console errors" each have a test. [Test.]
- **C18.** Comments say why, not what. [Code.]
- **C19.** No photo or video is in `app/` or public, and the publish tool refuses any tracked file that holds the old app's name or the account's name, both worked out as it runs. [Test: `publish.test.mjs`.]

## 4. iOS Home Screen web app

**Installing and launching**

- **H1.** The manifest sets `name` and `short_name` "Jon Gym", `display: standalone`, and relative `start_url`, `scope` and `id`, so it works under `/jon-gym/`. `background_color` and `theme_color` equal the page background. [Test: `shell.test.mjs`, "the manifest installs as a standalone app that works under a sub-path"; `shell.spec.mjs`.]
- **H2.** Icons: an opaque 180×180 PNG as `apple-touch-icon` (on iOS this link wins over the manifest's icons, and transparency would turn black), plus 192 and 512 PNGs and a separate maskable 512 in the manifest. Never one icon marked "any maskable". The icon is the line-drawn dumbbell in the rack's red on graphite, rendered from the tokens by `npm run icons`. [Test: `shell.test.mjs` reads the PNG headers.]
- **H3.** The head carries `apple-mobile-web-app-title`, `mobile-web-app-capable` with `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style: black-translucent` and `viewport-fit=cover`. [Test: `shell.test.mjs`.]
- **H4.** A startup image in the page background colour exists for each current iPhone screen size, so the launch screen is graphite, not white. [Test: `shell.test.mjs` matches the links to the files; **(phone)**.]
- **H5.** A known WebKit bug (311569, open when last read) can still show one white frame on a cold start in dark mode. Nothing in the page fixes it; it is on the phone checklist rather than claimed. **(phone)**

**Safe areas**

- **H6.** Layout uses `env(safe-area-inset-*)` on all four edges and never assumes the top inset is larger than zero (WebKit bug 301994). [Code; shot at both sizes.]

**Storage**

- **H7.** **(§7)** The app remembers exactly four things, each under its own `jon-gym.*` key in `localStorage`: a workout in progress, the log, the GitHub key and the backup's status. Nothing uses `sessionStorage`, IndexedDB or cookies. It asks for persistent storage with `navigator.storage.persist()` where that exists. [Test: `shell.test.mjs`, "four things are remembered on the phone".]

**New versions**

- **H8.** A service worker precaches every file in the generated offline list under a cache named for the build, and answers the app's own files cache first. It answers nothing else. After one load the whole app works with the network off, every drawing included. [Test: `shell.spec.mjs`, "after one load the whole app works with the network off"; `service-worker.test.mjs`.]
- **H9.** The app checks for a new service worker at launch, and each time it returns to the foreground with no workout in progress. A new version installs in the background and takes over only when no workout is in progress. [Test: `updates.test.mjs`; `new-version.spec.mjs`.]
- **H10.** Every build changes the bytes of `sw.js` itself (a stamped build value). [Test: `offline-list.test.mjs`.]

**Time in the background**

- **H11.** iOS freezes or closes a web app in the background. Nothing relies on running there: times come from `Date.now()`, and the app re-reads the clock on `visibilitychange` and `pageshow`. [Test: `session.test.mjs`; `player.spec.mjs`, "a rest that ended while he was away".]

**No sound (§7)**

- **H12.** No audio at all: no `AudioContext`, no speech, no `<audio>` or `<video>` element and no sound or video file. So the app never touches the phone's audio session and never interrupts his music. [Test: `shell.test.mjs`, "no sound of any kind".]

**Screen wake lock**

- **H13.** The Screen Wake Lock API is feature-detected, held while the player is on screen and asked for again each time the app becomes visible, and let go when the workout ends or the app goes out of sight. It works in a Home Screen web app from iOS 18.4. Where the request fails the app does nothing: no video, audio or other trick holds the screen awake. [Code: `js/platform/wake-lock.js`; **(phone)**.]

## 5. Sources

These were read for the earlier app's quality bar on 2026-11-09 and carried over; they were not read again for this one.

| Source | Dated | Used for |
|---|---|---|
| WebKit blog, *WebKit Features in Safari 16.4* | 27 Mar 2023 | H13: Screen Wake Lock arrives in 16.4. |
| Apple, *Safari 18.4 Release Notes* | 31 Mar 2025 | H13: the Wake Lock API fixed for Home Screen web apps. |
| WebKit bugs 254545 and 255363 (wake lock in Home Screen web apps; asking again after `visibilitychange`) | fixed 2025 and Apr 2023 | H13. |
| WebKit blog, *News from WWDC25: WebKit in Safari 26 beta* | 9 Jun 2025 | H1, H3: every site added to the Home Screen opens as a web app; the manifest still supplies name, icons and display. |
| WebKit blog, *Updates to Storage Policy* | 10 Aug 2023 | H7: eviction, and `persist()` granted by heuristics such as being a Home Screen web app. |
| firt.dev, *iOS PWA compatibility notes* | updated 13 Oct 2026 | H2, H3, H4: `apple-touch-icon` overrides manifest icons; maskable icons ignored; the startup image is the only launch screen; `black-translucent` is the only full-screen status bar; separate storage. |
| WebKit bug 311569, white full-screen flash after cold start | filed 6 Apr 2026 | H5. |
| WebKit bug 301994, status bar strip and zero top inset in Home Screen web apps | reopened 4 Aug 2026 | H6. |
| WebKit bug 199110, installed web app serves stale assets | fixed in iOS 16.0 | H9: update checks are reliable from iOS 16. |
| Vercel, *Web Interface Guidelines*, `github.com/vercel-labs/web-interface-guidelines` | read 9 Nov 2026 | D10, D18, D19, D21, D22, D24, D28, A3, A5, H1: 44 px targets, `touch-action: manipulation`, never disable zoom, animate only `transform` and `opacity`, reduced motion, tabular numerals, `theme-color`, `color-scheme`, safe areas, named icon buttons, a recovery path on every screen. |
| Anthropic, `frontend-design` skill, `github.com/anthropics/skills` | commit 2c5958e | D8, D11: the looks generated interfaces cluster around, and the template chrome to avoid. |
| K. Ganglani, *Vibe coding tech debt audit* | 1 Sep 2026 | C3, C4, C8, C16: dead code, duplicated logic, empty `catch` blocks, calls to APIs that do not exist. |
