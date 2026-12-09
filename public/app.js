import {cases, profiles, wer} from './benchmark.js';
import {moonshine} from './engine.js';
import {clipRecorder, createMeasurement} from './measurement.js';
import {resultsBlob} from './export.js';
import {modelBudget} from './model.js';

const $ = id => document.getElementById(id);
const {check, load, record, copy, profile, scenario, save, reset, progress} =
  Object.fromEntries(['check', 'load', 'record', 'copy', 'profile', 'scenario', 'save', 'reset', 'progress']
    .map(id => [id, $(id)]));
const mb = bytes => (bytes / 1e6).toFixed(2) + ' MB';
const lines = new Map();
const results = [];
let engine, bytes, runtimeBytes, networkBytes, loadMs, run, clip;
let engineIdentity, modelIdentity, buildRevision;
let phase = 'idle';

function state(message) {
  $('status').textContent = message;
}

function controls(next) {
  phase = next;
  const busy = ['checking', 'loading', 'starting', 'recording', 'stopping', 'replaying'].includes(phase);
  profile.disabled = scenario.disabled = busy;
  check.disabled = phase !== 'idle';
  load.disabled = phase !== 'checked';
  record.disabled = !['ready', 'recording'].includes(phase);
  record.textContent = phase === 'recording' ? 'Aufnahme stoppen' : 'Aufnahme starten';
  progress.hidden = phase !== 'loading';
  save.disabled = phase !== 'ready' || !run?.completed || Boolean(run.saved);
  $('replay').disabled = phase !== 'ready' || !clip;
  $('keepAudio').disabled = busy;
  $('dropAudio').disabled = busy || !clip;
}

function render() {
  const text = [...lines.values()].join('\n');
  $('final').textContent = text;
  copy.disabled = !text;
}

function clearRun() {
  run = undefined;
  lines.clear();
  render();
  $('partial').textContent = $('metrics').textContent = '';
  save.disabled = true;
}

function discardEngine() {
  engine?.close();
  engine = undefined;
}

function fail(message) {
  discardEngine();
  clearRun();
  controls('idle');
  state(message);
}

for (const [id, entry] of Object.entries(profiles)) profile.add(new Option(entry.label, id));
for (const entry of cases) scenario.add(new Option(entry.label, entry.id));
scenario.add(new Option('Freies Diktat', 'free'));

function currentCase() {
  return cases.find(entry => entry.id === scenario.value);
}

scenario.onchange = () => {
  const test = currentCase();
  $('reference').hidden = !test;
  $('reference').textContent = test?.text ?? '';
  clearRun();
};
scenario.onchange();
profile.onchange = () => {
  fail('Profil gewählt. Runtime prüfen.');
  $('details').textContent = '';
};
controls('idle');

const seconds = ms => ms == null ? '–' : (ms / 1000).toFixed(2) + ' s';

function renderMetrics() {
  const {microphoneInitMs, speechOnsetMs, firstPartialMs, firstFinalMs} = run.measurement.result();
  $('metrics').textContent = [
    'Mikrofon bereit ' + seconds(microphoneInitMs),
    'Sprechbeginn (geschätzt) ' + seconds(speechOnsetMs),
    'Erste Teilausgabe ' + seconds(firstPartialMs),
    'Erste finale Ausgabe ' + seconds(firstFinalMs),
  ].join(' · ');
}

function updateClip() {
  $('audioStatus').textContent = clip
    ? 'Lokale Aufnahme verfügbar · ' + seconds(clip.sampleCount * 1000 / clip.sampleRate)
    : 'Keine lokale Aufnahme vorhanden.';
}

$('dropAudio').onclick = () => {
  clip = undefined;
  updateClip();
  controls(phase);
};

function beginRun(source, audioId = null, recorder = null) {
  clearRun();
  run = {profile: profile.value, caseId: scenario.value, source, audioId, recorder,
    bytes, networkBytes, runtimeBytes, loadMs, engine: engineIdentity, model: modelIdentity,
    buildRevision, measurement: createMeasurement(performance.now())};
}

function completeRun() {
  let message = 'Ergebnis kann übernommen werden.';
  if (run.recorder) {
    const recorded = run.recorder.finish(crypto.randomUUID());
    if (recorded.clip) {
      clip = recorded.clip;
      run.audioId = clip.id;
      updateClip();
    }
    if (recorded.exceeded) message += ' PCM überschreitet das Limit für die lokale Wiederverwendung.';
    run.recorder = null;
  }
  run.completed = true;
  $('partial').textContent = '';
  renderMetrics();
  state(message);
  controls('ready');
}

check.onclick = async () => {
  controls('checking');
  state('Prüfe Browser und WASM-Runtime …');
  $('details').textContent = '';
  let current;
  try {
    if (!isSecureContext || !navigator.mediaDevices?.getUserMedia || !globalThis.Worker ||
        !globalThis.WebAssembly || !globalThis.AudioWorkletNode || !crossOriginIsolated) {
      throw Error('HTTPS/localhost, Mikrofon, AudioWorklet und isoliertes WASM sind erforderlich.');
    }
    const build = await fetch('./build.json').then(response => response.json());
    if (phase !== 'checking') return;
    runtimeBytes = build.runtimeBytes;
    engineIdentity = build.engine;
    buildRevision = build.revision;
    current = engine = moonshine({
      progress: ({loaded, bytes: total}) => {
        progress.value = loaded / total;
        state(mb(loaded) + ' / ' + mb(total) + ' verarbeitet');
      },
      microphoneReady: () => run?.measurement.microphoneReady(performance.now()),
      captureReady: () => run?.measurement.captureReady(performance.now()),
      audio: (samples, rate) => {
        run?.measurement.audio(samples, rate);
        run?.recorder?.add(samples, rate);
      },
      partial: ({line}) => {
        if (!run) return;
        run.measurement.text('partial', line.text, performance.now());
        renderMetrics();
        $('partial').textContent = line.text;
      },
      final: ({line}) => {
        if (!run) return;
        run.measurement.text('final', line.text, performance.now());
        renderMetrics();
        lines.set(line.id, line.text);
        $('partial').textContent = '';
        render();
      },
      error: error => fail('Inferenzfehler: ' + error.message),
    });
    const inspected = await current.inspect(profiles[profile.value].language);
    if (engine !== current) return;
    bytes = inspected.bytes;
    modelIdentity = inspected.model;
    $('details').textContent = 'WASM-Runtime ' + mb(runtimeBytes) + ' · Modell ' + mb(bytes) + ' (Budget 50 MB).';
    if (bytes > modelBudget) throw Error('Modell überschreitet das 50-MB-Budget.');
    state('Runtime bereit. Modell laden erlaubt den Download vom Moonshine-CDN.');
    controls('checked');
  } catch (error) {
    if (phase === 'checking' && engine === current) fail('Prüfung fehlgeschlagen: ' + error.message);
  }
};

load.onclick = async () => {
  const current = engine;
  controls('loading');
  progress.value = 0;
  state('Modell wird vorbereitet …');
  const started = performance.now();
  try {
    networkBytes = await current.load(profiles[profile.value].terms);
    if (engine !== current) return;
    loadMs = performance.now() - started;
    state('Bereit. Modell per Netzwerk: ' + mb(networkBytes) + ' · Cache: ' + mb(bytes - networkBytes) + '.');
    controls('ready');
  } catch (error) {
    if (engine === current) fail('Modellinitialisierung fehlgeschlagen: ' + error.message);
  }
};

record.onclick = async () => {
  const current = engine;
  try {
    if (phase === 'recording') {
      controls('stopping');
      state('Letzte Textzeile wird verarbeitet …');
      await current.stop();
      if (engine === current) completeRun();
    } else {
      beginRun('microphone', null, $('keepAudio').checked ? clipRecorder() : null);
      controls('starting');
      state('Mikrofon wird geöffnet …');
      await current.start();
      if (engine !== current) return;
      state('Aufnahme läuft …');
      controls('recording');
    }
  } catch (error) {
    if (engine === current) fail('Audiofehler: ' + error.message);
  }
};

$('replay').onclick = async () => {
  const current = engine;
  beginRun('replay', clip.id);
  controls('replaying');
  state('Lokale Aufnahme wird in Echtzeit verarbeitet …');
  try {
    await current.replay(clip);
    if (engine === current) completeRun();
  } catch (error) {
    if (engine === current) fail('Wiedergabefehler: ' + error.message);
  }
};

save.onclick = () => {
  const {measurement, recorder, completed, saved, ...sample} = run;
  const test = currentCase();
  const text = $('final').textContent;
  const score = test ? wer(test.text, text) : null;
  const timings = measurement.result();
  results.push({...sample, timings, text, ...(test ? {reference: test.text, wer: score} : {})});
  run.saved = true;
  controls('ready');
  const row = $('results').insertRow();
  for (const value of [profiles[sample.profile].label, test?.label ?? 'Freies Diktat',
    sample.source === 'replay' ? 'PCM' : 'Mikrofon', score == null ? '–' : (score * 100).toFixed(0) + ' %',
    seconds(timings.microphoneInitMs), seconds(timings.speechOnsetMs), seconds(timings.firstPartialMs),
    seconds(timings.firstFinalMs), seconds(sample.loadMs)]) {
    row.insertCell().textContent = value;
  }
  $('export').disabled = reset.disabled = false;
};

$('export').onclick = () => {
  const blob = resultsBlob(results);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'speech-benchmark.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
reset.onclick = () => {
  results.length = 0;
  $('results').replaceChildren();
  $('export').disabled = reset.disabled = true;
};
copy.onclick = async () => {
  try {
    await navigator.clipboard.writeText($('final').textContent);
    state('Text kopiert.');
  } catch (error) {
    state('Kopieren fehlgeschlagen: ' + error.message);
  }
};
window.addEventListener('pagehide', () => {
  clip = undefined;
  updateClip();
  fail('Seite verlassen. Runtime erneut prüfen.');
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && ['starting', 'recording', 'stopping', 'replaying'].includes(phase)) {
    fail('Aufnahme beim Verlassen des Vordergrunds abgebrochen.');
  }
});
