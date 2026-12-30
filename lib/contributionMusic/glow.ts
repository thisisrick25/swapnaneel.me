// Adapted from GitLab's contribution music:
// app/assets/javascripts/easter_eggs/contribution_music/shimmer.js
// at gitlab-org/gitlab@c1d6307db035e16ac4318614f5bdfdae10c1e6ee.
// Copyright (c) 2011-present GitLab Inc., MIT Expat. See ./LICENSE.gitlab.txt.

export type GlowStop = { at: number; color: string; alpha?: number };

type GlowOptions = {
  level: number;
  color: string;
  stops: GlowStop[];
  columnMs: number;
  step: number;
  reducedMotion: boolean;
};

// Busier days take on more of the glow.
const STRENGTH = [0, 0.45, 0.65, 0.85, 1];

const withAlpha = (hex: string, alpha: number) =>
  `${hex}${Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0')}`;

// A short glow at the playhead's edge. Oldest end first, so the playhead's own colour is the
// leading edge. GitLab's stops are its own; GitHub's follow the same shape in its greens.
const GLOW_COLUMNS = 2;

export const GLOW_STOPS: Record<'github' | 'gitlab', GlowStop[]> = {
  github: [
    { at: 0, color: '#f0fff4', alpha: 0 },
    { at: 0.6, color: '#9be9a8' },
    { at: 1, color: '#56d364' },
  ],
  gitlab: [
    { at: 0, color: '#fdf0d5', alpha: 0 },
    { at: 0.6, color: '#f7b951' },
    { at: 1, color: '#fb8017' },
  ],
};

export const PLAYHEAD_COLOR: Record<'github' | 'gitlab', string> = {
  github: '#56d364',
  gitlab: '#fb8017',
};

// Sweeps the glow across the square with its own colour right behind it. The colour's layer is
// as wide as the whole sweep and moves with the glow's leading edge, so it covers the square by
// the time the glow has passed.
export const glowCell = (
  element: HTMLElement,
  { level, color, stops, columnMs, step, reducedMotion }: GlowOptions,
): Animation => {
  if (reducedMotion) {
    const leadingColor = stops[stops.length - 1].color;

    return element.animate(
      [{ backgroundColor: withAlpha(leadingColor, STRENGTH[level]) }, { backgroundColor: color }],
      { duration: columnMs * GLOW_COLUMNS, easing: 'ease-out' },
    );
  }

  // Unrounded, since a calendar's columns can be fractions of a pixel wide.
  const { width: size } = element.getBoundingClientRect();
  const trail = GLOW_COLUMNS * step;
  const sweep = size + trail;
  const glow = stops
    .map(
      ({ at, color: stop, alpha = 1 }) =>
        `${withAlpha(stop, alpha * STRENGTH[level])} ${at * 100}%`,
    )
    .join(', ');
  const layer = {
    backgroundImage: `linear-gradient(to right, ${glow}), linear-gradient(${color}, ${color})`,
    backgroundSize: `${trail}px 100%, ${sweep}px 100%`,
    backgroundRepeat: 'no-repeat',
    backgroundOrigin: 'border-box',
  };

  return element.animate(
    [
      { ...layer, backgroundPosition: `${-trail}px 0, ${-sweep}px 0` },
      { ...layer, backgroundPosition: `${size}px 0, 0 0` },
    ],
    { duration: (columnMs * sweep) / step },
  );
};
