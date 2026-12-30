# Contribution Music Player (Popup) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Five quick clicks on one day of the Activity calendar open a full-screen popup that plays the year as a looping song, with GitLab's staggered entrance animation.

**Architecture:** A pure player model holds the popup's text, colours, month labels and graph placement, and is tested under `node --test`. A client component renders a native `<dialog>` with its own looping player. The existing hook reports the fifth click and owns the open state.

**Tech Stack:** Next.js 16 (Cache Components), React 19 with React Compiler, TypeScript, native `<dialog>`, CSS keyframes, Web Audio, Web Animations, `node --test`. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-30-contribution-music-player-design.md`

**Source to port:** `C:\Users\swapn\AppData\Local\Temp\opencode\gitlab-contribution-music\app\assets\javascripts\easter_eggs\contribution_music\` (`components/contribution_music_app.vue`, `trigger.js`, `constants.js`, `utils.js`, `video.js`, `empty_wave.js`), from `gitlab-org/gitlab@c1d6307db035e16ac4318614f5bdfdae10c1e6ee`.

## Global Constraints

- Read `node_modules/next/dist/docs/01-app/02-guides/lazy-loading.md` before using `next/dynamic` (`AGENTS.md`).
- No new dependencies. No `AudioContext` before a click.
- GitLab's numbers, timings and strings are ported unchanged.
- Each ported file starts with a header naming its GitLab source path, the commit SHA and `lib/contributionMusic/LICENSE.gitlab.txt`.
- Wording is GitLab's "other profile" variant, with `@thisisrick25` as the user.
- The popup is dark in both site themes.
- `npm run lint` is broken in this repo (`next lint` is gone in Next 16). Lint with `npx eslint -c "C:\Users\swapn\AppData\Local\Temp\opencode\eslint.contribution-music.config.mjs" <files>`.
- Work on `feat/contribution-music`; commit messages use `feat:` / `fix:`.

## Review Focus

- **Dev Strict Mode double mount:** the popup stays open after the effect that calls `showModal()` runs twice. Checked in Task 2.
- **Leaving the page with the popup open:** after browser Back and return, there is no open popup, no sound and the Play button is reset. Checked in Task 3.
- **Reduced motion:** every part of the popup is visible at once; nothing waits out its delay invisibly. Checked in Task 2.
- **Narrow screen:** at 375px wide the graph scrolls under a centred playhead and the page behind does not scroll. Checked in Task 3.
- **Quiet year or no audio:** the fifth click still opens the popup, which shows the silent screen and no Play button. Tested in Task 1 (`playerState`), checked in Task 2.

---

### Task 1: Player model

**Files:**
- Create: `lib/contributionMusic/playerModel.ts`
- Modify: `lib/contributionMusic/song.ts` (`SCALES`, `CLICKS_TO_RESET`, `advanceStreak`)
- Test: `tests/contribution-music-player.test.cjs`, `tests/contribution-music.test.cjs`

**Interfaces:**
- Consumes: `ContributionWeek` (type only); `deriveSettings`, `countActiveDays`, `SCALES`, `MIN_ACTIVE_DAYS` from `./song`.
- Produces, from `song.ts`:
  - `SCALES[n].text`: `'Major pentatonic'`, `'Minor pentatonic'`, `'Egyptian'`, `'Yo (Japanese)'`
  - `advanceStreak(streak, key, now): { streak: Streak; step: number; opens: boolean }`
- Produces, from `playerModel.ts`:
  - `type Source = 'github' | 'gitlab'`
  - `type PlayerTheme = { title: string; background: string; text: string; muted: string; body: string; accent: string; cells: string[]; lit: (string | null)[]; countGradient: string }`
  - `PLAYER_THEMES: Record<Source, PlayerTheme>`
  - `KEYS: string[]`, `ENTER_DELAYS`, `MIN_SHIPPED_CONTRIBUTIONS = 50`, `BRAND_HOLD_MS = 2000`, `BRAND_FADE_MS = 1500`, `SCROLLING_WEEK_WIDTH = 30`
  - `PLAYER_TEXT` (the strings listed in Step 3)
  - `weekEnterDelay(weekIndex: number): number`
  - `totalContributions(weeks: ContributionWeek[]): number`
  - `countParts(total: number): { text: string; isDigits: boolean }[]`
  - `type SongFacts = { key: string; scale: string; bpm: number }`
  - `songFacts(weeks: ContributionWeek[]): SongFacts | null`
  - `stamp(facts: SongFacts): string`
  - `pickVariant<T>(variants: T[], seed: string): T`
  - `songMessage({ username, weeks }: { username: string; weeks: ContributionWeek[] }): string`
  - `monthMarkers(weeks: ContributionWeek[]): { weekIndex: number; month: number; left: string }[]`
  - `isFullGraph({ graphWidth, weekCount }): boolean`
  - `graphPlacement({ position, graphWidth, trackWidth, trackLeft, weekCount }): { trackShift: number | null; playheadLeft: string }`
  - `playerState({ hasAudio, weeks }: { hasAudio: boolean; weeks: ContributionWeek[] }): 'unsupported' | 'empty' | 'ready'`

- [ ] **Step 1: Write the failing tests.** Load `playerModel.ts` the way `tests/contribution-music-playback.test.cjs` loads a module (transpile, `vm`, `require('./song')` resolved to the transpiled `song.ts`). Reuse the `twoWeeks` / `allActiveAt` shape from `tests/contribution-music.test.cjs` (`2026-03-01` is a Sunday). Assert:
  - In `tests/contribution-music.test.cjs`: five clicks on one key at 0, 500, 900, 1300, 1700 ms give `opens` false, false, false, false, true; a click on another key gives `opens: false`. `SCALES.map(s => s.text)` equals the four texts above.
  - `pickVariant(['a','b','c','d','e'], 'a')` is `'c'`; seed `'ab'` gives `'a'`; seed `'abc'` gives `'e'`.
  - `songMessage` with username `a` and one day of count 1 is `"@a's contributions, remixed."`; with one day of count 0 it is `"@a's year, merged."`.
  - `songFacts` on 14 level-1 days is `{ key: 'D', scale: 'Minor pentatonic', bpm: 95 }`; on an empty calendar it is `null`.
  - `stamp({ key: 'D', scale: 'Minor pentatonic', bpm: 95 })` is `'/ D Minor pentatonic · 95 BPM'`.
  - `totalContributions` on 14 days of count 1 is 14.
  - `countParts(1234)` is `[{ text: '1', isDigits: true }, { text: ',', isDigits: false }, { text: '234', isDigits: true }]`; `countParts(7)` is one digits part.
  - `weekEnterDelay(0) === 250` and `weekEnterDelay(52) === 770`.
  - `monthMarkers` on the two weeks from `2026-03-01` is `[{ weekIndex: 0, month: 2, left: '0%' }]`.
  - `monthMarkers` on the weeks starting `2026-02-22` and `2026-03-01` is `[{ weekIndex: 1, month: 2, left: '50%' }]` (February is dropped: the next label is one week away).
  - `monthMarkers` gives the same result with `process.env.TZ = 'America/Los_Angeles'`.
  - `isFullGraph({ graphWidth: 848, weekCount: 53 })` is true; with 847 it is false.
  - `graphPlacement` full: `{ position: 0.5, graphWidth: 1060, trackWidth: 1000, trackLeft: 30, weekCount: 53 }` gives `{ trackShift: null, playheadLeft: '530px' }`.
  - `graphPlacement` scrolling: `{ position: 0.5, graphWidth: 400, trackWidth: 1590, trackLeft: 0, weekCount: 53 }` gives `{ trackShift: -595, playheadLeft: '50%' }`.
  - `playerState`: no audio gives `'unsupported'`; audio with 3 active days gives `'empty'`; audio with 4 gives `'ready'`.
  - `PLAYER_THEMES.gitlab.cells` equals `['#28272d','#483698','#6a54c0','#927cd7','#c9beef']` and `PLAYER_THEMES.gitlab.lit` equals `[null,'#fdf0d5','#fb8017','#f15168','#7862c8']`.
- [ ] **Step 2: Run `npm test`.** Expected: the new file fails because `playerModel.ts` does not exist, and the `opens` and `text` assertions fail.
- [ ] **Step 3: Implement.**
  - `song.ts`: add `text` to each scale, rename `CLICKS_TO_RESET` to `CLICKS_TO_OPEN`, return `opens: clicks === CLICKS_TO_OPEN`.
  - `KEYS`: `['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B']`. `ENTER_DELAYS`: `{ header: 0, byline: 80, message: 160, graph: 250, controls: 400 }`; week stagger 10 ms.
  - `PLAYER_THEMES.gitlab`: title `'The sound of GitLab'`, background `#18171d`, text `#f7f7f5`, muted `#8a8888`, body `#c1bfbe`, accent `#fb8017`, the cells and lit above, gradient `linear-gradient(90deg, #fdf0d5, #fb8017 35%, #f15168 70%, #7862c8)`.
  - `PLAYER_THEMES.github`: title `'The sound of GitHub'`, background `#0d1117`, text `#f0f6fc`, muted `#8b949e`, body `#c9d1d9`, accent `#56d364`, cells `['#161b22','#0e4429','#006d32','#26a641','#39d353']`, lit `[null,'#56d364','#7ee787','#aff5b4','#f0fff4']`, gradient `linear-gradient(90deg, #f0fff4, #aff5b4 35%, #56d364 70%, #2ea043)`.
  - `PLAYER_TEXT`, copied from GitLab `constants.js`: `leadOne` `'contribution in one year.'`, `leadMany` `'contributions in one year.'`, `shipped` `"They didn't just show up. They shipped."`, tune sentence pieces for `'We turned it into a song. Key of %{key}. %{scale} scale. %{bpm}\u00a0BPM. Theirs alone.'`, `play` `'Play'`, `pause` `'Pause'`, `close` `'Close'`, `graphLabel` `'Contribution activity for the last 12 months'`, `emptyTitle` `'Hear that? Neither do I.'`, `emptyDescription` `"%{user} doesn't have enough contributions in the last year to play."`, `unsupportedTitle` `"This browser can't play audio."`, `unsupportedDescription` `'Audio might be turned off in your browser settings or by an extension.'`, `title` `"%{name}'s contribution song"`.
  - `pickVariant` is GitLab's `utils.js` lines 123–127 unchanged. `songMessage` uses seed `` `${username}:${counts.join(',')}` `` over GitLab's five `videoMessages`, taking `other` (with `@username`) where a variant has one, else `own`.
  - `monthMarkers` follows `video.js` `monthLabels` plus the vue's three-week filter (`monthMarkers`, lines 466–480), reading day and month from the `YYYY-MM-DD` string.
  - `graphPlacement` follows the vue's `positionGraph` (lines 719–736); `isFullGraph` uses 16 px per week.
- [ ] **Step 4: Run `npm test`.** Expected: all pass.
- [ ] **Step 5: Commit** `feat: add contribution music player model`.

### Task 2: Popup, entrance and first screen

**Files:**
- Create: `components/contributionPlayer.tsx`
- Create: `lib/contributionMusic/emptyWave.ts`
- Modify: `components/useContributionMusic.ts`, `components/contributionGraph.tsx`, `app/globals.css`
- Test: `tests/contribution-music-playback.test.cjs`

**Interfaces:**
- Consumes: everything Task 1 produces; `siteMetadata.author` from `@/utils/siteMetadata`; `GIT_USERNAME` from `@/lib/constants`; `/avatar.svg`.
- Produces:
  - `drawEmptyWave(canvas: HTMLCanvasElement): void`
  - `useContributionMusic(...)` additionally returns `isPlayerOpen: boolean` and `closePlayer(): void`
  - `default export ContributionPlayer({ source, weeks, onClose }: { source: Source; weeks: ContributionWeek[]; onClose(): void })`

- [ ] **Step 1: Write the failing test for `emptyWave.ts`.** With a fake canvas (`clientWidth` 100, `clientHeight` 50, a 2D context recording `fillRect` calls) and `devicePixelRatio` 2: `drawEmptyWave` sets `canvas.width === 200` and `canvas.height === 100`, calls `clearRect` once, and draws at least one rect; two calls draw identical rects (the wave is deterministic).
- [ ] **Step 2: Run `npm test`.** Expected: fails because `emptyWave.ts` does not exist.
- [ ] **Step 3: Port `empty_wave.js` to `emptyWave.ts`.** Keep every constant, `noise`, `ribbonAt`, `shade`, `paintWave` and `drawEmptyWave`; leave out `createWaveCanvas`. Run `npm test`. Expected: all pass.
- [ ] **Step 4: Change the hook.**
  - `playDayTone` advances the streak whether or not audio is supported, and plays the tone only when it is.
  - When `opens` is true it stops the calendar song and sets `isPlayerOpen`.
  - `closePlayer` clears it. The existing `[weeks]` layout cleanup clears it too, so leaving the page or switching source closes the popup.
- [ ] **Step 5: Write the component.**
  - A `<dialog>` opened with `showModal()` in a layout effect; `aria-label` from `PLAYER_TEXT.title` with `siteMetadata.author`.
  - Its `close` event calls `onClose` only when `!dialog.open`, so a Strict Mode remount does not close it.
  - Theme colours go on the dialog as CSS variables from `PLAYER_THEMES[source]`.
  - Children, each with the enter class and its delay from `ENTER_DELAYS`: empty-wave canvas (no enter; redrawn on resize; opacity 0.4 and `translateY(-40%)` unless the state is silent); header (source icon at 20px, `/`, title, Close button); byline (64px `/avatar.svg`, author, `@GIT_USERNAME`); then the intro or the silent screen.
  - Intro (state `'ready'`, not started): lead line with `countParts` (digits monospace, gradient text), shipped line when the total is at least 50, tune line with key, scale and BPM in accent monospace, and a Play button that receives focus after `showModal()`. Play does nothing yet beyond switching to the playing screen placeholder.
  - Silent screen (`'empty'` or `'unsupported'`): the title and description from `PLAYER_TEXT`.
- [ ] **Step 6: Add the CSS.** Port the vue's styles (lines 1187–1345) for the enter keyframes, the intro, the lead, the count and the body lines. Add `animation: none` for the enter class under `prefers-reduced-motion`. The dialog fills the viewport (`100dvh`, no border, no margin, no max size); `html:has(dialog[open])` stops the page scrolling.
- [ ] **Step 7: Wire the calendar.** `contributionGraph.tsx` loads the component with `next/dynamic` (`ssr: false`) and renders it while `isPlayerOpen`, passing `source`, `data.weeks` and `closePlayer`.
- [ ] **Step 8: Run `npx tsc --noEmit`, eslint on the touched files, `npm test` and `npm run build`.** Expected: all pass.
- [ ] **Step 9: Check in the browser with `npm run dev`.** For each of GitHub and GitLab confirm:
  - Four quick clicks open nothing; the fifth opens the popup and the notes climb.
  - Five slow clicks (over a second apart) open nothing.
  - A song playing on the calendar stops when the popup opens.
  - Parts fade up in order (computed `animation-delay` 0, 80, 160, 250, 400 ms).
  - The count matches the sum of the calendar's days, and the Play button has focus.
  - Escape and the Close button both close it; the page behind does not scroll while it is open.
  - With reduced motion emulated, everything is visible immediately.
  - With `AudioContext` removed, the popup shows "This browser can't play audio."
  - No console errors or hydration warnings.
- [ ] **Step 10: Commit** `feat: open the contribution song popup on five clicks`.

### Task 3: Playing screen

**Files:**
- Modify: `components/contributionPlayer.tsx`, `app/globals.css`

**Interfaces:**
- Consumes: `createPlayer` from `synth.ts`; `buildSong` from `song.ts`; `glowCell`, `GLOW_STOPS` from `glow.ts`; `monthMarkers`, `graphPlacement`, `isFullGraph`, `weekEnterDelay`, `songMessage`, `songFacts`, `stamp`, `BRAND_HOLD_MS`, `BRAND_FADE_MS`, `SCROLLING_WEEK_WIDTH` from Task 1.
- Produces: nothing new for other files.

- [ ] **Step 1: Build the playing screen**, following the vue's template lines 996–1107 and methods `restart`, `toggle`, `shimmerWeek`, `markPassed`, `resetColors`, `fadeColors`, `onGraphResize`, `positionGraph`.
  - The intro's Play button switches to this screen, starts the song with `loop: true` and moves focus to the round button.
  - Above the graph: `songMessage` in an `aria-live="polite"` region.
  - Graph: `role="img"` with `PLAYER_TEXT.graphLabel`; month labels from `monthMarkers`; week columns with `weekEnterDelay`; squares placed by weekday, coloured `theme.cells[level]`, radius 12%, gap `0.2cqw`.
  - Each active day glows with `glowCell` (`stops: GLOW_STOPS[source]`, `color: theme.lit[level]`), and its week stays lit once the glow ends.
  - Lit weeks reset on restart. After a stop they hold `BRAND_HOLD_MS`, then fade over `BRAND_FADE_MS`.
  - Playhead: 1px, accent colour, shown while playing or whenever the graph scrolls; placed with `graphPlacement`. A `ResizeObserver` on the graph re-places it.
  - Full graph: track `max-width: min(2400px, <weeks × 5>vh)`, centred. Scrolling graph: track `width: <weeks × 30>px` with the edge-fade mask.
  - Under `prefers-reduced-motion`, place the playhead per column instead of per frame.
  - Below: the stamp (accent, 0.7 opacity, monospace), then a round 44px button labelled `Play` / `Pause`. Pause stops; Play restarts from the beginning.
  - Silent states show the same graph at 0.05 opacity under the silent text, with no playhead, stamp or button.
  - Closing the popup, or the component unmounting, destroys the player and clears the timers.
- [ ] **Step 2: Run `npx tsc --noEmit`, eslint on the touched files, `npm test` and `npm run build`.** Expected: all pass.
- [ ] **Step 3: Check in the browser.** For each of GitHub and GitLab confirm:
  - Play starts the song; the playhead sweeps; days glow and stay lit; the song loops past the end.
  - Pause silences it; lit days fade back after about 2 s; Play starts again from the left.
  - Close and Escape silence it (no new oscillators afterwards).
  - At 375px wide the graph slides under a centred playhead.
  - Resizing between wide and narrow mid-song keeps the playhead on the current week.
  - With reduced motion, the playhead steps.
  - Browser Back while playing, then forward: no popup, no sound, calendar Play button reset.
  - Weeks ripple in left to right (computed delays 250, 260, 270 ms…).
  - No console errors.
- [ ] **Step 4: Commit** `feat: play the year in the contribution song popup`.
