// Adapted from GitLab's contribution music:
// app/assets/javascripts/easter_eggs/contribution_music/components/contribution_music_app.vue
// and {constants,utils,video}.js in the same directory,
// at gitlab-org/gitlab@c1d6307db035e16ac4318614f5bdfdae10c1e6ee.
// Copyright (c) 2011-present GitLab Inc., MIT Expat. See ./LICENSE.gitlab.txt.

import type { ContributionWeek } from '@/utils/getContributionCalendar';
import { MIN_ACTIVE_DAYS, SCALES, countActiveDays, deriveSettings } from './song';

export type Source = 'github' | 'gitlab';

export type PlayerTheme = {
  title: string;
  background: string;
  text: string;
  muted: string;
  body: string;
  accent: string;
  // A square's colour by contribution level, and the colour it keeps once the song passed it.
  cells: string[];
  lit: (string | null)[];
  countGradient: string;
};

export const PLAYER_THEMES: Record<Source, PlayerTheme> = {
  github: {
    title: 'The sound of GitHub',
    background: '#0d1117',
    text: '#f0f6fc',
    muted: '#8b949e',
    body: '#c9d1d9',
    accent: '#56d364',
    cells: ['#161b22', '#0e4429', '#006d32', '#26a641', '#39d353'],
    lit: [null, '#56d364', '#7ee787', '#aff5b4', '#f0fff4'],
    countGradient: 'linear-gradient(90deg, #f0fff4, #aff5b4 35%, #56d364 70%, #2ea043)',
  },
  gitlab: {
    title: 'The sound of GitLab',
    background: '#18171d',
    text: '#f7f7f5',
    muted: '#8a8888',
    body: '#c1bfbe',
    accent: '#fb8017',
    cells: ['#28272d', '#483698', '#6a54c0', '#927cd7', '#c9beef'],
    lit: [null, '#fdf0d5', '#fb8017', '#f15168', '#7862c8'],
    countGradient: 'linear-gradient(90deg, #fdf0d5, #fb8017 35%, #f15168 70%, #7862c8)',
  },
};

export const KEYS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

// How long after the popup opens each part starts to fade up, in milliseconds.
export const ENTER_DELAYS = { header: 0, byline: 80, message: 160, graph: 250, controls: 400 };
const ENTER_WEEK_STAGGER_MS = 10;

export const MIN_SHIPPED_CONTRIBUTIONS = 50;

// Once the song stops, passed days keep their colour this long, then fade back.
export const BRAND_HOLD_MS = 2000;
export const BRAND_FADE_MS = 1500;

// Below this many pixels per week the graph scrolls under a fixed playhead.
const MIN_FULL_WEEK_WIDTH = 16;
export const SCROLLING_WEEK_WIDTH = 30;

const MIN_MONTH_LABEL_WEEKS = 3;

export const PLAYER_TEXT = {
  title: "%{name}'s contribution song",
  close: 'Close',
  play: 'Play',
  pause: 'Pause',
  leadOne: 'contribution in one year.',
  leadMany: 'contributions in one year.',
  shipped: "They didn't just show up. They shipped.",
  // 'We turned it into a song. Key of %{key}. %{scale} scale. %{bpm} BPM. Theirs alone.'
  tune: {
    beforeKey: 'We turned it into a song. Key of ',
    beforeScale: '. ',
    beforeBpm: ' scale. ',
    afterBpm: '\u00a0BPM. Theirs alone.',
  },
  graphLabel: 'Contribution activity for the last 12 months',
  emptyTitle: 'Hear that? Neither do I.',
  emptyDescription: "%{user} doesn't have enough contributions in the last year to play.",
  unsupportedTitle: "This browser can't play audio.",
  unsupportedDescription: 'Audio might be turned off in your browser settings or by an extension.',
};

const SONG_MESSAGES: { own: string; other?: string }[] = [
  { own: 'We make beautiful music together.' },
  { own: 'The sound of shipping.' },
  { own: 'A year of shipping.' },
  { own: 'Your year, merged.', other: "%{user}'s year, merged." },
  { own: 'Your contributions, remixed.', other: "%{user}'s contributions, remixed." },
];

export const weekEnterDelay = (weekIndex: number) =>
  ENTER_DELAYS.graph + weekIndex * ENTER_WEEK_STAGGER_MS;

const daysOf = (weeks: ContributionWeek[]) => weeks.flatMap(({ days }) => days);

export const totalContributions = (weeks: ContributionWeek[]) =>
  daysOf(weeks).reduce((total, { count }) => total + count, 0);

// The count as it is written, split so the digits can be set apart from their separators.
export const countParts = (total: number): { text: string; isDigits: boolean }[] =>
  total
    .toLocaleString('en-US')
    .split(/(\D+)/)
    .map((text, index) => ({ text, isDigits: index % 2 === 0 }));

export type SongFacts = { key: string; scale: string; bpm: number };

export const songFacts = (weeks: ContributionWeek[]): SongFacts | null => {
  const settings = deriveSettings(weeks);

  if (!settings) {
    return null;
  }

  return {
    key: KEYS[settings.musicKey],
    scale: (SCALES.find(({ value }) => value === settings.scale) ?? SCALES[0]).text,
    bpm: settings.bpm,
  };
};

export const stamp = ({ key, scale, bpm }: SongFacts) => `/ ${key} ${scale} \u00b7 ${bpm} BPM`;

// Picks the same variant for the same seed every time.
export const pickVariant = <T>(variants: T[], seed: string): T => {
  const hash = Array.from(seed).reduce(
    (total, char) => Math.imul(total, 31) + (char.codePointAt(0) ?? 0),
    0,
  );

  return variants[Math.abs(hash) % variants.length];
};

export const songMessage = ({
  username,
  weeks,
}: {
  username: string;
  weeks: ContributionWeek[];
}) => {
  const seed = `${username}:${daysOf(weeks)
    .map(({ count }) => count)
    .join(',')}`;
  const { own, other = own } = pickVariant(SONG_MESSAGES, seed);

  return other.replace('%{user}', `@${username}`);
};

const dayOfMonth = (date: string) => Number(date.slice(8, 10));
const monthOf = (date: string) => Number(date.slice(5, 7)) - 1;

// A label where each month starts, and for the month the year opens in. Labels that
// would crowd the next one are left out.
export const monthMarkers = (
  weeks: ContributionWeek[],
): { weekIndex: number; month: number; left: string }[] => {
  const labels = weeks.flatMap(({ days }, weekIndex) => {
    const day =
      days.find(({ date }) => dayOfMonth(date) === 1) ?? (weekIndex === 0 ? days[0] : undefined);

    return day ? [{ weekIndex, month: monthOf(day.date) }] : [];
  });

  return labels
    .filter(
      ({ weekIndex }, index) =>
        (labels[index + 1]?.weekIndex ?? Infinity) - weekIndex >= MIN_MONTH_LABEL_WEEKS,
    )
    .map(({ weekIndex, month }) => ({
      weekIndex,
      month,
      left: `${(weekIndex / weeks.length) * 100}%`,
    }));
};

export const isFullGraph = ({ graphWidth, weekCount }: { graphWidth: number; weekCount: number }) =>
  graphWidth / weekCount >= MIN_FULL_WEEK_WIDTH;

// Where the playhead sits for a position from 0 to 1 through the year. A full graph moves
// the playhead over the weeks; a scrolling one slides the weeks under a centred playhead.
export const graphPlacement = ({
  position,
  graphWidth,
  trackWidth,
  trackLeft,
  weekCount,
}: {
  position: number;
  graphWidth: number;
  trackWidth: number;
  trackLeft: number;
  weekCount: number;
}): { trackShift: number | null; playheadLeft: string } =>
  isFullGraph({ graphWidth, weekCount })
    ? { trackShift: null, playheadLeft: `${trackLeft + position * trackWidth}px` }
    : { trackShift: graphWidth / 2 - position * trackWidth, playheadLeft: '50%' };

export const playerState = ({
  hasAudio,
  weeks,
}: {
  hasAudio: boolean;
  weeks: ContributionWeek[];
}): 'unsupported' | 'empty' | 'ready' => {
  if (!hasAudio) {
    return 'unsupported';
  }

  return countActiveDays(weeks) >= MIN_ACTIVE_DAYS ? 'ready' : 'empty';
};
