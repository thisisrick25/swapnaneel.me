"use client"

// The player is adapted from GitLab's contribution music:
// app/assets/javascripts/easter_eggs/contribution_music/components/contribution_music_app.vue
// at gitlab-org/gitlab@c1d6307db035e16ac4318614f5bdfdae10c1e6ee.
// Copyright (c) 2011-present GitLab Inc., MIT Expat. See lib/contributionMusic/LICENSE.gitlab.txt.

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { flushSync } from 'react-dom';
import { LuPause, LuPlay, LuX } from 'react-icons/lu';
import { SiGithub, SiGitlab } from 'react-icons/si';
import { drawEmptyWave } from '@/lib/contributionMusic/emptyWave';
import { GLOW_STOPS, glowCell, type GlowStop } from '@/lib/contributionMusic/glow';
import {
  BRAND_FADE_MS,
  BRAND_HOLD_MS,
  ENTER_DELAYS,
  MIN_SHIPPED_CONTRIBUTIONS,
  PLAYER_TEXT,
  PLAYER_THEMES,
  SCROLLING_WEEK_WIDTH,
  countParts,
  graphPlacement,
  isFullGraph,
  monthMarkers,
  playerState,
  songFacts,
  songMessage,
  stamp,
  totalContributions,
  weekEnterDelay,
  type Source,
} from '@/lib/contributionMusic/playerModel';
import { buildSong, weekdayOf } from '@/lib/contributionMusic/song';
import { createPlayer, isAudioSupported, type Player } from '@/lib/contributionMusic/synth';
import { createVisualizer } from '@/lib/contributionMusic/visualizer';
import type { ContributionDay, ContributionWeek } from '@/utils/getContributionCalendar';
import { siteMetadata } from '@/utils/siteMetadata';
import { GIT_USERNAME } from '@/lib/constants';

type Props = {
  source: Source;
  weeks: ContributionWeek[];
  onClose(): void;
};

// What the song that is playing needs, kept apart from what is on screen so
// the player's callbacks never read a stale render.
type Run = {
  weeks: ContributionWeek[];
  stops: GlowStop[];
  lit: (string | null)[];
  columnMs: number;
  isStepped: boolean;
};

const SOURCE_ICONS = { github: SiGithub, gitlab: SiGitlab };

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

const MAX_GRAPH_WIDTH = 2400;
const MAX_FULL_WEEK_VH = 5;

// Behind a song the wave is faint and sits high, clear of the graph.
const FAINT_WAVE: CSSProperties = { opacity: 0.4, transform: 'translateY(-40%)' };

const noop = () => {};

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const enter = (delayMs: number) =>
  ({ '--contribution-player-enter-delay': `${delayMs}ms` }) as CSSProperties;

export default function ContributionPlayer({ source, weeks, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const introPlayRef = useRef<HTMLButtonElement | null>(null);
  const roundPlayRef = useRef<HTMLButtonElement | null>(null);
  const visualizerRef = useRef<HTMLCanvasElement | null>(null);
  const graphRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const playheadRef = useRef<HTMLDivElement | null>(null);
  const player = useRef<Player | null>(null);
  const run = useRef<Run | null>(null);
  const lastPosition = useRef(0);
  const colorsRun = useRef(0);
  const colorsTimeout = useRef<number | undefined>(undefined);
  const visualizer = useRef<ReturnType<typeof createVisualizer> | null>(null);
  // Only ever rendered in the browser, so these can be read straight away.
  const [hasAudio] = useState(isAudioSupported);
  // A first guess that is right on all but the narrowest screens, until the graph is measured.
  const [graphWidth, setGraphWidth] = useState(() => window.innerWidth);
  const [hasStarted, setHasStarted] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [passedWeeks, setPassedWeeks] = useState<number[]>([]);
  const [isFading, setIsFading] = useState(false);

  const theme = PLAYER_THEMES[source];
  const SourceIcon = SOURCE_ICONS[source];
  const state = playerState({ hasAudio, weeks });
  const isSilent = state !== 'ready';
  const isIntro = state === 'ready' && !hasStarted;
  const total = totalContributions(weeks);
  const facts = songFacts(weeks);
  const isFull = isFullGraph({ graphWidth, weekCount: weeks.length });

  // The full year stays put under a moving playhead; a narrow one scrolls under a fixed one.
  const placeGraph = (position: number, weekCount: number) => {
    const graph = graphRef.current;
    const track = trackRef.current;
    const grid = gridRef.current;
    const playhead = playheadRef.current;

    lastPosition.current = position;
    if (!graph || !track || !grid || !playhead) return;

    // The month row scales with the graph, so measure where the squares start.
    playhead.style.top = `${track.offsetTop + grid.offsetTop}px`;

    const { trackShift, playheadLeft } = graphPlacement({
      position,
      graphWidth: graph.clientWidth,
      trackWidth: track.offsetWidth,
      trackLeft: track.offsetLeft,
      weekCount,
    });

    track.style.transform = trackShift === null ? '' : `translateX(${trackShift}px)`;
    playhead.style.left = playheadLeft;
  };

  // A glow can finish after the song has restarted, which has reset the colours.
  const markPassed = (weekIndex: number, colors: number) => {
    if (colors !== colorsRun.current) return;

    // Committed before the next paint: the glow has just let go of the square,
    // which would otherwise show its unlit colour for a frame.
    flushSync(() => {
      setPassedWeeks((passed) => (passed.includes(weekIndex) ? passed : [...passed, weekIndex]));
    });
  };

  // Animated directly rather than through styles, so each glow runs its full
  // length even after the playhead has moved on.
  const shimmerWeek = (current: Run, weekIndex: number) => {
    const column = gridRef.current?.children[weekIndex];
    const track = trackRef.current;
    if (!column || !track) return;

    const step = track.offsetWidth / current.weeks.length;
    const colors = colorsRun.current;

    current.weeks[weekIndex].days.forEach(({ date, level }) => {
      const cell = column.children[weekdayOf(date)] as HTMLElement | undefined;
      const color = current.lit[level];
      if (level === 0 || !cell || !color) return;

      glowCell(cell, {
        level,
        color,
        stops: current.stops,
        columnMs: current.columnMs,
        step,
        reducedMotion: current.isStepped,
      })
        .finished.then(() => markPassed(weekIndex, colors))
        .catch(noop);
    });
  };

  const resetColors = () => {
    window.clearTimeout(colorsTimeout.current);
    colorsRun.current += 1;
    setIsFading(false);
    setPassedWeeks([]);
  };

  // Passed days keep their lit colours for a moment after the song stops, then fade back.
  const fadeColors = () => {
    window.clearTimeout(colorsTimeout.current);
    colorsTimeout.current = window.setTimeout(() => {
      colorsRun.current += 1;
      setIsFading(true);
      setPassedWeeks([]);
      colorsTimeout.current = window.setTimeout(() => setIsFading(false), BRAND_FADE_MS);
    }, BRAND_HOLD_MS);
  };

  const playerOnce = () => {
    player.current ??= createPlayer({
      onColumn(column) {
        const current = run.current;
        // Callbacks can still fire after a stop, when the player's start resolves late.
        if (!current) return;

        shimmerWeek(current, column);
        if (current.isStepped) placeGraph(column / current.weeks.length, current.weeks.length);
      },
      onPosition(position) {
        const current = run.current;
        if (!current || current.isStepped) return;

        placeGraph(position, current.weeks.length);
      },
      onEnd() {
        run.current = null;
        setIsPlaying(false);
        fadeColors();
      },
    });

    return player.current;
  };

  const restart = () => {
    const song = buildSong(weeks);
    if (!song) return;

    resetColors();

    const current: Run = {
      weeks,
      stops: GLOW_STOPS[source],
      lit: theme.lit,
      columnMs: 1000 / song.columnsPerSecond,
      isStepped: prefersReducedMotion(),
    };

    run.current = current;
    lastPosition.current = 0;
    setIsPlaying(true);

    playerOnce()
      .start({ ...song, loop: true })
      .catch(() => {
        if (run.current !== current) return;

        run.current = null;
        setIsPlaying(false);
      });
  };

  const toggle = () => {
    if (!isPlaying) {
      restart();
      return;
    }

    run.current = null;
    player.current?.stop();
    setIsPlaying(false);
    fadeColors();
  };

  const playFromIntro = () => {
    setHasStarted(true);
    restart();
  };

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    dialog.showModal();
    // The dialog focuses its first button, the close button; the way in is Play.
    introPlayRef.current?.focus();

    const onDialogClick = (event: MouseEvent) => {
      // Click on the backdrop (the dialog itself) closes the popup.
      if (event.target === dialog) dialog.close();
    };
    dialog.addEventListener('click', onDialogClick);

    return () => {
      dialog.removeEventListener('click', onDialogClick);
      dialog.close();
    };
  }, []);

  // The intro's Play button is gone once the song starts; its place is taken by the round one.
  useLayoutEffect(() => {
    if (hasStarted) roundPlayRef.current?.focus();
  }, [hasStarted]);

  // Whatever changed on screen, the playhead and the graph go back to where the song is.
  useLayoutEffect(() => {
    placeGraph(lastPosition.current, weeks.length);
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const observer = new ResizeObserver(() => drawEmptyWave(canvas));
    observer.observe(canvas);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const graph = graphRef.current;
    if (!graph) return undefined;

    // Only the width matters: it decides whether the whole year fits.
    const observer = new ResizeObserver(([entry]) => setGraphWidth(entry.contentRect.width));
    observer.observe(graph);

    return () => observer.disconnect();
  }, [isIntro]);

  // The spectrum behind the round button, as GitLab draws it. The canvas only exists once the
  // song has started, so the visualizer is made the first time it plays.
  useEffect(() => {
    const canvas = visualizerRef.current;
    if (!isPlaying || !canvas || prefersReducedMotion()) return undefined;

    visualizer.current ??= createVisualizer(canvas);
    const current = visualizer.current;
    current.resize();

    const observer = new ResizeObserver(() => current.resize());
    observer.observe(canvas);

    let frame = 0;
    const draw = () => {
      if (player.current) current.draw(player.current.readSpectrum());
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [isPlaying]);

  useEffect(
    () => () => {
      window.clearTimeout(colorsTimeout.current);
      run.current = null;
      player.current?.destroy();
      player.current = null;
    },
    [],
  );

  const themeStyle = {
    '--contribution-player-background': theme.background,
    '--contribution-player-text': theme.text,
    '--contribution-player-muted': theme.muted,
    '--contribution-player-body': theme.body,
    '--contribution-player-accent': theme.accent,
    '--contribution-player-count-gradient': theme.countGradient,
  } as CSSProperties;

  const trackStyle: CSSProperties = isFull
    ? {
        maxWidth: `min(${MAX_GRAPH_WIDTH}px, ${weeks.length * MAX_FULL_WEEK_VH}vh)`,
        marginInline: 'auto',
      }
    : { width: `${weeks.length * SCROLLING_WEEK_WIDTH}px` };

  // The stamp and the button line up with a graph that fits, and with the screen when it scrolls.
  const underGraphStyle = isFull ? trackStyle : null;

  const cellStyle = (day: ContributionDay | undefined, weekIndex: number): CSSProperties => {
    if (!day) return { visibility: 'hidden' };

    const isLit = day.level > 0 && passedWeeks.includes(weekIndex);

    return {
      backgroundColor: (isLit && theme.lit[day.level]) || theme.cells[day.level],
      transition: isFading ? `background-color ${BRAND_FADE_MS}ms` : undefined,
    };
  };

  return (
    <dialog
      ref={dialogRef}
      className="contribution-player"
      style={themeStyle}
      aria-label={PLAYER_TEXT.title.replace('%{name}', siteMetadata.author)}
      // A remount closes and reopens the dialog, and the close event of that
      // arrives once it is open again.
      onClose={(event) => {
        if (!event.currentTarget.open) onClose();
      }}
    >
      <div className="contribution-player-screen">
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute inset-0 h-full w-full"
          style={isSilent ? undefined : FAINT_WAVE}
          aria-hidden="true"
        />

        <header
          className="contribution-player-enter relative flex items-center justify-between gap-4"
          style={enter(ENTER_DELAYS.header)}
        >
          <div className="contribution-player-muted contribution-player-mono text-sm">
            <SourceIcon className="inline-block align-middle" size={20} aria-hidden="true" />
            <span className="ml-3" aria-hidden="true">/</span>
            <span className="ml-2">{theme.title}</span>
          </div>
          <button
            type="button"
            className="contribution-player-close"
            onClick={() => dialogRef.current?.close()}
            aria-label={PLAYER_TEXT.close}
          >
            <LuX size={16} aria-hidden="true" />
          </button>
        </header>

        <div
          className="contribution-player-enter relative mt-6"
          style={enter(ENTER_DELAYS.message)}
          aria-live="polite"
        >
          {state === 'ready' && hasStarted && (
            <p className="text-xl">{songMessage({ username: GIT_USERNAME, weeks })}</p>
          )}
        </div>

        {isIntro && facts && (
          <div
            className="contribution-player-enter contribution-player-intro relative my-auto"
            style={enter(ENTER_DELAYS.message)}
          >
            <p className="contribution-player-lead">
              <span className="contribution-player-count">
                {/* Separators stay in the regular font: a monospace comma is a full digit wide. */}
                {countParts(total).map(({ text, isDigits }, index) =>
                  isDigits ? (
                    <span key={index} className="contribution-player-mono">
                      {text}
                    </span>
                  ) : (
                    text
                  ),
                )}
              </span>{' '}
              {total === 1 ? PLAYER_TEXT.leadOne : PLAYER_TEXT.leadMany}
            </p>
            {total >= MIN_SHIPPED_CONTRIBUTIONS && (
              <p
                className="contribution-player-enter contribution-player-body mt-4"
                style={enter(ENTER_DELAYS.graph)}
              >
                {PLAYER_TEXT.shipped}
              </p>
            )}
            <p
              className="contribution-player-enter contribution-player-body mt-8"
              style={enter(ENTER_DELAYS.graph)}
            >
              {PLAYER_TEXT.tune.beforeKey}
              <span className="contribution-player-setting contribution-player-mono">{facts.key}</span>
              {PLAYER_TEXT.tune.beforeScale}
              <span className="contribution-player-setting contribution-player-mono">{facts.scale}</span>
              {PLAYER_TEXT.tune.beforeBpm}
              <span className="contribution-player-setting contribution-player-mono">{facts.bpm}</span>
              {PLAYER_TEXT.tune.afterBpm}
            </p>
            <button
              ref={introPlayRef}
              type="button"
              className="contribution-player-enter contribution-player-confirm mt-8"
              style={enter(ENTER_DELAYS.controls)}
              onClick={playFromIntro}
            >
              {PLAYER_TEXT.play}
            </button>
          </div>
        )}

        {!isIntro && (
          <div className="relative my-auto">
            <div className="relative pb-4 pt-6">
              <div
                ref={graphRef}
                className={`relative overflow-hidden${isFull ? '' : ' contribution-player-graph-scrolling'}${isSilent ? ' contribution-player-graph-muted' : ''}`}
                role={isSilent ? undefined : 'img'}
                aria-label={isSilent ? undefined : PLAYER_TEXT.graphLabel}
                aria-hidden={isSilent ? 'true' : undefined}
              >
                <div ref={trackRef} className="contribution-player-track relative" style={trackStyle}>
                  <div
                    className="contribution-player-enter contribution-player-months contribution-player-muted contribution-player-mono relative"
                    style={enter(ENTER_DELAYS.graph)}
                    aria-hidden="true"
                  >
                    {monthMarkers(weeks).map(({ weekIndex, month, left }) => (
                      <span key={weekIndex} className="absolute top-0" style={{ left }}>
                        {MONTH_NAMES[month]}
                      </span>
                    ))}
                  </div>
                  <div ref={gridRef} className="contribution-player-cells flex">
                    {weeks.map((week, weekIndex) => (
                      <div
                        key={weekIndex}
                        className="contribution-player-enter contribution-player-cells flex min-w-0 flex-1 flex-col"
                        style={enter(weekEnterDelay(weekIndex))}
                      >
                        {/* Placed by weekday, so a short first or last week keeps its days on their rows. */}
                        {WEEKDAYS.map((weekday) => (
                          <div
                            key={weekday}
                            className="contribution-player-cell"
                            style={cellStyle(
                              week.days.find(({ date }) => weekdayOf(date) === weekday),
                              weekIndex,
                            )}
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
                {!isSilent && (
                  <div
                    ref={playheadRef}
                    className="contribution-player-playhead"
                    style={{ display: isPlaying || !isFull ? undefined : 'none' }}
                  />
                )}
              </div>

              {/* Over the dimmed year, so it's clear there's nothing to play. */}
              {isSilent && (
                <div
                  className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center"
                  aria-live="polite"
                >
                  <span className="mb-3 text-4xl" aria-hidden="true">
                    🔇
                  </span>
                  <p className="text-2xl">
                    {state === 'empty' ? PLAYER_TEXT.emptyTitle : PLAYER_TEXT.unsupportedTitle}
                  </p>
                  <p className="contribution-player-silent-description mt-2 text-xl">
                    {state === 'empty'
                      ? PLAYER_TEXT.emptyDescription.replace('%{user}', `@${GIT_USERNAME}`)
                      : PLAYER_TEXT.unsupportedDescription}
                  </p>
                </div>
              )}

              {!isSilent && facts && (
                <div
                  className="contribution-player-enter mt-3"
                  style={{ ...underGraphStyle, ...enter(weekEnterDelay(weeks.length)) }}
                >
                  <p className="contribution-player-stamp contribution-player-mono text-sm">
                    {stamp(facts)}
                  </p>
                </div>
              )}
            </div>

            {!isSilent && (
              <div
                className="contribution-player-enter relative flex items-center justify-center"
                style={{ ...underGraphStyle, ...enter(ENTER_DELAYS.controls) }}
              >
                <canvas
                  ref={visualizerRef}
                  className={`contribution-player-visualizer${isPlaying ? '' : ' invisible'}`}
                  aria-hidden="true"
                />
                <button
                  ref={roundPlayRef}
                  type="button"
                  className="contribution-player-round"
                  onClick={toggle}
                  aria-label={isPlaying ? PLAYER_TEXT.pause : PLAYER_TEXT.play}
                >
                  {isPlaying ? (
                    <LuPause size={24} aria-hidden="true" />
                  ) : (
                    <LuPlay size={24} aria-hidden="true" />
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}
