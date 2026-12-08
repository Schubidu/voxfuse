// Explicit integration check for CI or a developer. Downloads both models.
import assert from 'node:assert/strict';
import {loadMoonshineModule} from '../dist/runtime/module.js';
import {ModelArch} from '../dist/runtime/enums.js';
import {Transcriber} from '../dist/runtime/transcriber.js';
import {modelBudget, modelFiles, readModelFile} from '../public/model.js';

const origin = 'https://voxfuse.schult.dev';
const module = await loadMoonshineModule();
for (const language of ['de', 'en']) {
  const {files, bytes} = modelFiles(JSON.parse(module.sttDependencies(language, String(ModelArch.TinyStreaming), false)));
  assert.ok(bytes <= modelBudget);
  const model = new Map();
  let payloadBytes = 0;
  let encodedBytes = 0;
  for (const {name, url, size} of files) {
    const response = await fetch(url, {headers: {origin}, redirect: 'error', signal: AbortSignal.timeout(60_000)});
    assert.ok(['*', origin].includes(response.headers.get('access-control-allow-origin')), 'CDN CORS: ' + url);
    const length = response.headers.get('content-length');
    encodedBytes = encodedBytes === null || length === null ? null : encodedBytes + Number(length);
    const data = await readModelFile(response, size);
    payloadBytes += data.byteLength;
    model.set(name, data);
  }
  for (const terms of language === 'de' ? ['', 'Pull Request,Review'] : ['']) {
    const transcriber = await Transcriber.load({module, files: model, modelArch: ModelArch.TinyStreaming,
      options: {keyterms: terms}});
    try {
      for (let run = 0; run < 2; run++) {
        const stream = transcriber.createStream();
        try {
          stream.start();
          stream.addAudio(new Float32Array(16_000), 16_000);
          stream.transcribe();
          stream.stop();
        } finally {
          stream.close();
        }
      }
    } finally {
      transcriber.close();
    }
  }
  console.log("::notice::" + JSON.stringify({language, payloadBytes, encodedBytes, nodeRssBytes: process.memoryUsage.rss()}));
  if (process.env.GITHUB_STEP_SUMMARY) {
    const {appendFile} = await import("node:fs/promises");
    await appendFile(process.env.GITHUB_STEP_SUMMARY, `- ${language.toUpperCase()} — ${payloadBytes} decoded model bytes, ${encodedBytes ?? "unknown"} encoded bytes from Content-Length.\n`);
  }
}
