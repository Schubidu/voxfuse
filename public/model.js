export const modelBudget = 50_000_000;

export function modelFiles(manifest) {
  const files = manifest.groups.flatMap(group => group.files);
  const names = new Set(files.map(file => file.name));
  if (!files.length || names.size !== files.length || files.some(file =>
    !Number.isSafeInteger(file.size) || file.size <= 0 ||
    new URL(file.url).origin !== 'https://download.moonshine.ai' ||
    !/^\/model\/tiny-streaming-(de|en)\/quantized_\d{2}_\d{2}_\d{2}\/[\w.-]+$/.test(new URL(file.url).pathname)
  )) throw Error('Ungültiges Modellmanifest.');
  const directories = new Set(files.map(file => new URL('.', file.url).pathname));
  if (directories.size !== 1) throw Error('Uneinheitliche Modellversion.');
  const [, , id, version] = directories.values().next().value.split('/');
  return {files, bytes: files.reduce((total, file) => total + file.size, 0), model: {id, version}};
}

export async function readModelFile(response, size) {
  if (!response.ok || !response.body) throw Error('Modellabruf fehlgeschlagen (HTTP ' + response.status + ').');
  const bytes = new Uint8Array(size);
  const reader = response.body.getReader();
  let offset = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      if (offset + value.length > size) throw Error('Modelldatei überschreitet die freigegebene Größe.');
      bytes.set(value, offset);
      offset += value.length;
    }
  } finally {
    await reader.cancel();
  }
  if (offset !== size) throw Error('Modelldatei ist unvollständig.');
  return bytes;
}
