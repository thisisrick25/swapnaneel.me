// Adapted from GitLab's contribution music:
// app/assets/javascripts/easter_eggs/contribution_music/synth.js
// at gitlab-org/gitlab@c1d6307db035e16ac4318614f5bdfdae10c1e6ee.
// Copyright (c) 2011-present GitLab Inc., MIT Expat. See ./LICENSE.gitlab.txt.

import { BRIGHT_DECAY, GATE, RELEASE, type Note } from './song';

const MASTER_GAIN = 0.7;
const ECHO_SECONDS = 0.3;
const ECHO_FEEDBACK = 0.3;
const ECHO_MIX = 0.18;
const ECHO_DAMP_HZ = 3200;
const ECHO_RUMBLE_HZ = 220;
const SILENCE = 0.0001;
const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD_SECONDS = 0.12;
const LEAD_IN_SECONDS = 0.1;
const FADE_SECONDS = 0.05;

type PlayerCallbacks = {
  onColumn: (column: number) => void;
  onPosition: (position: number) => void;
  onEnd: () => void;
};

type StartOptions = { columns: Note[][]; columnsPerSecond: number; loop: boolean };

export type Player = {
  start: (options: StartOptions) => Promise<void>;
  stop: () => void;
  destroy: () => void;
  readSpectrum: () => Uint8Array;
};

type ScheduledNote = Note & { startTime: number; columnSeconds: number };

type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };

const audioContextClass = () => window.AudioContext || (window as AudioWindow).webkitAudioContext;

export const isAudioSupported = () => Boolean(audioContextClass());

const loudness = (frequency: number) => {
  if (frequency < 330) {
    return Math.min(2.2, (330 / frequency) ** 0.45);
  }

  return frequency > 1400 ? (1400 / frequency) ** 0.12 : 1;
};

const softClipCurve = () => {
  const samples = 1024;

  return Float32Array.from({ length: samples }, (_, index) => {
    const x = (index / (samples - 1)) * 2 - 1;

    return (x * (27 + x * x)) / (27 + 9 * x * x);
  });
};

export const createPlayer = ({ onColumn, onPosition, onEnd }: PlayerCallbacks): Player => {
  let context: AudioContext | null = null;
  let master: GainNode | null = null;
  let analyser: AnalyserNode | null = null;
  let bus: GainNode | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let frame: number | null = null;

  let columns: Note[][] = [];
  let secondsPerColumn = 1 / 6;
  let shouldLoop = true;

  let nextColumn = 0;
  let queue: { column: number | null; time: number }[] = [];
  let startedAt = 0;
  let runSeconds = 0;

  // Counts stops, so a start still waiting on the audio context can tell it has been stopped or
  // replaced. GitLab's player carries on in that case; this one gives up.
  let stops = 0;

  const buildChain = (audio: AudioContext) => {
    master = audio.createGain();
    master.gain.value = MASTER_GAIN;

    const shaper = audio.createWaveShaper();
    shaper.curve = softClipCurve();

    const delay = audio.createDelay(1);
    delay.delayTime.value = ECHO_SECONDS;
    const rumble = audio.createBiquadFilter();
    rumble.type = 'highpass';
    rumble.frequency.value = ECHO_RUMBLE_HZ;
    const damp = audio.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = ECHO_DAMP_HZ;
    const feedback = audio.createGain();
    feedback.gain.value = ECHO_FEEDBACK;
    const wet = audio.createGain();
    wet.gain.value = ECHO_MIX;

    analyser = audio.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.8;

    master.connect(shaper);
    master.connect(delay);
    delay.connect(rumble).connect(damp).connect(feedback).connect(delay);
    delay.connect(wet).connect(shaper);
    shaper.connect(analyser).connect(audio.destination);
  };

  const playNote = (
    audio: AudioContext,
    output: GainNode,
    { frequency, voice, columnGain = 1, startTime, columnSeconds }: ScheduledNote,
  ) => {
    const filter = audio.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = voice.cutoff;
    filter.Q.value = 0.7;

    const envelope = audio.createGain();
    const peak = voice.gain * loudness(frequency) * columnGain;
    const peakTime = startTime + voice.attack;

    const endTime = voice.sustain
      ? startTime + columnSeconds * (GATE + RELEASE)
      : peakTime + voice.decay;

    envelope.gain.setValueAtTime(SILENCE, startTime);
    envelope.gain.linearRampToValueAtTime(peak, peakTime);

    if (voice.sustain) {
      envelope.gain.setValueAtTime(peak, Math.max(peakTime, startTime + columnSeconds * GATE));
    }

    envelope.gain.exponentialRampToValueAtTime(SILENCE, endTime);
    filter.connect(envelope).connect(output);

    const parts = [{ wave: voice.wave, ratio: 1, detune: 0, gain: 1, bright: false }];

    if (voice.partial) {
      parts.push({ ratio: 1, detune: 0, gain: 1, bright: false, ...voice.partial });
    }

    parts.forEach((part) => {
      const oscillator = audio.createOscillator();
      oscillator.type = part.wave;
      oscillator.frequency.value = frequency * part.ratio;
      oscillator.detune.value = part.detune;

      const level = audio.createGain();
      level.gain.setValueAtTime(part.gain, startTime);

      if (part.bright) {
        level.gain.exponentialRampToValueAtTime(
          SILENCE,
          startTime + voice.attack + voice.decay * BRIGHT_DECAY,
        );
      }

      oscillator.connect(level).connect(filter);
      oscillator.start(startTime);
      oscillator.stop(endTime);
    });
  };

  const timeOf = (index: number) => startedAt + index * secondsPerColumn;

  const schedule = () => {
    const audio = context;
    const output = bus;

    if (!audio || !output) {
      return;
    }

    while (timeOf(nextColumn) < audio.currentTime + SCHEDULE_AHEAD_SECONDS) {
      if (!shouldLoop && nextColumn > 0 && nextColumn % columns.length === 0) {
        queue.push({ column: null, time: timeOf(nextColumn) });

        if (timer !== null) {
          clearInterval(timer);
        }

        timer = null;
        return;
      }

      const startTime = timeOf(nextColumn);
      const column = nextColumn % columns.length;
      const columnSeconds = secondsPerColumn;

      columns[column].forEach((note) =>
        playNote(audio, output, { ...note, startTime, columnSeconds }),
      );
      queue.push({ column, time: startTime });

      nextColumn += 1;
    }
  };

  const stop = () => {
    if (timer !== null) {
      clearInterval(timer);
    }

    if (frame !== null) {
      cancelAnimationFrame(frame);
    }

    timer = null;
    frame = null;
    queue = [];
    stops += 1;

    if (bus && context) {
      const finished = bus;
      bus = null;

      finished.gain.setValueAtTime(finished.gain.value, context.currentTime);
      finished.gain.linearRampToValueAtTime(SILENCE, context.currentTime + FADE_SECONDS);
      setTimeout(() => finished.disconnect(), FADE_SECONDS * 2000);
    }
  };

  const followAudioClock = () => {
    const audio = context;

    if (!audio) {
      return;
    }

    const elapsed = Math.max(audio.currentTime - startedAt, 0);

    onPosition((elapsed % runSeconds) / runSeconds);

    while (queue.length && queue[0].time <= audio.currentTime) {
      const { column } = queue.shift()!;

      if (column === null) {
        stop();
        onEnd();
        return;
      }

      onColumn(column);
    }

    frame = requestAnimationFrame(followAudioClock);
  };

  const start = async ({ columns: nextColumns, columnsPerSecond, loop }: StartOptions) => {
    if (!context) {
      context = new (audioContextClass()!)();
      buildChain(context);
    }

    const audio = context;

    stop();

    const run = stops;

    await audio.resume();

    if (run !== stops) {
      return;
    }

    columns = nextColumns;
    secondsPerColumn = 1 / columnsPerSecond;
    shouldLoop = loop;

    nextColumn = 0;
    startedAt = audio.currentTime + LEAD_IN_SECONDS;
    runSeconds = columns.length * secondsPerColumn;
    queue = [];

    bus = audio.createGain();
    bus.connect(master!);

    timer = setInterval(schedule, LOOKAHEAD_MS);
    schedule();
    frame = requestAnimationFrame(followAudioClock);
  };

  const destroy = () => {
    stop();
    context?.close();
    context = null;
    master = null;
    analyser = null;
  };

  // Byte levels (0-255), as GitLab's visualizer expects.
  const readSpectrum = () => {
    if (!analyser) {
      return new Uint8Array(128);
    }
    const data = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(data);
    return data;
  };

  return { start, stop, destroy, readSpectrum };
};
