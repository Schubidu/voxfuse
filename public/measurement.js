const maxClipSeconds = 60;
const maxClipBytes = 24 * 1024 * 1024;
const onsetRms = 0.015;

export function createMeasurement(started) {
  let micReady, captureReady, speechOffset, previousActive, sampleRate, samples = 0;
  let firstPartial, firstFinal;
  const since = (time, origin) => time == null || origin == null ? null : time - origin;

  return {
    microphoneReady(at) { micReady = at; },
    captureReady(at) { captureReady = at; },
    audio(chunk, rate) {
      sampleRate = rate;
      if (speechOffset == null) {
        const offset = samples * 1000 / rate;
        const energy = chunk.reduce((sum, value) => sum + value * value, 0);
        if (energy >= onsetRms ** 2 * chunk.length) {
          if (previousActive != null) speechOffset = previousActive;
          previousActive = offset;
        } else {
          previousActive = undefined;
        }
      }
      samples += chunk.length;
    },
    text(kind, text, at) {
      if (!text.trim()) return;
      if (kind === 'partial') firstPartial ??= at;
      if (kind === 'final') firstFinal ??= at;
    },
    result() {
      const speechAt = speechOffset == null || captureReady == null ? null : captureReady + speechOffset;
      const sinceSpeech = time => time >= speechAt && speechAt != null ? time - speechAt : null;
      return {
        sampleRate: sampleRate ?? null,
        sampleCount: samples,
        durationMs: sampleRate ? samples * 1000 / sampleRate : 0,
        microphoneInitMs: since(micReady, started),
        captureReadyMs: since(captureReady, started),
        speechOnsetMs: since(speechAt, started),
        firstPartialMs: since(firstPartial, started),
        firstFinalMs: since(firstFinal, started),
        speechToPartialMs: sinceSpeech(firstPartial),
        speechToFinalMs: sinceSpeech(firstFinal),
      };
    },
  };
}

export function clipRecorder() {
  let chunks = [], sampleCount = 0, sampleRate, exceeded = false;
  return {
    add(chunk, rate) {
      if (exceeded) return;
      sampleRate = rate;
      sampleCount += chunk.length;
      exceeded = sampleCount / rate > maxClipSeconds || sampleCount * Float32Array.BYTES_PER_ELEMENT > maxClipBytes;
      if (exceeded) chunks = [];
      else chunks.push(chunk.slice());
    },
    finish(id) {
      return {exceeded, clip: !exceeded && sampleCount ? {id, sampleRate, sampleCount, chunks} : null};
    },
  };
}

export async function playClip(clip, {now, wait, send, signal}) {
  const started = now();
  let samples = 0;
  for (const chunk of clip.chunks) {
    samples += chunk.length;
    await wait(Math.max(0, started + samples * 1000 / clip.sampleRate - now()), signal);
    signal.throwIfAborted();
    send(chunk.slice(), clip.sampleRate);
  }
}
