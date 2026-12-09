// Explicit integration check for CI or a developer. Downloads both models.
import assert from 'node:assert/strict';
import {get} from 'node:https';
import {Readable, Transform, compose} from 'node:stream';
import {createBrotliDecompress, createGunzip} from 'node:zlib';
import {appendFile} from 'node:fs/promises';
import {loadMoonshineModule} from '../dist/runtime/module.js';
import {ModelArch} from '../dist/runtime/enums.js';
import {Transcriber} from '../dist/runtime/transcriber.js';
import {modelBudget, modelFiles, readModelFile} from '../public/model.js';

const origin = 'https://voxfuse.schult.dev';
const module = await loadMoonshineModule();

async function measureFile(url, size) {
  const response = await new Promise((resolve, reject) => {
    get(url, {headers: {origin, 'Accept-Encoding': 'br, gzip'}, signal: AbortSignal.timeout(60_000)}, resolve)
      .on('error', reject);
  });
  assert.equal(response.statusCode, 200, url);
  assert.ok(['*', origin].includes(response.headers['access-control-allow-origin']), 'CDN CORS: ' + url);

  let encodedBytes = 0;
  const count = new Transform({
    transform(chunk, encoding, callback) {
      encodedBytes += chunk.length;
      callback(null, chunk);
    },
  });
  const encoding = response.headers['content-encoding'] ?? 'identity';
  const pipeline = [response, count];
  if (encoding === 'br') pipeline.push(createBrotliDecompress());
  else if (encoding === 'gzip') pipeline.push(createGunzip());
  else assert.equal(encoding, 'identity', url);
  const bytes = await readModelFile(new Response(Readable.toWeb(compose(...pipeline))), size);
  return {bytes, encodedBytes, encoding};
}

for (const language of ['de', 'en']) {
  const {files, bytes} = modelFiles(JSON.parse(module.sttDependencies(language, String(ModelArch.TinyStreaming), false)));
  assert.ok(bytes <= modelBudget);
  const model = new Map();
  let payloadBytes = 0;
  let encodedBytes = 0;
  const encodings = new Set();
  for (const {name, url, size} of files) {
    const measured = await measureFile(url, size);
    payloadBytes += measured.bytes.byteLength;
    encodedBytes += measured.encodedBytes;
    encodings.add(measured.encoding);
    model.set(name, measured.bytes);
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
  console.log("::notice::" + JSON.stringify({language, payloadBytes, encodedBytes, encodings: [...encodings], nodeRssBytes: process.memoryUsage.rss()}));
  if (process.env.GITHUB_STEP_SUMMARY) {
    await appendFile(process.env.GITHUB_STEP_SUMMARY, `- ${language.toUpperCase()} — ${payloadBytes} decoded model bytes, ${encodedBytes} encoded response-body bytes.\n`);
  }
}
