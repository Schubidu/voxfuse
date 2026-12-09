import test from 'node:test';
import assert from 'node:assert/strict';
import {clipRecorder, createMeasurement, playClip} from '../public/measurement.js';

const silence = new Float32Array(50);
const active = new Float32Array(50).fill(0.1);

test('timings distinguish mic ready, estimated onset, first partial and first final', () => {
  const measurement = createMeasurement(100);
  measurement.microphoneReady(130);
  measurement.captureReady(140);
  measurement.audio(active, 1000); // isolated noise
  measurement.audio(silence, 1000);
  measurement.audio(active, 1000);
  measurement.audio(active, 1000);
  measurement.text('partial', ' ', 300);
  measurement.text('partial', 'Hallo', 370);
  measurement.text('final', 'Hallo.', 420);
  measurement.text('final', 'Weiter.', 490);
  assert.deepEqual(measurement.result(), {
    sampleRate: 1000, sampleCount: 200, durationMs: 200,
    microphoneInitMs: 30, captureReadyMs: 40, speechOnsetMs: 140,
    firstPartialMs: 270, firstFinalMs: 320, speechToPartialMs: 130, speechToFinalMs: 180,
  });
});

test('replay has no microphone timing and final-only output does not become partial', () => {
  const measurement = createMeasurement(100);
  measurement.captureReady(120);
  measurement.audio(silence, 1000);
  measurement.text('final', 'Hallo.', 300);
  const timings = measurement.result();
  assert.equal(timings.microphoneInitMs, null);
  assert.equal(timings.speechOnsetMs, null);
  assert.equal(timings.firstPartialMs, null);
  assert.equal(timings.firstFinalMs, 200);
  assert.equal(timings.speechToFinalMs, null);
});

test('recorder copies PCM and discards an overflow instead of presenting a truncated clip', () => {
  const recorder = clipRecorder();
  const chunk = active.slice();
  recorder.add(chunk, 1000);
  chunk.fill(0);
  assert.deepEqual(recorder.finish('clip').clip.chunks, [active]);
  recorder.add(new Float32Array(60_000), 1000);
  assert.deepEqual(recorder.finish('clip'), {exceeded: true, clip: null});

  const highRate = clipRecorder();
  const highRateChunk = new Float32Array(1024 * 1024);
  for (let i = 0; i < 7; i++) highRate.add(highRateChunk, 192_000);
  assert.deepEqual(highRate.finish('clip'), {exceeded: true, clip: null});
});

test('replay preserves mono PCM bytes, chunk order, sample rate and absolute deadlines', async () => {
  const recorder = clipRecorder();
  recorder.add(active, 1000);
  recorder.add(silence, 1000);
  const {clip} = recorder.finish('id');
  const signal = new AbortController().signal;
  for (let replay = 0; replay < 2; replay++) {
    let time = 200;
    const waits = [];
    const received = [];
    await playClip(clip, {
      now: () => time,
      async wait(ms) { waits.push(ms); time += ms + 5; },
      send(chunk, rate) {
        received.push([chunk.slice(), rate]);
        structuredClone(chunk, {transfer: [chunk.buffer]});
      },
      signal,
    });
    assert.deepEqual(waits, [50, 45]);
    assert.deepEqual(received, [[active, 1000], [silence, 1000]]);
  }
});

test('aborted replay sends no further PCM', async () => {
  const abort = new AbortController();
  await assert.rejects(playClip({chunks: [active], sampleRate: 1000}, {
    now: () => 0,
    async wait() { abort.abort(); },
    send() { assert.fail('sent PCM after abort'); },
    signal: abort.signal,
  }), {name: 'AbortError'});
});
