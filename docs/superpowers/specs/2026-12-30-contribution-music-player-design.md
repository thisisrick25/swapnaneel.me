# Contribution music player (popup) design

## Intent

Clicking one day of the Activity calendar five times quickly opens a full-screen
popup that plays the year as a song, the way GitLab's `contributionMusicEasterEgg`
does on a profile. It is a hidden extra for visitors to the home page. It builds on
the in-place song already on `feat/contribution-music`.

## Source

GitLab `app/assets/javascripts/easter_eggs/contribution_music/` at
`gitlab-org/gitlab@c1d6307db035e16ac4318614f5bdfdae10c1e6ee` (MIT Expat):
`components/contribution_music_app.vue`, `trigger.js`, `constants.js`, `utils.js`
(`pickVariant`), `video.js` (`monthLabels`), `empty_wave.js`. Local copies are in
`C:\Users\swapn\AppData\Local\Temp\opencode\gitlab-contribution-music\`.

## What the visitor gets

- **Trigger:** five clicks on one day, each under a second after the last. Every
  click still plays its climbing note. The fifth opens the popup and stops a song
  that is playing on the calendar. It works without audio support and on quiet years.
- **Entrance:** a dark full-screen popup. The header, the name, the message, the
  graph and the controls fade up 0.5rem over 450ms ease-out, delayed 0, 80, 160,
  250 and 400ms. Each week of the graph follows 10ms after the one before it.
- **First screen:** "N contributions in one year." with the number in a gradient,
  "They didn't just show up. They shipped." when N is 50 or more, the line "We
  turned it into a song. Key of K. S scale. B BPM. Theirs alone.", and a Play button
  that has focus.
- **Playing:** a large copy of the year. A 1px playhead sweeps it, active days glow
  as it passes and stay lit, and the song loops. Below it sit the stamp
  "/ K S · B BPM" and a round Play/Pause button. Pause stops the song; Play starts
  it from the beginning. Lit days hold for 2s after a stop and fade back over 1.5s.
- **Narrow screens:** when a week would be under 16px wide, weeks are 30px wide and
  the graph slides under a playhead fixed at the centre, with faded edges.
- **Source:** the popup shows whichever of GitHub or GitLab the calendar is showing,
  titled "The sound of GitHub" or "The sound of GitLab", with that source's icon.
- **Quiet years and no audio:** under four active days it shows "Hear that? Neither
  do I." over the dimmed graph; without Web Audio it shows "This browser can't play
  audio."
- **Closing:** the Close button or Escape closes it and stops the music. Leaving
  the page closes it too.
- **Reduced motion:** nothing fades up, and the playhead steps week by week.

## Non-goals

Video download, QR code, copy link, the `?play` share URL, GitLab's event promo,
the spectrum bars behind the play button, "Play it again", and keyboard navigation
and tooltips on the popup's day squares (the graph is one labelled image).

## Constraints

- No new dependencies. No `AudioContext` before a click.
- GitLab's numbers, timings and strings are ported unchanged.
- Each ported file names its GitLab source, the commit and
  `lib/contributionMusic/LICENSE.gitlab.txt`.
- Next.js 16 with Cache Components: leaving the page hides it and keeps its state,
  so open/playing state must be reset when the page is hidden.

## Approaches

1. **Native `<dialog>` with `showModal()` and CSS keyframes (picked).** The browser
   supplies the focus trap, Escape, the inert page behind and the top layer.
   GitLab's entrance is a CSS keyframe, so it ports as written.
2. **Portal plus `motion/react`.** The site already ships `motion`, but the focus
   trap, Escape and background inertness would all be hand-written.
3. **A separate `/song` route.** Shareable, but it is not a popup and loses the
   calendar underneath.

## My calls

- **Wording is GitLab's "someone else's profile" variant**, because visitors are
  not the owner: "They shipped", "Theirs alone", "@thisisrick25's year, merged."
- **GitLab colours are GitLab's player theme unchanged:** background `#18171d`,
  purple squares, days lit in cream, orange, red and purple.
- **GitHub colours are mine:** background `#0d1117`, GitHub's dark greens
  (`#161b22 #0e4429 #006d32 #26a641 #39d353`), days lit in `#56d364 #7ee787
  #aff5b4 #f0fff4`, accent `#56d364`.
- **The popup is dark in both site themes**, as GitLab's is.
- **The count is the sum of the days shown**, as in GitLab.
- **Name, handle and picture** come from `siteMetadata.author`, `GIT_USERNAME` and
  `/avatar.svg`.
- **The popup's code loads on first open**, so the home page does not carry it.
- **No closing animation.**

## Left to the builder

Class names, the exact split between the component and its helpers, and how the
popup's lit-week state is stored.
