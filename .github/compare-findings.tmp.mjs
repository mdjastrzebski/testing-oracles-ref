// compares findings.json of old and new, with the allowed differences normalised
import {readFileSync,readdirSync} from 'fs';
const [,,oldDir,newDir]=process.argv;let bad=0,n=0,f=0;
const roles={'navigation-bar':'header',securetextfield:'password-field','search-field':'text-field','text-view':'text-field',switch:'control',slider:'control',link:'control',radiobutton:'control',checkbox:'control',other:'group',window:'group',application:'group',toolbar:'group','scroll-area':'group'};
const norm=s=>s.replace(/at the text size (accessibility-medium|large|1.0)|(pt at) (large|1.0)\b|"(accessibility-medium|large|1.0|1.5)"/g,m=>m.replace('accessibility-medium','1.786').replace('large','1').replace('1.0','1').replace(/^"(.*)"$/,'$1')).replace(/\b(navigation-bar|securetextfield|search-field|text-view|switch|slider|link|radiobutton|checkbox|other|window|application|toolbar|scroll-area) (?=\\")/g,(_,k)=>roles[k]+' ');
const sort=v=>Array.isArray(v)?v.map(sort):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sort(v[k])])):v;const canon=t=>JSON.stringify(sort(JSON.parse(t)),null,1);
for(const r of readdirSync(newDir)){const a=canon(norm(readFileSync(`${oldDir}/${r}/findings.json`,'utf8'))),b=canon(readFileSync(`${newDir}/${r}/findings.json`,'utf8'));n++;f+=JSON.parse(b).findings.length;if(a!==b){bad++;if(bad<6){const A=a.split('\n'),B=b.split('\n');const i=A.findIndex((l,i)=>l!==B[i]);console.log(r,'line',i,'\n -',A.slice(i,i+3).join('|'),'\n +',B.slice(i,i+3).join('|'))}}}
console.log(`${n} runs, ${f} findings, ${bad} differ`);
// how many screens have a second window of the app, such as a dialog
for(const r of readdirSync(newDir)){let n=0,w=0,g=0;for(const f of readdirSync(`${oldDir}/${r}`).filter(f=>f.endsWith('.jsonl')))for(const l of readFileSync(`${oldDir}/${r}/${f}`,'utf8').trim().split('\n')){const s=JSON.parse(l);n++;if(!s.snapshot){g++;continue}if(s.snapshot.nodes.filter(x=>x.bundleId===s.snapshot.appBundleId&&x.parentIndex===undefined).length>1)w++}console.log(`${r}: ${n} captures, ${g} without a snapshot, ${w} with a second app window`)}
if(bad)process.exit(1);
