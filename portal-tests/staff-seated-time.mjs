import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const root=new URL('../',import.meta.url);
const source=await readFile(new URL('stafi/seated-time.js',root),'utf8');
const {durationLabel,seatedClock,updateSeatedTimes}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
for(const [n,expected] of [[0,'0'],[59,'59'],[60,'1 orë 0'],[143,'2 orë 23'],[1440,'24 orë 0']])assert.equal(durationLabel(n),expected);
for(const date of ['2026-12-14T20:15:00Z','2026-07-14T19:15:00Z'])assert.match(seatedClock(date),/21:15/);
assert.match(seatedClock('2026-12-14T23:00:00Z'),/00:00/);
// React can leave comments before text. Preserve text node identity across ticks.
const elapsed={nodeType:3,data:'143'},clock={nodeType:3,data:'9:15 m.d.'};
const document={querySelectorAll:q=>q==='.seated-elapsed'?[{childNodes:[{nodeType:8},elapsed,{nodeType:3,data:' min nga ulja'}]}]:[{childNodes:[{nodeType:8},clock],getAttribute:()=> '2026-12-14T20:15:00Z'}]};
updateSeatedTimes(document);assert.equal(elapsed.data,'2 orë 23');assert.match(clock.data,/21:15/);
updateSeatedTimes(document);assert.equal(elapsed.data,'2 orë 23');
elapsed.data='144';updateSeatedTimes(document);assert.equal(elapsed.data,'2 orë 24');
const handlers={},navigation=[],requests=[],deleted=[];let claimed=false;
const worker=await readFile(new URL('stafi/sw.js',root),'utf8');
vm.runInNewContext(worker,{URL,Promise,
 self:{location:{origin:'https://albpoker.club',pathname:'/stafi/sw.js'},addEventListener:(type,fn)=>{(handlers[type]||=[]).push(fn);}},
 caches:{keys:async()=>['apc-staff-public-v8-queue-push','apc-register-public-v8'],delete:async name=>{deleted.push(name);return true;}},
 clients:{claim:async()=>{claimed=true;},matchAll:async()=>[
  {url:'https://albpoker.club/stafi/index.html',navigate:url=>{navigation.push(url);return new Promise(()=>{});}},
  {url:'https://albpoker.club/stafi/index.html?app_version=seated24-v2',navigate:async()=>{throw Error('Must not loop');}},
  {url:'https://albpoker.club/regjister/',navigate:async()=>{throw Error('Must not reload players');}}
 ]},fetch:async(url,options)=>{requests.push({url:String(url),options});return {ok:true};}
});
let activated;handlers.activate[0]({waitUntil:p=>{activated=p;}});await activated;
assert.ok(claimed);assert.deepEqual(deleted,['apc-staff-public-v8-queue-push']);assert.equal(navigation.length,1);assert.match(navigation[0],/app_version=seated24-v2/);
let response;handlers.fetch[0]({request:{url:'https://albpoker.club/stafi/',method:'GET',mode:'navigate'},respondWith:p=>{response=p;}});await response;assert.equal(requests[0].options.cache,'no-store');
assert.equal(handlers.push.length,2);assert.equal(handlers.message.length,2);
console.log('PASS: staff elapsed time, 24h clock, React comments, minute ticks, one-time installed-page update and navigation cache bypass');
