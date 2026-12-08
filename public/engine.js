// Adapter contract: load, start, stop, close; callbacks: progress, partial, final, error.
export async function moonshine(profile, callbacks){
  const {MicTranscriber,ModelArch,sttWorkerSupported}=await import('./runtime/index.js');
  if(!sttWorkerSupported())throw Error('Inferenz-Worker nicht verfügbar.');
  const mic=new MicTranscriber().language(profile.language).modelArch(ModelArch.TinyStreaming)
    .onProgress(callbacks.progress).onText(callbacks.partial).onLine(callbacks.final).onError(callbacks.error);
  return {async load(){await mic.load();if(profile.terms.length)mic.setKeyterms(profile.terms);},start:()=>mic.start(),stop:()=>mic.stop(),close:()=>mic.close()};
}
