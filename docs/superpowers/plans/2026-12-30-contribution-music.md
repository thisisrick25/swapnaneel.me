# Contribution Music Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Activity calendar plays its year as music, for both the GitHub and GitLab views, using GitLab's contribution-music algorithm and synth.

**Architecture:** A pure song model turns the weeks the calendar already has into note columns. A Web Audio synth ported from GitLab plays them. A client hook drives the play button, playhead, glow and click tones in `components/contributionGraph.tsx`.

**Tech Stack:** Next.js 16, React 19 with React Compiler, TypeScript, Web Audio API, Web Animations API, `node --test`. No new dependencies.

**Spec:** the design approved in conversation, summarised here. There is no separate spec file.

- Port GitLab's contribution music to the home-page Activity calendar, for both the GitHub and GitLab views.
- A play button beside the legend plays the year once, left to right, one week per step.
- A playhead line sweeps across the calendar and active days glow as it passes.
- Clicking a day plays that day's note; quick repeat clicks climb the scale.
- The song follows whichever of GitHub or GitLab is showing and stops when the view switches.
- The sound uses the levels the calendar already shows.
- The button is hidden with fewer than four active days or without audio support.
- Under reduced motion the playhead steps per column.
- Not included: the full-screen player, video, QR code, five-click open, feature flag and GitLab.com gate.

**Source to port:** `https://gitlab.com/gitlab-org/gitlab/-/raw/c1d6307db035e16ac4318614f5bdfdae10c1e6ee/app/assets/javascripts/easter_eggs/contribution_music/<file>`.

## Global Constraints

- Read the client-component guide in `node_modules/next/dist/docs/` before writing code (`AGENTS.md`).
- Port GitLab's numbers and formulas unchanged; replace `lodash-es` `times`/`clamp` with local helpers.
- Use the levels the calendar already shows (`day.level`), not GitLab's 1–9/10–19/20–29/30+ thresholds.
- Create an `AudioContext` only inside a click handler, never on mount.
- No full-screen player, video, QR, feature flag or GitLab.com gate.
- Each ported file starts with a header naming its GitLab source path, the commit SHA and `lib/contributionMusic/LICENSE.gitlab.txt`.
- Work on branch `feat/contribution-music`; commit messages use the repo's `feat:` / `fix:` style.

## Decisions beyond the approved design

- **Row comes from the date's weekday, not its position in the week.** A short first week would otherwise play its days on the wrong rows.
- **Glow settles back to the square's own colour.** GitLab recolours passed days in its brand palette; dropped so GitHub stays green.
- **Glow and playhead colours per source.** GitLab keeps GitLab's `#fdf0d5` / `#f7b951` / `#fb8017`; GitHub uses `#f0fff4` / `#9be9a8` / `#56d364`.
- **Click streak resets after the fifth click.** GitLab opens its player there; resetting keeps the climb to the same five notes.
- **Dropped from the synth:** the analyser, `readSpectrum` and `connectOutput`, which only serve the visualizer and video.

## Review Focus

- **Short first week (GitHub):** a week holding only Wed–Sat plays on rows 3–6. Tested in Task 1.
- **Timezones:** month and weekday are read from the `YYYY-MM-DD` string in UTC, so the song is the same for every visitor. Tested in Task 1.
- **Fewer than four active days:** no play button; clicking a day still plays a note in C major pentatonic. Tested in Task 1.
- **Switching source or leaving the page mid-song:** audio stops and the playhead disappears. Checked in Task 3.
- **Late callbacks and resize:** a stop pressed before the async start resolves leaves nothing playing, and the playhead stays aligned when the window resizes. Checked in Task 3.

---

### Task 1: Song model

**Files:**
- Create: `lib/contributionMusic/song.ts`
- Create: `lib/contributionMusic/LICENSE.gitlab.txt` (the MIT Expat text with "Copyright (c) 2011-present GitLab Inc.")
- Test: `tests/contribution-music.test.cjs`

**Interfaces:**
- Consumes: `ContributionWeek`, `ContributionDay` from `@/utils/getContributionCalendar`, as a type-only import so the file has no runtime imports.
- Produces:
  - `VOICES`, `SCALES` (the four anhemitonic scales in GitLab's order, `majorPentatonic` first), `BRIGHT_DECAY = 0.4`, `GATE = 0.85`, `RELEASE`, `MIN_ACTIVE_DAYS = 4`, `COLUMNS_PER_BEAT = 2`
  - `type Voice`, `type Note = { frequency: number; voice: Voice; columnGain?: number }`, `type SongSettings = { musicKey: number; scale: string; bpm: number }`
  - `midiToFrequency(midi: number): number`
  - `weekdayOf(date: string): number`
  - `countActiveDays(weeks: ContributionWeek[]): number`
  - `buildPitches({ intervals, keyOffset, degreeOffset? }): number[]`
  - `deriveSettings(weeks: ContributionWeek[]): SongSettings | null`
  - `toColumns({ weeks, intervals, keyOffset }): Note[][]`
  - `buildSong(weeks: ContributionWeek[]): { columns: Note[][]; columnsPerSecond: number } | null`
  - `toneFor({ weeks, date, step }: { weeks: ContributionWeek[]; date: string; step: number }): Note[][]`
  - `advanceStreak(streak: Streak, key: string, now: number): { streak: Streak; step: number }` with `type Streak = { key: string | null; clicks: number; at: number }`

- [ ] **Step 1: Write the failing tests.** Load `song.ts` the way `tests/contribution-calendar-cache.test.cjs` does (`ts.transpileModule` plus `vm`, no `require` stub needed). `2026-03-01` is a Sunday. Assert:
  - `midiToFrequency(69) === 440`, and `midiToFrequency(48)` is within 0.001 of `130.8128`.
  - `weekdayOf('2026-03-01') === 0` and `weekdayOf('2026-03-04') === 3`.
  - `buildPitches({ intervals: [0,2,4,7,9], keyOffset: 0 })` equals `[76,72,67,62,57,52,48]`; with `keyOffset: 7` it equals `[71,67,62,57,52,47,43]`.
  - `buildPitches({ intervals: [0,2,4,7,9], keyOffset: 0, degreeOffset: -2 })[6] === 43`.
  - 14 days `2026-03-01`…`2026-03-14`, all count 1 level 1: `deriveSettings` equals `{ musicKey: 2, scale: 'minorPentatonic', bpm: 95 }`.
  - Same days at level 2 give `scale: 'yo'`; at level 3 give `'majorPentatonic'`.
  - Same days with only one active: `bpm === 196`. With none active: `null`.
  - Weeks whose Sundays have counts 1, 5 and 10 (level 1, nothing else): `toColumns` with major pentatonic, key 0 gives one note per column at `midiToFrequency` of 74, 76 and 79, each with `voice === VOICES[1]` and `columnGain === 1`.
  - A week with two active days gives `columnGain` within 1e-9 of `1 / Math.sqrt(2)`; an empty week gives `[]`.
  - A week holding only `2026-03-04` (level 1): its note is `midiToFrequency(62)`, not 76.
  - `buildSong` on the 14 level-1 days has `columnsPerSecond` within 1e-9 of `(95 / 60) * 2` and 2 columns; on an empty calendar it is `null`.
  - `toneFor` on an empty calendar for `2026-03-04`: step 0 gives `[[{ frequency: midiToFrequency(62), voice: VOICES[2] }]]`; step 1 gives `midiToFrequency(64)`.
  - `advanceStreak`: same key at 0, 500, 900, 1300, 1700 ms gives steps 0–4; the next click gives 0. A gap of 1000 ms or more, or a different key, gives 0.
  - `countActiveDays` counts days with `count > 0`.
- [ ] **Step 2: Run `npm test`.** Expected: the new file fails because `lib/contributionMusic/song.ts` does not exist.
- [ ] **Step 3: Implement `song.ts`.** Port `constants.js` (only the values listed above plus the derive constants) and `utils.js` `buildPitches`, `busiestMonth`, `deriveSettings`, `weekShifts`, `toColumns`. Changes from GitLab: weeks are `{ days }[]`; the row is `weekdayOf(day.date)`; the month is `Number(date.slice(5, 7)) - 1`. `toneFor` follows `trigger.js` `playTone`, falling back to `SCALES[0]` and key 0. `advanceStreak` follows the `trigger.js` click handler with a 1000 ms window and reset after 5.
- [ ] **Step 4: Run `npm test`.** Expected: all tests pass, including the two existing calendar tests.
- [ ] **Step 5: Commit** `feat: add contribution music song model`.

### Task 2: Synth and glow

**Files:**
- Create: `lib/contributionMusic/synth.ts`
- Create: `lib/contributionMusic/glow.ts`

**Interfaces:**
- Consumes: `Note`, `BRIGHT_DECAY`, `GATE`, `RELEASE` from Task 1.
- Produces:
  - `isAudioSupported(): boolean`
  - `createPlayer({ onColumn, onPosition, onEnd }): { start({ columns, columnsPerSecond, loop }): Promise<void>; stop(): void; destroy(): void }`
  - `GLOW_STOPS: Record<'github' | 'gitlab', GlowStop[]>` and `PLAYHEAD_COLOR: Record<'github' | 'gitlab', string>` (`#56d364`, `#fb8017`)
  - `glowCell(element: HTMLElement, { level, color, stops, columnMs, step, reducedMotion }): Animation`

- [ ] **Step 1: Port `synth.js` to `synth.ts`.** Keep every constant, `loudness`, `softClipCurve`, `buildChain`, `playNote`, `schedule`, `stop`, `followAudioClock` and `start` as they are. Remove the analyser, `readSpectrum` and `connectOutput`; connect the shaper to `context.destination`. `midiToFrequency` now lives in `song.ts`.
- [ ] **Step 2: Port `glowCell` from `shimmer.js` to `glow.ts`.** Keep `STRENGTH` and `GLOW_COLUMNS = 2`; take the gradient stops as a parameter instead of the fixed `GLOW`; leave out `drawGlow`.
- [ ] **Step 3: Run `npx tsc --noEmit` and `npm run lint`.** Expected: no errors.
- [ ] **Step 4: Commit** `feat: port contribution music synth and glow`.

### Task 3: Play button, playhead and click tones

**Files:**
- Create: `components/useContributionMusic.ts`
- Modify: `components/contributionGraph.tsx`
- Modify: `app/globals.css` (calendar section, lines 342–472)

**Interfaces:**
- Consumes: everything Tasks 1 and 2 produce.
- Produces: `useContributionMusic({ weeks, source, gridRef }): { canPlay: boolean; isPlaying: boolean; toggle(): void; playDayTone(date: string): void; playheadRef }`

- [ ] **Step 1: Write the hook.**
  - `canPlay` is true when audio is supported and `countActiveDays(weeks) >= MIN_ACTIVE_DAYS`; it is false on the server and on first render (`useSyncExternalStore` with a `false` server snapshot).
  - `toggle` starts `buildSong(weeks)` with `loop: false`, or stops it.
  - The song and the click tones use two separate players, both created lazily on first click and destroyed on unmount.
  - Playhead position follows GitLab's `measure` and `frontAt` in `vue_in_place.js`: unrounded `getBoundingClientRect` lefts per week, averaged step, `left = front - 1px`, and a `ResizeObserver` that re-measures.
  - Under `prefers-reduced-motion`, move the playhead per column in `onColumn` instead of per frame.
  - `onColumn` calls `glowCell` on that week's squares with `level > 0`, passing the square's computed background as `color`.
  - Ignore player callbacks once stopped. Stop when `weeks` changes.
  - `playDayTone` calls `advanceStreak`, then starts `toneFor(...)` with `columnsPerSecond: 1 / 1.5`, `loop: false`.
- [ ] **Step 2: Wire the component.**
  - Put a ref on `.contribution-grid` and render the playhead `<div>` inside it only while playing (2px wide, full height, `z-index: 2`, `pointer-events: none`, `aria-hidden`).
  - Add `onClick={() => playDayTone(day.date)}` to each square.
  - When `canPlay`, render a `<button type="button">` before "Less", followed by a 1px divider. It looks like a legend square (10.5px) with GitLab's 7px glyph: polygon `1,0 7,3.5 1,7` for play, a 6px rect for stop.
  - `aria-label` is "Play contribution song" or "Stop contribution song", with `aria-pressed`. Give it a hit area of at least 24×24px.
- [ ] **Step 3: Add the CSS.** `.contribution-grid` gets `position: relative`; squares in the grid get `cursor: pointer`; add the play-button and playhead rules beside the legend rules.
- [ ] **Step 4: Run `npx tsc --noEmit`, `npm run lint`, `npm test` and `npm run build`.** Expected: all pass.
- [ ] **Step 5: Check in the browser with `npm run dev`.** For each of GitHub and GitLab, confirm:
  - Play sweeps once left to right and the button returns to play at the end.
  - Stop mid-song silences it and removes the playhead.
  - Switching source mid-song stops it.
  - Clicking a day plays a note, and quick repeat clicks climb.
  - Resizing mid-song keeps the playhead on the columns.
  - With reduced motion emulated, the playhead steps.
  - No hydration warning in the console.
- [ ] **Step 6: Commit** `feat: play the contribution calendar as music`.
