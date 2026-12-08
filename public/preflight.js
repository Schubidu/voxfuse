import {loadMoonshineModule,ModelArch} from './runtime/index.js';
self.onmessage=async({data})=>{try {
  if(!['de','en'].includes(data.language))throw Error('Unsupported language');
  const runtime=await loadMoonshineModule();
  const manifest=JSON.parse(runtime.sttDependencies(data.language,String(ModelArch.TinyStreaming),false));
  const files=manifest.groups.flatMap(group=>group.files.map(file=>({...file,url:file.url??new URL(file.name,group.base_url.replace(/\/?$/,'/')).href})));
  if(!files.length || files.some(f=>!Number.isSafeInteger(f.size)||f.size<=0)) throw new Error('Modellgröße nicht vollständig bekannt. Download gesperrt.');
  self.postMessage({bytes:files.reduce((sum,f)=>sum+f.size,0)});
} catch(error){self.postMessage({error:String(error?.message??error)});}};
