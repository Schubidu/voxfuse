import {loadMoonshineModule} from './runtime/module.js';
import {ModelArch} from './runtime/enums.js';
import {Transcriber} from './runtime/transcriber.js';
import {modelBudget, modelFiles, readModelFile} from './model.js';

let module, manifest, transcriber, stream;

async function download() {
  const {files, bytes} = manifest;
  if (bytes > modelBudget) throw Error('Modell überschreitet das 50-MB-Budget.');
  const cache = await globalThis.caches?.open('voxfuse-moonshine-v1').catch(() => undefined);
  const model = new Map();
  let loaded = 0, networkBytes = 0;
  for (const {name, url, size} of files) {
    const cached = await cache?.match(url).catch(() => undefined);
    let data;
    if (cached) {
      try {
        data = await readModelFile(cached, size);
      } catch {
        await cache.delete(url).catch(() => {});
      }
    }
    if (!data) {
      const response = await fetch(url, {credentials: 'omit', redirect: 'error', cache: 'no-store'});
      data = await readModelFile(response, size);
      networkBytes += data.byteLength;
      await cache?.put(url, new Response(data)).catch(() => {});
    }
    model.set(name, data);
    loaded += size;
    postMessage({type: 'progress', loaded, bytes});
  }
  return {model, networkBytes};
}

async function command(type, data) {
  switch (type) {
    case 'inspect':
      if (!['de', 'en'].includes(data.language)) throw Error('Unbekannte Modellsprache.');
      module = await loadMoonshineModule();
      manifest = modelFiles(JSON.parse(module.sttDependencies(data.language, String(ModelArch.TinyStreaming), false)));
      return {bytes: manifest.bytes, model: manifest.model};
    case 'load': {
      const {model, networkBytes} = await download();
      transcriber = await Transcriber.load({module, files: model, modelArch: ModelArch.TinyStreaming,
        options: {keyterms: data.terms.join(',')}});
      return networkBytes;
    }
    case 'start':
      stream = transcriber.createStream();
      stream.addListener({
        onLineTextChanged: ({line}) => postMessage({type: 'partial', line}),
        onLineCompleted: ({line}) => postMessage({type: 'final', line}),
      });
      stream.start();
      break;
    case 'audio':
      stream.addAudio(data.samples, data.sampleRate);
      stream.transcribe();
      postMessage({type: 'ingested'});
      break;
    case 'stop':
      try {
        stream.stop();
      } finally {
        stream.close();
        stream = undefined;
      }
      break;
  }
}

self.onmessage = async ({data}) => {
  try {
    const result = await command(data.type, data);
    if (data.id) postMessage({type: 'reply', id: data.id, result});
  } catch (error) {
    postMessage({type: 'error', id: data.id, message: error?.message ?? String(error)});
  }
};
