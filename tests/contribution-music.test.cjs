const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const sourcePath = path.resolve(__dirname, '../lib/contributionMusic/song.ts');

function loadSong() {
  const source = fs.readFileSync(sourcePath, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const module = { exports: {} };

  vm.runInNewContext(compiled, { module, exports: module.exports }, { filename: sourcePath });

  return module.exports;
}

// Values from the module live in another realm, so compare them as plain data.
const plain = (value) => JSON.parse(JSON.stringify(value));

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

const MAJOR_PENTATONIC = [0, 2, 4, 7, 9];

const isoDate = (day) => `2026-03-${String(day).padStart(2, '0')}`;

// 2026-03-01 is a Sunday, so these are two full Sunday-to-Saturday weeks.
const twoWeeks = (dayFor) => [
  { days: [1, 2, 3, 4, 5, 6, 7].map((day) => ({ date: isoDate(day), ...dayFor(day) })) },
  { days: [8, 9, 10, 11, 12, 13, 14].map((day) => ({ date: isoDate(day), ...dayFor(day) })) },
];

const allActiveAt = (level) => twoWeeks(() => ({ count: 1, level }));

const frequenciesOf = (column) => column.map(({ frequency }) => frequency);

const assertFrequencies = (actual, midis) => {
  assert.equal(actual.length, midis.length);
  midis.forEach((midi, index) => {
    assert.ok(
      Math.abs(actual[index] - hz(midi)) < 1e-9,
      `note ${index}: expected midi ${midi} (${hz(midi)} Hz), got ${actual[index]} Hz`,
    );
  });
};

test('midiToFrequency tunes A4 to 440 Hz and C3 to 130.81 Hz', () => {
  const { midiToFrequency } = loadSong();

  assert.equal(midiToFrequency(69), 440);
  assert.ok(Math.abs(midiToFrequency(48) - 130.8128) < 0.001);
});

test('weekdayOf reads the weekday from the date string', () => {
  const { weekdayOf } = loadSong();

  assert.equal(weekdayOf('2026-03-01'), 0);
  assert.equal(weekdayOf('2026-03-04'), 3);
});

test('countActiveDays counts the days with contributions', () => {
  const { countActiveDays } = loadSong();
  const weeks = twoWeeks((day) => ({ count: day % 3 === 0 ? 2 : 0, level: day % 3 === 0 ? 1 : 0 }));

  assert.equal(countActiveDays(weeks), 4);
  assert.equal(countActiveDays([]), 0);
});

test('buildPitches lays the scale out from Saturday up to Sunday', () => {
  const { buildPitches } = loadSong();

  assert.deepEqual(
    plain(buildPitches({ intervals: MAJOR_PENTATONIC, keyOffset: 0 })),
    [76, 72, 67, 62, 57, 52, 48],
  );
});

test('buildPitches transposes keys above F# downwards', () => {
  const { buildPitches } = loadSong();

  assert.deepEqual(
    plain(buildPitches({ intervals: MAJOR_PENTATONIC, keyOffset: 7 })),
    [71, 67, 62, 57, 52, 47, 43],
  );
});

test('buildPitches wraps a negative degree offset into the octave below', () => {
  const { buildPitches } = loadSong();

  assert.equal(
    buildPitches({ intervals: MAJOR_PENTATONIC, keyOffset: 0, degreeOffset: -2 })[6],
    43,
  );
});

test('deriveSettings picks the key from the busiest month and the slowest tempo for a full calendar', () => {
  const { deriveSettings } = loadSong();

  assert.deepEqual(plain(deriveSettings(allActiveAt(1))), {
    musicKey: 2,
    scale: 'minorPentatonic',
    bpm: 95,
  });
});

test('deriveSettings picks brighter scales for higher contribution levels', () => {
  const { deriveSettings } = loadSong();

  assert.equal(deriveSettings(allActiveAt(2)).scale, 'yo');
  assert.equal(deriveSettings(allActiveAt(3)).scale, 'majorPentatonic');
  assert.equal(deriveSettings(allActiveAt(4)).scale, 'majorPentatonic');
});

test('deriveSettings speeds up a sparse calendar', () => {
  const { deriveSettings } = loadSong();
  const weeks = twoWeeks((day) => (day === 5 ? { count: 1, level: 1 } : { count: 0, level: 0 }));

  assert.equal(deriveSettings(weeks).bpm, 196);
});

test('deriveSettings returns null without any contributions', () => {
  const { deriveSettings } = loadSong();

  assert.equal(deriveSettings(twoWeeks(() => ({ count: 0, level: 0 }))), null);
  assert.equal(deriveSettings([]), null);
});

test('deriveSettings and weekdayOf do not depend on the local time zone', () => {
  const previous = process.env.TZ;
  process.env.TZ = 'America/Los_Angeles';

  try {
    const { deriveSettings, weekdayOf } = loadSong();
    const weeks = [{ days: [{ date: '2026-03-01', count: 1, level: 1 }] }];

    assert.equal(weekdayOf('2026-03-01'), 0);
    assert.equal(deriveSettings(weeks).musicKey, 2);
  } finally {
    if (previous === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = previous;
    }
  }
});

test('toColumns shifts quiet weeks down and busy weeks up the scale', () => {
  const { toColumns, VOICES } = loadSong();
  const weeks = [
    { days: [{ date: '2026-03-01', count: 1, level: 1 }] },
    { days: [{ date: '2026-03-08', count: 5, level: 1 }] },
    { days: [{ date: '2026-03-15', count: 10, level: 1 }] },
  ];

  const columns = toColumns({ weeks, intervals: MAJOR_PENTATONIC, keyOffset: 0 });

  assert.equal(columns.length, 3);
  assertFrequencies(columns.flatMap(frequenciesOf), [74, 76, 79]);
  columns.forEach((column) => {
    assert.equal(column.length, 1);
    assert.equal(column[0].voice, VOICES[1]);
    assert.equal(column[0].columnGain, 1);
  });
});

test('toColumns gives each contribution level its own voice', () => {
  const { toColumns, VOICES } = loadSong();
  const weeks = [
    {
      days: [1, 2, 3, 4].map((level) => ({ date: isoDate(level), count: level, level })),
    },
  ];

  const [column] = toColumns({ weeks, intervals: MAJOR_PENTATONIC, keyOffset: 0 });

  assert.deepEqual(
    Array.from(column, ({ voice }) => voice),
    [VOICES[1], VOICES[2], VOICES[3], VOICES[4]],
  );
});

test('toColumns quietens notes that share a week and leaves empty weeks silent', () => {
  const { toColumns } = loadSong();
  const weeks = twoWeeks((day) =>
    day === 1 || day === 2 ? { count: 1, level: 1 } : { count: 0, level: 0 },
  );

  const columns = toColumns({ weeks, intervals: MAJOR_PENTATONIC, keyOffset: 0 });

  assert.equal(columns[0].length, 2);
  columns[0].forEach(({ columnGain }) => {
    assert.ok(Math.abs(columnGain - 1 / Math.sqrt(2)) < 1e-9);
  });
  assert.deepEqual(plain(columns[1]), []);
});

test('toColumns plays a short first week on its real weekdays', () => {
  const { toColumns } = loadSong();
  const weeks = [
    {
      days: [4, 5, 6, 7].map((day) => ({ date: isoDate(day), count: 1, level: 1 })),
    },
  ];

  const [column] = toColumns({ weeks, intervals: MAJOR_PENTATONIC, keyOffset: 0 });

  assertFrequencies(frequenciesOf(column), [62, 57, 52, 48]);
});

test('buildSong turns the calendar into one column per week at the derived tempo', () => {
  const { buildSong } = loadSong();

  const song = buildSong(allActiveAt(1));

  assert.equal(song.columns.length, 2);
  assert.ok(Math.abs(song.columnsPerSecond - (95 / 60) * 2) < 1e-9);
  // D minor pentatonic, from Sunday down to Saturday.
  assertFrequencies(frequenciesOf(song.columns[0]), [79, 74, 69, 65, 60, 55, 50]);
});

test('buildSong returns null for an empty calendar', () => {
  const { buildSong } = loadSong();

  assert.equal(buildSong(twoWeeks(() => ({ count: 0, level: 0 }))), null);
});

test('toneFor plays a single day in C major pentatonic when the calendar is empty', () => {
  const { toneFor, VOICES } = loadSong();

  const tone = toneFor({ weeks: [], date: '2026-03-04', step: 0 });

  assert.equal(tone.length, 1);
  assert.equal(tone[0].length, 1);
  assertFrequencies(frequenciesOf(tone[0]), [62]);
  assert.equal(tone[0][0].voice, VOICES[2]);
});

test('toneFor climbs the scale with each step', () => {
  const { toneFor } = loadSong();

  const tone = toneFor({ weeks: [], date: '2026-03-04', step: 1 });

  assertFrequencies(frequenciesOf(tone[0]), [64]);
});

test("toneFor uses the calendar's own key and scale", () => {
  const { toneFor } = loadSong();

  const tone = toneFor({ weeks: allActiveAt(1), date: '2026-03-04', step: 0 });

  // Wednesday in D minor pentatonic.
  assertFrequencies(frequenciesOf(tone[0]), [65]);
});

test('advanceStreak climbs on quick repeat clicks and starts over after the fifth', () => {
  const { advanceStreak } = loadSong();
  let streak = { key: null, clicks: 0, at: 0 };
  const steps = [0, 500, 900, 1300, 1700, 1800].map((now) => {
    const next = advanceStreak(streak, '2026-03-04', now);

    streak = next.streak;

    return next.step;
  });

  assert.deepEqual(steps, [0, 1, 2, 3, 4, 0]);
});

test('advanceStreak starts over after a pause or on another day', () => {
  const { advanceStreak } = loadSong();
  const first = advanceStreak({ key: null, clicks: 0, at: 0 }, '2026-03-04', 100);

  assert.equal(advanceStreak(first.streak, '2026-03-04', 1099).step, 1);
  assert.equal(advanceStreak(first.streak, '2026-03-04', 1100).step, 0);
  assert.equal(advanceStreak(first.streak, '2026-03-05', 200).step, 0);
});

test('advanceStreak opens the player on the fifth quick click', () => {
  const { advanceStreak } = loadSong();
  let streak = { key: null, clicks: 0, at: 0 };
  const opens = [0, 500, 900, 1300, 1700].map((now) => {
    const next = advanceStreak(streak, '2026-03-04', now);

    streak = next.streak;

    return next.opens;
  });

  assert.deepEqual(opens, [false, false, false, false, true]);
});

test('advanceStreak does not open the player on a click on another day', () => {
  const { advanceStreak } = loadSong();
  let streak = { key: null, clicks: 0, at: 0 };

  [0, 500, 900, 1300].forEach((now) => {
    streak = advanceStreak(streak, '2026-03-04', now).streak;
  });

  assert.equal(advanceStreak(streak, '2026-03-05', 1700).opens, false);
});

test('every scale has a name to show', () => {
  const { SCALES } = loadSong();

  assert.deepEqual(
    plain(SCALES.map(({ text }) => text)),
    ['Major pentatonic', 'Minor pentatonic', 'Egyptian', 'Yo (Japanese)'],
  );
});
