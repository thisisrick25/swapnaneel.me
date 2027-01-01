// Adapted from GitLab's contribution music:
// app/assets/javascripts/easter_eggs/contribution_music/vue_in_place.js
// at gitlab-org/gitlab@c1d6307db035e16ac4318614f5bdfdae10c1e6ee.
// Copyright (c) 2011-present GitLab Inc., MIT Expat. See ./LICENSE.gitlab.txt.

export type PlayheadLayout = { lefts: number[]; step: number };

type Measurable = Pick<Element, 'getBoundingClientRect'>;

export const PLAYHEAD_WIDTH = 2;

// Week columns are sized in fractions of the grid, so measure them unrounded, unlike
// offsetLeft, whose rounding would add up across the year and leave the playhead behind.
export const measureColumns = (
  grid: Measurable & Pick<Element, 'clientLeft'>,
  columns: Measurable[],
): PlayheadLayout => {
  const left = grid.getBoundingClientRect().left + grid.clientLeft;
  const lefts = columns.map((column) => column.getBoundingClientRect().left - left);

  return {
    lefts,
    // Averaged over the year, so it matches the columns on average too.
    step:
      lefts.length > 1
        ? (lefts[lefts.length - 1] - lefts[0]) / (lefts.length - 1)
        : columns[0].getBoundingClientRect().width,
  };
};

// Within each week, so the playhead reaches every column as its notes play.
export const frontAt = ({ lefts, step }: PlayheadLayout, position: number) => {
  const at = position * lefts.length;
  const week = Math.min(Math.floor(at), lefts.length - 1);

  return lefts[week] + (at - week) * step;
};

export const playheadLeft = (front: number) => `${front - PLAYHEAD_WIDTH / 2}px`;
