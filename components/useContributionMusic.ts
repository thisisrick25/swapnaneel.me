"use client"

// The playback follow-along is adapted from GitLab's contribution music:
// app/assets/javascripts/easter_eggs/contribution_music/vue_in_place.js
// at gitlab-org/gitlab@c1d6307db035e16ac4318614f5bdfdae10c1e6ee.
// Copyright (c) 2011-present GitLab Inc., MIT Expat. See lib/contributionMusic/LICENSE.gitlab.txt.

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from 'react';
import type { ContributionWeek } from '@/utils/getContributionCalendar';
import {
  MIN_ACTIVE_DAYS,
  advanceStreak,
  buildSong,
  countActiveDays,
  toneFor,
  type Streak,
} from '@/lib/contributionMusic/song';
import { createPlayer, isAudioSupported, type Player } from '@/lib/contributionMusic/synth';
import { GLOW_STOPS, glowCell, type GlowStop } from '@/lib/contributionMusic/glow';
import {
  frontAt,
  measureColumns,
  playheadLeft,
  type PlayheadLayout,
} from '@/lib/contributionMusic/playhead';

type Source = 'github' | 'gitlab';

type Options = {
  weeks: ContributionWeek[];
  source: Source;
  gridRef: RefObject<HTMLDivElement | null>;
};

// One play-through of the song. The player's callbacks read it, so it lives in a ref.
type Run = {
  weeks: ContributionWeek[];
  stops: GlowStop[];
  columnMs: number;
  isStepped: boolean;
  farthest: number;
  column: number;
  // One row of squares per week, in the order the weeks are drawn.
  cells: HTMLElement[][];
  layout: PlayheadLayout;
};

const WEEK_SELECTOR = ':scope > .contribution-week';
const TONE_SECONDS = 1.5;
const NO_STREAK: Streak = { key: null, clicks: 0, at: 0 };

const noop = () => {};
const subscribeToNothing = () => noop;
const audioUnknown = () => false;

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const weekElements = (grid: HTMLElement) =>
  Array.from(grid.querySelectorAll<HTMLElement>(WEEK_SELECTOR));

export function useContributionMusic({ weeks, source, gridRef }: Options) {
  // Unknown on the server, so the button only appears once the browser has answered.
  const hasAudio = useSyncExternalStore(subscribeToNothing, isAudioSupported, audioUnknown);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPlayerOpen, setIsPlayerOpen] = useState(false);

  const playheadRef = useRef<HTMLDivElement | null>(null);
  const run = useRef<Run | null>(null);
  const songPlayer = useRef<Player | null>(null);
  const tonePlayer = useRef<Player | null>(null);
  const glows = useRef(new Set<Animation>());
  const streak = useRef<Streak>(NO_STREAK);

  const placePlayhead = (current: Run) => {
    const playhead = playheadRef.current;

    if (!playhead) {
      return;
    }

    playhead.style.left = playheadLeft(
      current.isStepped
        ? current.layout.lefts[current.column]
        : frontAt(current.layout, current.farthest),
    );
  };

  const glowWeek = (current: Run, column: number) => {
    current.weeks[column]?.days.forEach(({ level }, dayIndex) => {
      const cell = current.cells[column]?.[dayIndex];

      if (!cell || level === 0) {
        return;
      }

      const glow = glowCell(cell, {
        level,
        // The square's own colour, so it settles back to what the calendar shows.
        color: getComputedStyle(cell).backgroundColor,
        stops: current.stops,
        columnMs: current.columnMs,
        step: current.layout.step,
        reducedMotion: current.isStepped,
      });

      glows.current.add(glow);
      glow.finished.catch(noop).finally(() => glows.current.delete(glow));
    });
  };

  const cancelGlows = () => {
    glows.current.forEach((glow) => glow.cancel());
    glows.current.clear();
  };

  const stopSong = () => {
    run.current = null;
    songPlayer.current?.stop();
    cancelGlows();
  };

  const songPlayerOnce = () => {
    songPlayer.current ??= createPlayer({
      onColumn: (column) => {
        const current = run.current;

        // Callbacks can still fire after stop, when the player's async start resolves late.
        if (!current) {
          return;
        }

        current.column = column;

        if (current.isStepped) {
          placePlayhead(current);
        }

        glowWeek(current, column);
      },
      onPosition: (position) => {
        const current = run.current;

        if (!current || current.isStepped) {
          return;
        }

        // The player's position wraps back to 0 as the song ends.
        current.farthest = Math.max(current.farthest, position);
        placePlayhead(current);
      },
      onEnd: () => {
        if (!run.current) {
          return;
        }

        // Glows still running are left to finish.
        run.current = null;
        setIsPlaying(false);
      },
    });

    return songPlayer.current;
  };

  const toggle = () => {
    if (isPlaying) {
      stopSong();
      setIsPlaying(false);

      return;
    }

    const grid = gridRef.current;
    const song = buildSong(weeks);

    if (!grid || !song || !isAudioSupported()) {
      return;
    }

    const columns = weekElements(grid);

    if (columns.length !== weeks.length) {
      return;
    }

    cancelGlows();

    const current: Run = {
      weeks,
      stops: GLOW_STOPS[source],
      columnMs: 1000 / song.columnsPerSecond,
      isStepped: prefersReducedMotion(),
      farthest: 0,
      column: 0,
      cells: columns.map((column) => Array.from(column.children) as HTMLElement[]),
      layout: measureColumns(grid, columns),
    };

    run.current = current;
    setIsPlaying(true);

    songPlayerOnce()
      .start({ ...song, loop: false })
      .catch(() => {
        // The browser refused to start audio.
        if (run.current === current) {
          stopSong();
          setIsPlaying(false);
        }
      });
  };

  const playDayTone = (date: string) => {
    // Counted with or without sound, so the player opens in a browser that can't play audio.
    const next = advanceStreak(streak.current, date, performance.now());

    streak.current = next.streak;

    if (isAudioSupported()) {
      tonePlayer.current ??= createPlayer({ onColumn: noop, onPosition: noop, onEnd: noop });
      tonePlayer.current
        .start({
          columns: toneFor({ weeks, date, step: next.step }),
          columnsPerSecond: 1 / TONE_SECONDS,
          loop: false,
        })
        .catch(noop);
    }

    if (next.opens) {
      // The player has its own song, so the calendar's stops.
      stopSong();
      setIsPlaying(false);
      setIsPlayerOpen(true);
    }
  };

  const closePlayer = () => setIsPlayerOpen(false);

  // The playhead only exists while playing, so it is placed once it is in the grid. The grid is
  // fluid, so a resize mid-song moves its columns.
  useLayoutEffect(() => {
    const grid = gridRef.current;

    if (!isPlaying || !grid) {
      return undefined;
    }

    const layOut = () => {
      const current = run.current;

      if (!current) {
        return;
      }

      current.layout = measureColumns(grid, weekElements(grid));
      placePlayhead(current);
    };

    layOut();

    const observer = new ResizeObserver(layOut);

    observer.observe(grid);

    return () => observer.disconnect();
  }, [isPlaying, gridRef]);

  // Switching calendars leaves the old one's song with nothing to follow. Leaving the page hides
  // the calendar and keeps its state, so the button is reset and the player closed here too,
  // before it is hidden.
  useLayoutEffect(
    () => () => {
      run.current = null;
      songPlayer.current?.stop();
      glows.current.forEach((glow) => glow.cancel());
      glows.current.clear();
      setIsPlaying(false);
      setIsPlayerOpen(false);
    },
    [weeks],
  );

  useEffect(
    () => () => {
      songPlayer.current?.destroy();
      tonePlayer.current?.destroy();
      songPlayer.current = null;
      tonePlayer.current = null;
    },
    [],
  );

  return {
    canPlay: hasAudio && countActiveDays(weeks) >= MIN_ACTIVE_DAYS,
    isPlaying,
    toggle,
    playDayTone,
    playheadRef,
    isPlayerOpen,
    closePlayer,
  };
}
