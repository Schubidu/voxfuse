import test from 'node:test';import assert from 'node:assert/strict';import {wer,cases,profiles} from '../public/benchmark.js';
test('WER ignores case and punctuation',()=>assert.equal(wer('Der Pull Request.','der pull request'),0));
test('WER handles substitution, insertion and deletion',()=>{assert.equal(wer('a b c','a x c'),1/3);assert.equal(wer('a b','a b c'),.5);assert.equal(wer('a b',''),1);assert.equal(wer('a','a b c'),2);});
test('apostrophes and German diacritics',()=>{assert.equal(wer("Let's prüfen.", 'Let’s prüfen'),0);assert.equal(wer('prüfen','prufen'),1);});
test('fixtures and profiles',()=>{assert.equal(cases.length,4);assert.equal(profiles.jargon.language,'de');assert.ok(profiles.jargon.terms.length);});
