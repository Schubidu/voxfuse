export function resultsBlob(results) {
  const json = JSON.stringify({schema: 3, results}, null, 2);
  return new Blob([new TextEncoder().encode(json)], {type: 'application/json;charset=utf-8'});
}
