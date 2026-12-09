import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {cp, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {withoutDynamicExecution} from './scripts/wasm-glue.mjs';

const engineVersion = '0.1.6';
const asset = `https://github.com/moonshine-ai/moonshine/releases/download/v${engineVersion}/moonshine-voice-wasm.tar.gz`;
const sha256 = '47a8b94f0b10f9b0687491d86e4606a3cd2b332e566766774f8eb0f984d0ed42';
const temp = await mkdtemp(join(tmpdir(), 'voxfuse-'));
try {
  const archive = join(temp, 'sdk.tgz');
  execFileSync('curl', ['-fsSL', '--retry', '2', '--max-time', '120', '-o', archive, asset], {stdio: 'inherit'});
  const hash = createHash('sha256').update(await readFile(archive)).digest('hex');
  if (hash !== sha256) throw Error('Moonshine release archive checksum mismatch');
  execFileSync('tar', ['--warning=no-unknown-keyword', '-xf', archive, '-C', temp, 'dist']);
  await rm('dist', {recursive: true, force: true});
  await cp('public', 'dist', {recursive: true});
  const runtime = 'dist/runtime';
  await mkdir(runtime);
  for (const name of await readdir(join(temp, 'dist'))) {
    if (/^[\w-]+\.(?:m?js|wasm)$/.test(name)) await cp(join(temp, 'dist', name), join(runtime, name));
  }
  const glue = join(runtime, 'moonshine.mjs');
  await writeFile(glue, withoutDynamicExecution(await readFile(glue, 'utf8')));
  const revision = execFileSync('git', ['rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
  const runtimeBytes = (await stat(join(runtime, 'moonshine.mjs'))).size + (await stat(join(runtime, 'moonshine.wasm'))).size;
  const engine = {name: 'Moonshine WASM', version: engineVersion, archiveSha256: sha256};
  const metadata = JSON.stringify({revision, runtimeBytes, engine});
  await writeFile('dist/build.json', metadata);
  const app = await readFile('dist/app.js', 'utf8');
  const marker = '/* build metadata */ null';
  if (!app.includes(marker)) throw Error('App build metadata marker missing');
  await writeFile('dist/app.js', app.replace(marker, metadata));
} finally {
  await rm(temp, {recursive: true, force: true});
}
