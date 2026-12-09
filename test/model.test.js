import test from 'node:test';
import assert from 'node:assert/strict';
import {modelFiles, readModelFile} from '../public/model.js';

const file = {name: 'encoder.ort', size: 2,
  url: 'https://download.moonshine.ai/model/tiny-streaming-de/quantized_26_08_24/encoder.ort'};
const manifest = (...files) => ({groups: [{files}]});

test('rejects unknown sizes, duplicate files and unexpected download destinations', () => {
  const accepted = modelFiles(manifest(file));
  assert.equal(accepted.bytes, 2);
  assert.deepEqual(accepted.model, {id: 'tiny-streaming-de', version: 'quantized_26_08_24'});
  assert.throws(() => modelFiles(manifest({...file, size: 0})));
  assert.throws(() => modelFiles(manifest(file, file)));
  assert.throws(() => modelFiles(manifest({...file, url: 'https://example.com/encoder.ort'})));
});

test('reads exact sizes and rejects truncated and oversized files', async () => {
  assert.deepEqual(await readModelFile(new Response('ab'), 2), new Uint8Array([97, 98]));
  await assert.rejects(readModelFile(new Response('a'), 2), /unvollständig/);
  await assert.rejects(readModelFile(new Response('abc'), 2), /überschreitet/);
});

test('rejects a manifest assembled from different model releases', () => {
  assert.throws(() => modelFiles(manifest(file, {...file, name: 'adapter.ort',
    url: file.url.replace('26_08_24/encoder', '26_09_01/adapter')})), /Modellversion/);
});
