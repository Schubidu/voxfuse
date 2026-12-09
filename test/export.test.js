import test from 'node:test';
import assert from 'node:assert/strict';
import {resultsBlob} from '../public/export.js';

const results = [{text: 'Grüße, ÖPNV, Straße – let’s deploy 👋.', reference: 'Cafe\u0301, zwölf'}];

test('the legacy Blob string already round-trips as UTF-8', async () => {
  const blob = new Blob([JSON.stringify({results})], {type: 'application/json'});
  assert.deepEqual(JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(await blob.arrayBuffer())), {results});
});

test('export emits explicit BOM-free UTF-8 without changing characters or normalization', async () => {
  const blob = resultsBlob(results);
  assert.equal(blob.type, 'application/json;charset=utf-8');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  assert.equal(bytes[0], '{'.charCodeAt(0));
  const decoded = new TextDecoder('utf-8', {fatal: true}).decode(bytes);
  assert.deepEqual(JSON.parse(decoded), {schema: 3, results});
  assert.deepEqual(bytes, new TextEncoder().encode(decoded));
});
