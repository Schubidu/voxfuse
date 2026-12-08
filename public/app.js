import {cases, profiles, wer} from './benchmark.js';
import {moonshine} from './engine.js';
import {modelBudget} from './model.js';

const $ = id => document.getElementById(id);
const {check, load, record, copy, profile, scenario, save, reset, progress} =
  Object.fromEntries(['check', 'load', 'record', 'copy', 'profile', 'scenario', 'save', 'reset', 'progress']
    .map(id => [id, $(id)]));
const mb = bytes => (bytes / 1e6).toFixed(2) + ' MB';
const lines = new Map();
const results = [];
let engine, bytes, runtimeBytes, networkBytes, loadMs, run;
let phase = 'idle';

function state(message) {
  $('status').textContent = message;
}

function controls(next) {
  phase = next;
  const busy = ['checking', 'loading', 'starting', 'recording', 'stopping'].includes(phase);
  profile.disabled = scenario.disabled = busy;
  check.disabled = phase !== 'idle';
  load.disabled = phase !== 'checked';
  record.disabled = !['ready', 'recording'].includes(phase);
  record.textContent = phase === 'recording' ? 'Aufnahme stoppen' : 'Aufnahme starten';
  progress.hidden = phase !== 'loading';
  save.disabled = phase !== 'ready' || run?.durationMs == null || Boolean(run.saved);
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

function currentCase() {
  return cases.find(entry => entry.id === scenario.value);
}

scenario.onchange = () => {
  $('reference').textContent = currentCase().text;
  clearRun();
};
scenario.onchange();
profile.onchange = () => {
  fail('Profil gewählt. Runtime prüfen.');
  $('details').textContent = '';
};
controls('idle');

function firstText(text) {
  if (run?.firstMs === null && text.trim()) {
    run.firstMs = performance.now() - run.started;
    $('metrics').textContent = 'Erster Text nach ' + (run.firstMs / 1000).toFixed(2) + ' s ab Startanforderung';
  }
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
    current = engine = moonshine({
      progress: ({loaded, bytes: total}) => {
        progress.value = loaded / total;
        state(mb(loaded) + ' / ' + mb(total) + ' verarbeitet');
      },
      partial: ({line}) => {
        if (!run) return;
        firstText(line.text);
        $('partial').textContent = line.text;
      },
      final: ({line}) => {
        if (!run) return;
        firstText(line.text);
        lines.set(line.id, line.text);
        $('partial').textContent = '';
        render();
      },
      error: error => fail('Inferenzfehler: ' + error.message),
    });
    bytes = await current.inspect(profiles[profile.value].language);
    if (engine !== current) return;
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
      run.durationMs = performance.now() - run.captureStarted;
      state('Letzte Textzeile wird verarbeitet …');
      await current.stop();
      if (engine !== current) return;
      $('partial').textContent = '';
      state('Aufnahme beendet. Ergebnis kann übernommen werden.');
    } else {
      clearRun();
      run = {profile: profile.value, caseId: scenario.value, bytes, networkBytes, runtimeBytes, loadMs,
        firstMs: null, started: performance.now()};
      controls('starting');
      state('Mikrofon wird geöffnet …');
      await current.start();
      if (engine !== current) return;
      run.captureStarted = performance.now();
      state('Aufnahme läuft …');
      controls('recording');
      return;
    }
    controls('ready');
  } catch (error) {
    if (engine === current) fail('Audiofehler: ' + error.message);
  }
};

save.onclick = () => {
  const {started, captureStarted, saved, ...sample} = run;
  const test = currentCase();
  const text = $('final').textContent;
  const score = wer(test.text, text);
  results.push({...sample, text, reference: test.text, wer: score});
  run.saved = true;
  controls('ready');
  const row = $('results').insertRow();
  for (const value of [profiles[sample.profile].label, test.label, (score * 100).toFixed(0) + ' %',
    sample.firstMs == null ? '–' : (sample.firstMs / 1000).toFixed(2) + ' s', (sample.loadMs / 1000).toFixed(2) + ' s']) {
    row.insertCell().textContent = value;
  }
  $('export').disabled = reset.disabled = false;
};

$('export').onclick = () => {
  const blob = new Blob([JSON.stringify({schema: 2, method: 'manual live reading', results}, null, 2)],
    {type: 'application/json'});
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
window.addEventListener('pagehide', () => fail('Seite verlassen. Runtime erneut prüfen.'));
document.addEventListener('visibilitychange', () => {
  if (document.hidden && ['starting', 'recording', 'stopping'].includes(phase)) {
    fail('Aufnahme beim Verlassen des Vordergrunds abgebrochen.');
  }
});
