import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
const root=new URL('../',import.meta.url),source=await readFile(new URL('stafi/player-selfies.js',root),'utf8');
const {findAvatarPlayer}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const p={id:'player-1',alias:'Lojtari',full_name:'Emër Mbiemër',verified:true};
function host(type,alias='Lojtari',name='Emër Mbiemër'){
 const text=type==='presence-name'?name:alias;
 return {parentElement:{classList:{contains:t=>t===type},childNodes:[{nodeType:1,textContent:'status'}, {nodeType:3,data:text}],closest:()=>({querySelector:selector=>selector==='.player-alias-cell'?{textContent:alias}:null})}};
}
for(const type of ['seated-player-alias','entry-name','presence-name'])assert.equal(findAvatarPlayer(host(type),[p]),p);
assert.equal(findAvatarPlayer(host('entry-name'),[{...p,verified:false}]),null);
assert.equal(findAvatarPlayer(host('entry-name'),[p,{...p,id:'other-player'}]),null);
assert.equal(findAvatarPlayer(host('presence-name','Lojtari','Wrong Name'),[p]),null);
assert.equal(findAvatarPlayer(host('entry-name','Unknown'),[p]),null);
assert.equal(findAvatarPlayer(host('legend'),[p]),null);
assert.equal(findAvatarPlayer({parentElement:null},[p]),null);
console.log('PASS: staff avatar mapping for tables, queue and player list; duplicate aliases and unverified players retain the indicator');
