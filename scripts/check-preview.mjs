import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {get} from 'node:https';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

process.on('uncaughtExceptionMonitor', error => console.error('::error::' + error.message));
const [url, revision, customUrl] = process.argv.slice(2);
const origin = new URL(url).origin;
async function until(check, timeout, message) {
  const end = Date.now() + timeout;
  do {
    const value = await check();
    if (value) return value;
    await delay(250);
  } while (Date.now() < end);
  throw Error(message);
}

await until(async () => {
  try {
    const response = await fetch(origin + '/build.json', {signal: AbortSignal.timeout(5000)});
    return response.ok && (await response.json()).revision === revision;
  } catch {
    return false;
  }
}, 240_000, 'Native preview did not publish the tested revision');

if (customUrl) {
  try {
    const response = await fetch(new URL('/build.json', customUrl), {signal: AbortSignal.timeout(10_000)});
    assert.equal(response.status, 200);
    assert.equal((await response.json()).revision, revision);
    console.log('::notice::Custom-domain preview responded with the exact revision.');
  } catch (error) {
    console.log('::warning::Custom-domain preview: ' + error.message);
  }
}

for (const file of ['moonshine.mjs', 'moonshine.wasm']) {
  await new Promise((resolve, reject) => {
    get(origin + '/runtime/' + file, {headers: {'Accept-Encoding': 'br, gzip'}}, response => {
      if (response.statusCode !== 200) {
        response.resume();
        return reject(Error(file + ' returned HTTP ' + response.statusCode));
      }
      let bytes = 0;
      response.on('data', chunk => bytes += chunk.length);
      response.on('error', reject);
      response.on('end', () => {
        console.log(`::notice::${file} ${bytes} encoded body bytes (${response.headers['content-encoding'] ?? 'identity'})`);
        resolve();
      });
    }).on('error', reject);
  });
}

const directory = await mkdtemp(join(tmpdir(), 'voxfuse-chrome-'));
const chrome = spawn(process.env.CHROME_BIN || 'google-chrome', [
  '--headless', '--disable-dev-shm-usage', '--no-sandbox', '--remote-debugging-port=9382',
  '--user-data-dir=' + directory, '--use-fake-device-for-media-stream',
  '--use-fake-ui-for-media-stream', 'about:blank',
], {stdio: 'ignore'});
const exited = new Promise(resolve => {
  chrome.once('exit', resolve);
  chrome.once('error', resolve);
});
let socket;

try {
  const tab = await until(async () => {
    try {
      return (await (await fetch('http://127.0.0.1:9382/json')).json())[0];
    } catch { return false; }
  }, 15_000, 'Chrome debugging unavailable');

  socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, {once: true});
    socket.addEventListener('error', reject, {once: true});
  });
  let id = 0;
  function call(method, params = {}) {
    return new Promise((resolve, reject) => {
      const current = ++id;
      function receive({data}) {
        const response = JSON.parse(data);
        if (response.id !== current) return;
        socket.removeEventListener('message', receive);
        if (response.error) reject(Error(response.error.message));
        else resolve(response.result);
      }
      socket.addEventListener('message', receive);
      socket.send(JSON.stringify({id: current, method, params}));
    });
  }
  async function js(expression) {
    const evaluation = await call('Runtime.evaluate', {expression, returnByValue: true, awaitPromise: true, userGesture: true});
    if (evaluation.exceptionDetails) throw Error(evaluation.exceptionDetails.text);
    return evaluation.result.value;
  }
  const click = id => js(`document.getElementById('${id}').click()`);
  const status = () => js('document.getElementById("status").textContent');
  async function enabled(id, timeout) {
    await until(async () => {
      if (/fehlgeschlagen|fehler:|abgebrochen/i.test(await status())) throw Error(await status());
      return js(`!document.getElementById('${id}').disabled`);
    }, timeout, id + ' is disabled');
  }

  await call('Emulation.setDeviceMetricsOverride', {width: 390, height: 844, deviceScaleFactor: 2, mobile: true});
  await call('Page.navigate', {url});
  await until(() => js('Boolean(document.querySelector("#profile option"))'), 20_000, 'UI unavailable');
  assert.equal(await js('crossOriginIsolated'), true);
  assert.equal(await js('document.documentElement.scrollWidth'), 390);
  assert.equal(await js('document.getElementById("load").disabled'), true);

  for (const [profile, test] of [['de', 'de'], ['jargon', 'de'], ['en', 'free']]) {
    await js(`document.getElementById("profile").value='${profile}'; document.getElementById("profile").onchange(); document.getElementById("scenario").value='${test}'; document.getElementById("scenario").onchange();`);
    await click('check');
    await enabled('load', 50_000);
    await click('load');
    await enabled('record', 150_000);
    const loaded = await status();
    if (profile === 'jargon') assert.match(loaded, /Netzwerk: 0\.00 MB/);
    if (profile === 'de') {
      await click('keepAudio');
      await click('record');
      await enabled('record', 20_000);
      assert.match(await status(), /Aufnahme läuft/);
      await delay(1200);
      await click('record');
    } else {
      await enabled('replay', 10_000);
      await click('replay');
    }
    await enabled('save', 20_000);
    await click('save');
    console.log(profile, loaded, await status());
  }
  assert.equal(await js('document.querySelectorAll("#results tr").length'), 3);
  const exported = await js(`(async () => {
    const makeUrl = URL.createObjectURL;
    const anchorClick = HTMLAnchorElement.prototype.click;
    let blob;
    try {
      URL.createObjectURL = value => { blob = value; return makeUrl.call(URL, value); };
      HTMLAnchorElement.prototype.click = () => {};
      document.getElementById('export').click();
    } finally {
      URL.createObjectURL = makeUrl;
      HTMLAnchorElement.prototype.click = anchorClick;
    }
    const json = new TextDecoder('utf-8', {fatal: true}).decode(await blob.arrayBuffer());
    return {type: blob.type, ...JSON.parse(json)};
  })()`);
  assert.equal(exported.type, 'application/json;charset=utf-8');
  assert.equal(exported.schema, 3);
  const [live, replay, free] = exported.results;
  assert.equal(live.reference, 'Die Anwendung läuft vollständig lokal auf meinem Endgerät.');
  assert.equal(live.source, 'microphone');
  assert.ok(live.timings.microphoneInitMs >= 0);
  assert.ok(live.audioId);
  for (const result of [replay, free]) {
    assert.equal(result.source, 'replay');
    assert.equal(result.audioId, live.audioId);
    assert.equal(result.timings.sampleCount, live.timings.sampleCount);
    assert.equal(result.timings.sampleRate, live.timings.sampleRate);
    assert.equal(result.timings.microphoneInitMs, null);
    assert.equal(result.engine.version, '0.1.6');
    assert.equal(result.buildRevision, revision);
    assert.equal('chunks' in result, false);
  }
  assert.deepEqual(replay.model, live.model);
  assert.equal(free.model.id, 'tiny-streaming-en');
  assert.ok(free.model.version);
  assert.equal('reference' in free, false);
  assert.equal('wer' in free, false);
  await click('dropAudio');
  assert.equal(await js('document.getElementById("replay").disabled'), true);
} finally {
  socket?.close();
  chrome.kill();
  await exited;
  await rm(directory, {force: true, recursive: true, maxRetries: 8, retryDelay: 200});
}
