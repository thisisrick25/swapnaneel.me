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

  vm.runInNewContext(
    compiled,
    { module, exports: module.exports, ...sandbox },
    { filename: sourcePath },
  );

  return module.exports;
}

// Values from the module live in another realm, so compare them as plain data.
const plain = (value) => JSON.parse(JSON.stringify(value));

// The synth on a hand-cranked clock: nothing runs until the test resolves the
// audio context's resume() or calls tick().
function loadSynth() {
  const intervals = new Map();
  const frames = new Map();
  const audio = { oscillators: 0, resumes: [], context: null };
  let nextId = 1;

  const param = () => ({
    value: 0,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
  });
  const node = () => ({
    gain: param(),
    frequency: param(),
    detune: param(),
    Q: param(),
    delayTime: param(),
    connect: (next) => next,
    disconnect() {},
    start() {},
    stop() {},
  });

  class AudioContext {
    constructor() {
      this.currentTime = 0;
      this.destination = node();
      audio.context = this;
    }

    createGain = node;
    createWaveShaper = node;
    createDelay = node;
    createBiquadFilter = node;

    createAnalyser() {
      const analyser = node();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.8;
      analyser.frequencyBinCount = 128;
      analyser.getByteFrequencyData = (data) => data.fill(0);
      return analyser;
    }

    createOscillator() {
      audio.oscillators += 1;

      return node();
    }

    resume() {
      return new Promise((resolve) => {
        audio.resumes.push(resolve);
      });
    }

    close() {}
  }

  const synth = load('synth', {
    require: (id) => {
      assert.equal(id, './song');

      return load('song');
    },
    window: { AudioContext },
    setInterval: (callback) => {
      nextId += 1;
      intervals.set(nextId, callback);

      return nextId;
    },
    clearInterval: (id) => intervals.delete(id),
    setTimeout: () => 0,
    requestAnimationFrame: (callback) => {
      nextId += 1;
      frames.set(nextId, callback);

      return nextId;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
  });

  // Moves the audio clock, then runs the scheduler and one animation frame.
  const tick = (seconds) => {
    audio.context.currentTime = seconds;
    [...intervals.values()].forEach((callback) => callback());

    const pending = [...frames.values()];
    frames.clear();
    pending.forEach((callback) => callback());
  };

  return { synth, audio, intervals, frames, tick };
}

// A level 1 note: its voice has two oscillators.
const noteFrom = (song) => ({ frequency: 440, voice: song.VOICES[1] });

const record = () => {
  const seen = { columns: [], positions: [], ends: 0 };

  return {
    seen,
    callbacks: {
      onColumn: (column) => seen.columns.push(column),
      onPosition: (position) => seen.positions.push(position),
      onEnd: () => {
        seen.ends += 1;
      },
    },
  };
};

test('plays each column once in order, then reports the end', async () => {
  const { synth, audio, intervals, frames, tick } = loadSynth();
  const { seen, callbacks } = record();
  const player = synth.createPlayer(callbacks);

  // Two columns a second: after the 0.1 s lead-in they start at 0.1 s and 0.6 s.
  const started = player.start({
    columns: [[noteFrom(load('song'))], []],
    columnsPerSecond: 2,
    loop: false,
  });
  audio.resumes[0]();
  await started;

  assert.equal(audio.oscillators, 2);

  tick(0.2);
  assert.deepEqual(seen.columns, [0]);

  tick(0.6);
  assert.deepEqual(seen.columns, [0, 1]);
  assert.equal(seen.ends, 0);

  tick(1.1);
  assert.deepEqual(seen.columns, [0, 1]);
  assert.equal(seen.ends, 1);
  assert.equal(audio.oscillators, 2);
  assert.equal(intervals.size, 0);
  assert.equal(frames.size, 0);

  // 0.1 s and 0.5 s into a 1 s run.
  assert.ok(Math.abs(seen.positions[0] - 0.1) < 1e-9);
  assert.ok(Math.abs(seen.positions[1] - 0.5) < 1e-9);
});

test('a looping song starts over instead of ending', async () => {
  const { synth, audio, tick } = loadSynth();
  const { seen, callbacks } = record();
  const player = synth.createPlayer(callbacks);

  const started = player.start({
    columns: [[noteFrom(load('song'))], []],
    columnsPerSecond: 2,
    loop: true,
  });
  audio.resumes[0]();
  await started;

  tick(0.2);
  tick(0.6);
  tick(1.1);

  assert.deepEqual(seen.columns, [0, 1, 0]);
  assert.equal(seen.ends, 0);
  assert.equal(audio.oscillators, 4);
});

test('stop silences the song and its callbacks', async () => {
  const { synth, audio, intervals, frames, tick } = loadSynth();
  const { seen, callbacks } = record();
  const player = synth.createPlayer(callbacks);

  const started = player.start({
    columns: [[noteFrom(load('song'))], [noteFrom(load('song'))]],
    columnsPerSecond: 2,
    loop: false,
  });
  audio.resumes[0]();
  await started;
  tick(0.2);

  player.stop();
  tick(0.6);
  tick(1.1);

  assert.deepEqual(seen.columns, [0]);
  assert.equal(seen.ends, 0);
  assert.equal(audio.oscillators, 2);
  assert.equal(intervals.size, 0);
  assert.equal(frames.size, 0);
});

test('a stop pressed before the audio is ready leaves nothing playing', async () => {
  const { synth, audio, intervals, frames } = loadSynth();
  const { callbacks } = record();
  const player = synth.createPlayer(callbacks);

  const started = player.start({
    columns: [[noteFrom(load('song'))]],
    columnsPerSecond: 2,
    loop: false,
  });
  player.stop();
  audio.resumes[0]();
  await started;

  assert.equal(audio.oscillators, 0);
  assert.equal(intervals.size, 0);
  assert.equal(frames.size, 0);
});

test('destroying the player before the audio is ready leaves nothing playing', async () => {
  const { synth, audio, intervals, frames } = loadSynth();
  const { callbacks } = record();
  const player = synth.createPlayer(callbacks);

  const started = player.start({
    columns: [[noteFrom(load('song'))]],
    columnsPerSecond: 2,
    loop: false,
  });
  player.destroy();
  audio.resumes[0]();
  await started;

  assert.equal(audio.oscillators, 0);
  assert.equal(intervals.size, 0);
  assert.equal(frames.size, 0);
});

test('a second start before the audio is ready replaces the first', async () => {
  const { synth, audio, intervals, frames, tick } = loadSynth();
  const { seen, callbacks } = record();
  const player = synth.createPlayer(callbacks);
  const song = load('song');

  const first = player.start({
    columns: [[noteFrom(song)], [noteFrom(song)], [noteFrom(song)]],
    columnsPerSecond: 2,
    loop: false,
  });
  const second = player.start({ columns: [[noteFrom(song)]], columnsPerSecond: 2, loop: false });
  audio.resumes.forEach((resolve) => resolve());
  await Promise.all([first, second]);

  assert.equal(audio.oscillators, 2);
  assert.equal(intervals.size, 1);
  assert.equal(frames.size, 1);

  // The one-column song ends after its single column; the first never plays.
  tick(0.2);
  tick(0.6);
  assert.deepEqual(seen.columns, [0]);
  assert.equal(seen.ends, 1);
  assert.equal(intervals.size, 0);
});

// A 10px square in a calendar whose columns are 12px apart.
const square = () => ({
  getBoundingClientRect: () => ({ width: 10 }),
  animate: (keyframes, options) => ({ keyframes, options }),
});

test('the glow sweeps the given colours across a square, dimmer on quieter days', () => {
  const glow = load('glow');

  // Level 2 glows at 0.65 strength: alpha 0.65 * 255 = 166 = a6.
  const { keyframes, options } = glow.glowCell(square(), {
    level: 2,
    color: 'rgb(64, 196, 99)',
    stops: glow.GLOW_STOPS.github,
    columnMs: 120,
    step: 12,
    reducedMotion: false,
  });

  assert.equal(
    keyframes[0].backgroundImage,
    'linear-gradient(to right, #f0fff400 0%, #9be9a8a6 60%, #56d364a6 100%), ' +
      'linear-gradient(rgb(64, 196, 99), rgb(64, 196, 99))',
  );
  // The glow trails two columns (24px) and starts wholly left of the square.
  assert.equal(keyframes[0].backgroundSize, '24px 100%, 34px 100%');
  assert.equal(keyframes[0].backgroundPosition, '-24px 0, -34px 0');
  assert.equal(keyframes[1].backgroundPosition, '10px 0, 0 0');
  // 34px of travel at one 12px column every 120ms.
  assert.equal(options.duration, 340);
});

test('the glow is full strength on the busiest days', () => {
  const glow = load('glow');

  const { keyframes } = glow.glowCell(square(), {
    level: 4,
    color: 'rgb(176, 58, 20)',
    stops: glow.GLOW_STOPS.gitlab,
    columnMs: 120,
    step: 12,
    reducedMotion: false,
  });

  assert.equal(
    keyframes[0].backgroundImage,
    'linear-gradient(to right, #fdf0d500 0%, #f7b951ff 60%, #fb8017ff 100%), ' +
      'linear-gradient(rgb(176, 58, 20), rgb(176, 58, 20))',
  );
});

test('with reduced motion the glow fades in place instead of sweeping', () => {
  const glow = load('glow');

  const { keyframes, options } = glow.glowCell(square(), {
    level: 2,
    color: 'rgb(64, 196, 99)',
    stops: glow.GLOW_STOPS.github,
    columnMs: 120,
    step: 12,
    reducedMotion: true,
  });

  assert.deepEqual(plain(keyframes), [
    { backgroundColor: '#56d364a6' },
    { backgroundColor: 'rgb(64, 196, 99)' },
  ]);
  assert.deepEqual(plain(options), { duration: 240, easing: 'ease-out' });
});

test('each calendar has its own playhead colour', () => {
  const glow = load('glow');

  assert.deepEqual(plain(glow.PLAYHEAD_COLOR), { github: '#56d364', gitlab: '#fb8017' });
});

// A grid whose week columns sit at the given viewport positions.
const gridAt = ({ left, border = 0 }) => ({
  clientLeft: border,
  getBoundingClientRect: () => ({ left }),
});
const columnAt = (left, width = 10) => ({
  getBoundingClientRect: () => ({ left, width }),
});

test('week columns are measured from the grid edge without rounding', () => {
  const { measureColumns } = load('playhead');

  const layout = measureColumns(gridAt({ left: 100.5, border: 1 }), [
    columnAt(101.5),
    columnAt(112.25),
    columnAt(123),
  ]);

  assert.deepEqual(plain(layout), { lefts: [0, 10.75, 21.5], step: 10.75 });
});

test('a calendar with a single week steps by that week\'s width', () => {
  const { measureColumns } = load('playhead');

  const layout = measureColumns(gridAt({ left: 40 }), [columnAt(40, 12.5)]);

  assert.deepEqual(plain(layout), { lefts: [0], step: 12.5 });
});

test('the playhead front moves through each week as the song plays', () => {
  const { frontAt } = load('playhead');
  const layout = { lefts: [0, 10, 20, 30], step: 10 };

  assert.equal(frontAt(layout, 0), 0);
  assert.equal(frontAt(layout, 0.5), 20);
  assert.equal(frontAt(layout, 0.625), 25);
});

test('the playhead front follows uneven columns, not an even split of the grid', () => {
  const { frontAt } = load('playhead');

  // Halfway through the third of three weeks: its own left edge plus half a step.
  assert.equal(frontAt({ lefts: [0, 11, 21], step: 10.5 }, 2.5 / 3), 26.25);
});

test('the playhead front stops at the last week\'s far edge', () => {
  const { frontAt } = load('playhead');

  assert.equal(frontAt({ lefts: [0, 10, 20, 30], step: 10 }, 1), 40);
});

test('the playhead is centred on its front', () => {
  const { playheadLeft } = load('playhead');

  assert.equal(playheadLeft(20), '19px');
  assert.equal(playheadLeft(10.75), '9.75px');
});

function fakeCanvas() {
  const rects = [];
  const cleared = [];
  const context = {
    fillStyle: '',
    setTransform() {},
    clearRect(...area) {
      cleared.push(area);
    },
    fillRect(...rect) {
      rects.push([context.fillStyle, ...rect]);
    },
  };

  return { canvas: { clientWidth: 100, clientHeight: 50, width: 0, height: 0, getContext: () => context }, rects, cleared };
}

test('the empty wave is drawn at the screen\'s pixel density', () => {
  const { drawEmptyWave } = load('emptyWave', { window: { devicePixelRatio: 2 } });
  const { canvas, rects, cleared } = fakeCanvas();

  drawEmptyWave(canvas);

  assert.equal(canvas.width, 200);
  assert.equal(canvas.height, 100);
  assert.deepEqual(cleared, [[0, 0, 100, 50]]);
  assert.ok(rects.length > 0);
});

test('the empty wave is the same every time it is drawn', () => {
  const { drawEmptyWave } = load('emptyWave', { window: { devicePixelRatio: 1 } });
  const first = fakeCanvas();
  const second = fakeCanvas();

  drawEmptyWave(first.canvas);
  drawEmptyWave(second.canvas);

  assert.deepEqual(first.rects, second.rects);
  assert.equal(first.rects[0].length, 5);
});
