export const cases = [
  {id:'de', label:'Deutsch', text:'Die Anwendung läuft vollständig lokal auf meinem Endgerät.'},
  {id:'en', label:'Englisch', text:'The application runs entirely offline on my device.'},
  {id:'mixed', label:'Gemischt', text:'Der Pull Request benötigt noch ein Review. Wir müssen den WebWorker refactoren.'},
  {id:'switch', label:'Sprachwechsel', text:"Das Deployment funktioniert. Let's merge the pull request."},
];
export const profiles = {
  de:{label:'Moonshine Tiny DE',language:'de',terms:[]},
  jargon:{label:'Moonshine Tiny DE + Fachwörter',language:'de',terms:['Pull Request','Review','WebWorker','TypeScript','Deployment','Cloudflare','merge']},
  en:{label:'Moonshine Tiny EN',language:'en',terms:[]},
};
export function words(s){return s.normalize('NFKC').toLowerCase().replace(/’/g,"'").match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu)??[];}
export function wer(reference, actual){const a=words(reference),b=words(actual);let row=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){const next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+Number(a[i-1]!==b[j-1]));row=next;}return a.length?row[b.length]/a.length:null;}
