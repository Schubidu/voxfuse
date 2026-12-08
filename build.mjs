import {cp,mkdir,rm} from 'node:fs/promises';
await rm('dist',{recursive:true,force:true});
await mkdir('dist',{recursive:true});
await cp('public','dist',{recursive:true});
await cp('node_modules/@moonshine-ai/moonshine-wasm/dist','dist/runtime',{recursive:true});
