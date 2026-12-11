import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listen } from '../controls.mjs';

/** Build a controllable audio input and detector clock for synthetic samples. */
function microphone(sampleRate) {
  let input;
  let now = 0;
  const analyser = {
    /** Satisfy the analyser connection interface without live audio. */
    connect() {},
    /** Fill the analyser buffer from the current synthetic signal. */
    getFloatTimeDomainData(samples) {
      const recentWindow = 2 ** Math.ceil(Math.log2(sampleRate * .064));
      for (let i = 0; i < samples.length; i++) {
        const relative = i - samples.length + recentWindow;
        samples[i] = input(relative / sampleRate, relative);
      }
    },
  };
  const read = listen({
    sampleRate,
    /** Return the analyser backed by synthetic samples. */
    createAnalyser: () => analyser,
    /** Provide the muted sink used to keep the analyser connected. */
    createGain: () => ({
      gain: { value: 1 },
      /** Accept the outgoing connection without opening audio output. */
      connect() {},
    }),
    /** Provide the stand-in source on the input side of the graph. */
    createMediaStreamSource: () => ({
      /** Accept the analyser connection without opening a media device. */
      connect() {},
    }),
  }, {});
  /** Poll once with the supplied signal, then advance the detector clock. */
  return (signal = () => 0, suppress = false) => {
    input = signal;
    const result = read(now, suppress);
    now += 20;
    return result;
  };
}

for (const rate of [44100, 48000]) {
  test(`a clap fires once after microphone calibration at ${rate} Hz`, () => {
    const read = microphone(rate);
    const clap = (_, index) => index > 3500 && index < 3510 ? .8 : 0;
    assert.equal(read().state, 'calibrating');
    for (let i = 0; i < 21; i++) read();
    const result = read(clap);
    assert.equal(result.state, 'ready');
    assert(result.level > 0);
    assert.equal(result.fireLaser, true);
    assert.equal(read(clap).fireLaser, false);
  });
}

test('a quiet tongue-click shape fires once when it is above the room level', () => {
  const read = microphone(48000);
  for (let i = 0; i < 22; i++) read();
  /** Generate a quiet alternating transient like a tongue click. */
  const click = (_, index) => index >= 3300 && index < 3312 ? (index % 2 ? .065 : -.065) : 0;
  assert.equal(read(click).fireLaser, true);
  assert.equal(read(click).fireLaser, false);
});

test('a short voiced burst and loud sustained singing do not fire Laser', () => {
  const read = microphone(48000);
  for (let i = 0; i < 22; i++) read();
  /** Generate sustained loud sound to distinguish it from a brief firing cue. */
  const shout = time => time > -.105 && time < -.005 ? .1 * Math.sin(time * 2 * Math.PI * 150) : 0;
  assert.equal(read(shout).fireLaser, false);
  for (let i = 0; i < 25; i++) {
    const result = read(time => .085 * Math.sin(time * 2 * Math.PI * 260));
    assert.equal(result.fireLaser, false);
  }
  assert.equal(read().fireLaser, false);
});

test('firing cues are ignored during the beam', () => {
  const read = microphone(48000);
  for (let i = 0; i < 22; i++) read();
  /** Generate an isolated peak during a suppressed interval. */
  const peak = (_, index) => index > 3500 && index < 3510 ? .8 : 0;
  assert.equal(read(peak, true).fireLaser, false);
  assert.equal(read().fireLaser, false);
});

test('audio history catches a click that ended between render frames', () => {
  const read = microphone(48000);
  for (let i = 0; i < 22; i++) read();
  /** Generate a transient at a fixed sample index for the calibration case. */
  const click = (_, index) => index >= -900 && index < -888 ? (index % 2 ? .08 : -.08) : 0;
  assert.equal(read(click).fireLaser, true);
  assert.equal(read(click).fireLaser, false);
});
