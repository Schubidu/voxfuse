import {playClip} from './measurement.js';

// One dedicated worker owns WASM, model and stream for the selected profile.
export function moonshine(callbacks) {
  const worker = new Worker(new URL('./inference.js', import.meta.url), {type: 'module'});
  const pending = new Map();
  const lifetime = new AbortController();
  let nextId = 0, closed = false, queued = 0;
  let context, media, source, capture, flush;

  function releaseAudio() {
    capture?.disconnect();
    capture?.port.close();
    source?.disconnect();
    media?.getTracks().forEach(track => track.stop());
    if (context && context.state !== 'closed') void context.close().catch(() => {});
    context = media = source = capture = undefined;
    flush?.();
    flush = undefined;
  }

  function close() {
    if (closed) return;
    closed = true;
    lifetime.abort();
    releaseAudio();
    worker.terminate();
    for (const {finish} of pending.values()) finish(new Error('Worker beendet.'));
  }

  function fail(error) {
    close();
    callbacks.error(error);
  }

  worker.onerror = event => fail(new Error(event.message || 'Inferenz-Worker fehlgeschlagen.'));
  worker.onmessageerror = () => fail(new Error('Ungültige Worker-Nachricht.'));
  worker.onmessage = ({data}) => {
    if (closed) return;
    if (data.type === 'ingested') {
      queued--;
    } else if (data.type === 'reply' || data.type === 'error') {
      const error = data.type === 'error' ? new Error(data.message) : null;
      const request = pending.get(data.id);
      if (request) request.finish(error, data.result);
      else if (error) fail(error);
    } else {
      callbacks[data.type](data);
    }
  };

  function request(type, payload = {}, timeout = 15_000) {
    if (closed) return Promise.reject(new Error('Worker beendet.'));
    return new Promise((resolve, reject) => {
      const id = ++nextId;
      const timer = setTimeout(() => {
        finish(new Error('Zeitlimit im Inferenz-Worker überschritten.'));
        close();
      }, timeout);
      function finish(error, result) {
        clearTimeout(timer);
        pending.delete(id);
        if (error) reject(error);
        else resolve(result);
      }
      pending.set(id, {finish});
      worker.postMessage({id, type, ...payload});
    });
  }

  function sendAudio(samples, sampleRate) {
    if (queued >= 60) throw Error('Inferenz kommt mit der Aufnahme nicht mit.');
    callbacks.audio(samples, sampleRate);
    queued++;
    worker.postMessage({type: 'audio', samples, sampleRate}, [samples.buffer]);
  }

  async function replay(clip) {
    await request('start');
    queued = 0;
    callbacks.captureReady();
    await playClip(clip, {
      now: () => performance.now(),
      async wait(ms, signal) {
        signal.throwIfAborted();
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            signal.removeEventListener('abort', abort);
            resolve();
          }, ms);
          function abort() {
            clearTimeout(timer);
            reject(signal.reason);
          }
          signal.addEventListener('abort', abort, {once: true});
        });
      },
      send: sendAudio,
      signal: lifetime.signal,
    });
    await request('stop');
  }

  async function start() {
    // Resume inside the click handler, before camera/mic permissions or worker RPCs.
    const audio = new AudioContext();
    context = audio;
    const resumed = audio.resume();
    resumed.catch(() => {});
    try {
      const input = await navigator.mediaDevices.getUserMedia({audio: {channelCount: 1}});
      if (closed) {
        input.getTracks().forEach(track => track.stop());
        throw Error('Aufnahme abgebrochen.');
      }
      media = input;
      for (const track of media.getAudioTracks()) {
        track.addEventListener('ended', () => fail(new Error('Mikrofonverbindung unterbrochen.')), {once: true});
      }
      await resumed;
      await audio.audioWorklet.addModule(new URL('./audio-worklet.js', import.meta.url));
      source = audio.createMediaStreamSource(media);
      capture = new AudioWorkletNode(audio, 'voxfuse-capture', {
        channelCount: 1, channelCountMode: 'explicit',
      });
      capture.onprocessorerror = () => fail(new Error('AudioWorklet fehlgeschlagen.'));
      capture.port.onmessage = ({data: samples}) => {
        if (!samples) return flush?.();
        try {
          sendAudio(samples, audio.sampleRate);
        } catch (error) {
          fail(error);
        }
      };
      callbacks.microphoneReady();
      await request('start');
      queued = 0;
      callbacks.captureReady();
      source.connect(capture).connect(audio.destination);
    } catch (error) {
      close();
      throw error;
    }
  }

  async function stop() {
    try {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('AudioWorklet antwortet nicht.')), 2000);
        flush = () => {
          clearTimeout(timer);
          resolve();
        };
        capture.port.postMessage('flush');
      });
      releaseAudio();
      await request('stop');
    } finally {
      releaseAudio();
    }
  }

  return {
    inspect: language => request('inspect', {language}, 60_000),
    load: terms => request('load', {terms}, 180_000),
    start, stop, replay, close,
  };
}
