const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const directory = path.resolve(__dirname, '../lib/contributionMusic');

function load(name, sandbox = {}) {
  const sourcePath = path.join(directory, `${name}.ts`);
  const compiled = ts.transpileModule(fs.readFileSync(sourcePath, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const module = { exports: {} };

  vm.runInNewContext(compiled, { module, exports: module.exports, ...sandbox }, { filename: sourcePath });

  return module.exports;
}

const loadPlayerModel = () =>
  load('playerModel', {
    require: (id) => {
      assert.equal(id, './song');

      return load('song');
    },
  });

// Values from the module live in another realm, so compare them as plain data.
const plain = (value) => JSON.parse(JSON.stringify(value));

const isoDate = (day) => `2026-03-${String(day).padStart(2, '0')}`;

// 2026-03-01 is a Sunday, so these are two full Sunday-to-Saturday weeks.
const twoWeeks = (dayFor) => [
  { days: [1, 2, 3, 4, 5, 6, 7].map((day) => ({ date: isoDate(day), ...dayFor(day) })) },
  { days: [8, 9, 10, 11, 12, 13, 14].map((day) => ({ date: isoDate(day), ...dayFor(day) })) },
];

const allActive = () => twoWeeks(() => ({ count: 1, level: 1 }));

const activeUntil = (lastActiveDay) =>
  twoWeeks((day) => (day <= lastActiveDay ? { count: 1, level: 1 } : { count: 0, level: 0 }));

const oneDay = (count) => [{ days: [{ date: '2026-03-01', count, level: count > 0 ? 1 : 0 }] }];

// The last week of February 2026, then the first week of March.
const februaryIntoMarch = () => [
  {
    days: [22, 23, 24, 25, 26, 27, 28].map((day) => ({ date: `2026-02-${day}`, count: 0, level: 0 })),
  },
  { days: [1, 2, 3, 4, 5, 6, 7].map((day) => ({ date: isoDate(day), count: 0, level: 0 })) },
];

test('pickVariant picks the same variant for the same seed', () => {
  const { pickVariant } = loadPlayerModel();
  const variants = ['a', 'b', 'c', 'd', 'e'];

  assert.equal(pickVariant(variants, 'a'), 'c');
  assert.equal(pickVariant(variants, 'ab'), 'a');
  assert.equal(pickVariant(variants, 'abc'), 'e');
});

test('songMessage names the user in the variants written for someone else', () => {
  const { songMessage } = loadPlayerModel();

  assert.equal(songMessage({ username: 'a', weeks: oneDay(1) }), "@a's contributions, remixed.");
  assert.equal(songMessage({ username: 'a', weeks: oneDay(0) }), "@a's year, merged.");
});

test('songFacts names the key, scale and tempo of the song', () => {
  const { songFacts } = loadPlayerModel();

  assert.deepEqual(plain(songFacts(allActive())), { key: 'D', scale: 'Minor pentatonic', bpm: 95 });
});

test('songFacts has nothing to say about an empty calendar', () => {
  const { songFacts } = loadPlayerModel();

  assert.equal(songFacts(activeUntil(0)), null);
  assert.equal(songFacts([]), null);
});

test('stamp writes the key, scale and tempo on one line', () => {
  const { stamp } = loadPlayerModel();

  assert.equal(
    stamp({ key: 'D', scale: 'Minor pentatonic', bpm: 95 }),
    '/ D Minor pentatonic \u00b7 95 BPM',
  );
});

test('totalContributions adds up every day shown', () => {
  const { totalContributions } = loadPlayerModel();

  assert.equal(totalContributions(allActive()), 14);
  assert.equal(totalContributions([]), 0);
});

test('countParts separates the digits from the thousands separator', () => {
  const { countParts } = loadPlayerModel();

  assert.deepEqual(plain(countParts(1234)), [
    { text: '1', isDigits: true },
    { text: ',', isDigits: false },
    { text: '234', isDigits: true },
  ]);
  assert.deepEqual(plain(countParts(7)), [{ text: '7', isDigits: true }]);
});

test('weekEnterDelay ripples the weeks in 10 ms apart after the graph delay', () => {
  const { weekEnterDelay } = loadPlayerModel();

  assert.equal(weekEnterDelay(0), 250);
  assert.equal(weekEnterDelay(52), 770);
});

test('monthMarkers labels the week holding the first of the month', () => {
  const { monthMarkers } = loadPlayerModel();

  assert.deepEqual(plain(monthMarkers(allActive())), [{ weekIndex: 0, month: 2, left: '0%' }]);
});

test('monthMarkers drops a label that the next one would crowd', () => {
  const { monthMarkers } = loadPlayerModel();

  assert.deepEqual(plain(monthMarkers(februaryIntoMarch())), [
    { weekIndex: 1, month: 2, left: '50%' },
  ]);
});

test('monthMarkers reads the same months in every time zone', () => {
  const previous = process.env.TZ;

  process.env.TZ = 'America/Los_Angeles';

  try {
    const { monthMarkers } = loadPlayerModel();

    assert.deepEqual(plain(monthMarkers(februaryIntoMarch())), [
      { weekIndex: 1, month: 2, left: '50%' },
    ]);
  } finally {
    if (previous === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = previous;
    }
  }
});

test('isFullGraph needs 16 px for each week', () => {
  const { isFullGraph } = loadPlayerModel();

  assert.equal(isFullGraph({ graphWidth: 848, weekCount: 53 }), true);
  assert.equal(isFullGraph({ graphWidth: 847, weekCount: 53 }), false);
});

test('graphPlacement moves the playhead across a graph that fits', () => {
  const { graphPlacement } = loadPlayerModel();

  assert.deepEqual(
    plain(
      graphPlacement({ position: 0.5, graphWidth: 1060, trackWidth: 1000, trackLeft: 30, weekCount: 53 }),
    ),
    { trackShift: null, playheadLeft: '530px' },
  );
});

test('graphPlacement slides a graph that does not fit under a centred playhead', () => {
  const { graphPlacement } = loadPlayerModel();

  assert.deepEqual(
    plain(
      graphPlacement({ position: 0.5, graphWidth: 400, trackWidth: 1590, trackLeft: 0, weekCount: 53 }),
    ),
    { trackShift: -595, playheadLeft: '50%' },
  );
});

test('playerState says why a year cannot be played', () => {
  const { playerState } = loadPlayerModel();

  assert.equal(playerState({ hasAudio: false, weeks: allActive() }), 'unsupported');
  assert.equal(playerState({ hasAudio: true, weeks: activeUntil(3) }), 'empty');
  assert.equal(playerState({ hasAudio: true, weeks: activeUntil(4) }), 'ready');
});

test('the GitLab theme keeps the colours of GitLab\'s player', () => {
  const { PLAYER_THEMES } = loadPlayerModel();

  assert.deepEqual(plain(PLAYER_THEMES.gitlab.cells), [
    '#28272d',
    '#483698',
    '#6a54c0',
    '#927cd7',
    '#c9beef',
  ]);
  assert.deepEqual(plain(PLAYER_THEMES.gitlab.lit), [
    null,
    '#fdf0d5',
    '#fb8017',
    '#f15168',
    '#7862c8',
  ]);
});
