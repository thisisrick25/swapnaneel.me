// Adapted from GitLab's contribution music:
// app/assets/javascripts/easter_eggs/contribution_music/{constants,utils,trigger}.js
// at gitlab-org/gitlab@c1d6307db035e16ac4318614f5bdfdae10c1e6ee.
// Copyright (c) 2011-present GitLab Inc., MIT Expat. See ./LICENSE.gitlab.txt.

import type { ContributionWeek } from '@/utils/getContributionCalendar';

export type VoicePartial = {
  wave: OscillatorType;
  ratio?: number;
  detune?: number;
  gain?: number;
  bright?: boolean;
};

export type Voice = {
  wave: OscillatorType;
  sustain?: boolean;
  partial?: VoicePartial;
  cutoff: number;
  gain: number;
  attack: number;
  decay: number;
};

export type Note = { frequency: number; voice: Voice; columnGain?: number };

export type SongSettings = { musicKey: number; scale: string; bpm: number };

export type Song = { columns: Note[][]; columnsPerSecond: number };

export type Streak = { key: string | null; clicks: number; at: number };

const DAYS_IN_THE_WEEK = 7;

export const SCALES = [
  { value: 'majorPentatonic', brightness: 1, intervals: [0, 2, 4, 7, 9], text: 'Major pentatonic' },
  {
    value: 'minorPentatonic',
    brightness: 0.55,
    intervals: [0, 3, 5, 7, 10],
    text: 'Minor pentatonic',
  },
  { value: 'egyptian', brightness: 0.7, intervals: [0, 2, 5, 7, 10], text: 'Egyptian' },
  { value: 'yo', brightness: 0.85, intervals: [0, 2, 5, 7, 9], text: 'Yo (Japanese)' },
];

const ROOT_MIDI = 48;

const SEMITONES_IN_OCTAVE = 12;

const ROW_STEP = 2;

const WEEK_SHIFT_DEGREES = 4;

// One voice per contribution level; level 0 is silent.
export const VOICES: readonly [null, Voice, Voice, Voice, Voice] = [
  null,
  {
    wave: 'triangle',
    partial: { wave: 'sine', ratio: 2, gain: 0.3, bright: true },
    cutoff: 1800,
    gain: 0.45,
    attack: 0.004,
    decay: 0.5,
  },
  {
    wave: 'sine',
    partial: { wave: 'sine', ratio: 4, gain: 0.35, bright: true },
    cutoff: 3200,
    gain: 0.6,
    attack: 0.005,
    decay: 0.7,
  },
  {
    wave: 'sine',
    partial: { wave: 'sine', ratio: 3.984, gain: 0.22, bright: true },
    cutoff: 5000,
    gain: 0.5,
    attack: 0.006,
    decay: 1.9,
  },
  {
    wave: 'triangle',
    sustain: true,
    partial: { wave: 'triangle', ratio: 1, detune: 14, gain: 1 },
    cutoff: 2600,
    gain: 0.22,
    attack: 0.12,
    decay: 1.4,
  },
];

export const BRIGHT_DECAY = 0.4;

export const GATE = 0.85;
export const RELEASE = 1 - GATE;

export const COLUMNS_PER_BEAT = 2;

const BRIGHTEST_AT_LEVEL = 3;

const SPARSEST_DENSITY = 0.05;
const DENSEST_DENSITY = 0.6;
const DERIVED_MIN_BPM = 95;
const DERIVED_MAX_BPM = 204;

const MONTHS_IN_THE_YEAR = 12;

export const MIN_ACTIVE_DAYS = 4;

const CLICKS_TO_OPEN = 5;
const CLICK_WINDOW_MS = 1000;
const TONE_VOICE = VOICES[2];

const DERIVABLE_SCALES = [...SCALES].sort((a, b) => a.brightness - b.brightness);

const times = <T>(count: number, iteratee: (index: number) => T): T[] =>
  Array.from({ length: count }, (_, index) => iteratee(index));

const clamp = (value: number, lower: number, upper: number) =>
  Math.min(Math.max(value, lower), upper);

export const midiToFrequency = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

// Dates are calendar days, so they are read in UTC to sound the same everywhere.
export const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

const monthOf = (date: string) => Number(date.slice(5, 7)) - 1;

const daysOf = (weeks: ContributionWeek[]) => weeks.flatMap(({ days }) => days);

export const countActiveDays = (weeks: ContributionWeek[]) =>
  daysOf(weeks).filter(({ count }) => count > 0).length;

const centeredKeyOffset = (keyOffset: number) =>
  keyOffset > SEMITONES_IN_OCTAVE / 2 ? keyOffset - SEMITONES_IN_OCTAVE : keyOffset;

export const buildPitches = ({
  intervals,
  keyOffset,
  degreeOffset = 0,
}: {
  intervals: number[];
  keyOffset: number;
  degreeOffset?: number;
}) =>
  times(DAYS_IN_THE_WEEK, (index) => {
    const degree = index * ROW_STEP + degreeOffset;
    const octave = Math.floor(degree / intervals.length);
    const step = degree - octave * intervals.length;

    return (
      ROOT_MIDI + centeredKeyOffset(keyOffset) + octave * SEMITONES_IN_OCTAVE + intervals[step]
    );
  }).reverse();

const busiestMonth = (days: ContributionWeek['days']) => {
  const totals = times(MONTHS_IN_THE_YEAR, () => ({ count: 0, days: 0 }));

  days.forEach(({ date, count }) => {
    const month = totals[monthOf(date)];

    month.count += count;
    month.days += 1;
  });

  const means = totals.map(({ count, days: dayCount }) => (dayCount ? count / dayCount : 0));

  return means.indexOf(Math.max(...means));
};

export const deriveSettings = (weeks: ContributionWeek[]): SongSettings | null => {
  const days = daysOf(weeks);
  const active = days.filter(({ count }) => count > 0);

  if (!active.length) {
    return null;
  }

  const meanLevel = active.reduce((total, { level }) => total + level, 0) / active.length;
  const brightness = clamp((meanLevel - 1) / (BRIGHTEST_AT_LEVEL - 1), 0, 1);

  const density = clamp(
    (active.length / days.length - SPARSEST_DENSITY) / (DENSEST_DENSITY - SPARSEST_DENSITY),
    0,
    1,
  );

  const scale = DERIVABLE_SCALES[Math.round(brightness * (DERIVABLE_SCALES.length - 1))].value;

  return {
    musicKey: busiestMonth(days),
    scale,
    bpm: Math.round(DERIVED_MIN_BPM + (1 - density) ** 2 * (DERIVED_MAX_BPM - DERIVED_MIN_BPM)),
  };
};

const intervalsOf = (scale: string) =>
  (SCALES.find(({ value }) => value === scale) ?? SCALES[0]).intervals;

const columnGain = (count: number) => 1 / Math.sqrt(Math.max(count, 1));

const weekTotal = ({ days }: ContributionWeek) =>
  days.reduce((total, { count }) => total + count, 0);

const weekShifts = (weeks: ContributionWeek[]) => {
  const totals = weeks.map(weekTotal);
  const active = totals.filter((total) => total > 0);

  return totals.map((total) => {
    if (!total) {
      return 0;
    }

    const below = active.filter((other) => other < total).length;
    const tied = active.filter((other) => other === total).length;
    const rank = (below + tied / 2) / active.length;

    return Math.round((rank - 0.5) * WEEK_SHIFT_DEGREES);
  });
};

export const toColumns = ({
  weeks,
  intervals,
  keyOffset,
}: {
  weeks: ContributionWeek[];
  intervals: number[];
  keyOffset: number;
}): Note[][] => {
  const shifts = weekShifts(weeks);

  return weeks.map(({ days }, index) => {
    const gain = columnGain(days.filter(({ level }) => level > 0).length);
    const pitches = buildPitches({ intervals, keyOffset, degreeOffset: shifts[index] });

    return days.flatMap(({ date, level }) => {
      const voice = VOICES[level];

      // The row is the day's weekday, so a short first or last week keeps its pitches.
      return voice
        ? [{ frequency: midiToFrequency(pitches[weekdayOf(date)]), voice, columnGain: gain }]
        : [];
    });
  });
};

export const buildSong = (weeks: ContributionWeek[]): Song | null => {
  const settings = deriveSettings(weeks);

  if (!settings) {
    return null;
  }

  return {
    columns: toColumns({
      weeks,
      intervals: intervalsOf(settings.scale),
      keyOffset: settings.musicKey,
    }),
    columnsPerSecond: (settings.bpm / 60) * COLUMNS_PER_BEAT,
  };
};

// The single note a clicked day plays, `step` scale degrees above its place in the song.
export const toneFor = ({
  weeks,
  date,
  step,
}: {
  weeks: ContributionWeek[];
  date: string;
  step: number;
}): Note[][] => {
  const derived = deriveSettings(weeks);
  const pitches = buildPitches({
    intervals: intervalsOf(derived?.scale ?? SCALES[0].value),
    keyOffset: derived?.musicKey ?? 0,
    degreeOffset: step,
  });

  return [[{ frequency: midiToFrequency(pitches[weekdayOf(date)]), voice: TONE_VOICE }]];
};

// Quick repeat clicks on the same day climb the scale; the fifth opens the player and
// starts the climb over.
export const advanceStreak = (
  streak: Streak,
  key: string,
  now: number,
): { streak: Streak; step: number; opens: boolean } => {
  const isStreak = key === streak.key && now - streak.at < CLICK_WINDOW_MS;
  const clicks = isStreak ? streak.clicks + 1 : 1;
  const opens = clicks === CLICKS_TO_OPEN;

  return {
    streak: opens ? { key: null, clicks: 0, at: 0 } : { key, clicks, at: now },
    step: clicks - 1,
    opens,
  };
};
