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

// Runtime harness: synthetic players, fake network and no real photos or sessions.
const {parseHTML}=await import('linkedom');
const {window:mockWindow,document:mockDoc}=parseHTML('<html><body>'+
 '<div class="entry-name"><span id="a" class="app-presence"></span>Lojtari</div>'+
 '<div class="entry-name"><span id="a2" class="app-presence"></span>Lojtari</div>'+
 '<div class="entry-name"><span id="b" class="app-presence"></span>Dyti</div>'+
 '<div class="player-action-drawer" id="player-actions-player-1"><div class="row-actions"></div></div>'+
 '</body></html>');
const other={...p,id:'player-2',alias:'Dyti'};
const sessionData={user:{id:'synthetic-staff'},access_token:'fake',expires_at:Date.now()/1000+10000};
let identity=sessionData,scopePlayers=[p,other],staffRole='floor';
const originalFetch=globalThis.fetch,originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL,originalInterval=globalThis.setInterval;
const calls=[],revoked=[];
const makeRect=y=>({top:y,bottom:y+32,left:10,right:42,width:32,height:32});
mockWindow.innerHeight=800;mockWindow.innerWidth=1000;mockWindow.APC_CONFIG={supabaseUrl:'https://example.invalid',supabasePublicKey:'fake'};
Object.defineProperty(mockDoc,'visibilityState',{value:'visible',configurable:true});
mockDoc.getElementById('a').getBoundingClientRect=()=>makeRect(10);
mockDoc.getElementById('a2').getBoundingClientRect=()=>makeRect(50);
mockDoc.getElementById('b').getBoundingClientRect=()=>makeRect(2000);
const originalElement=mockDoc.createElement.bind(mockDoc);
mockDoc.createElement=tag=>{const el=originalElement(tag);if(tag==='dialog'){el.showModal=()=>{el.open=true};el.close=()=>{el.open=false};}return el;};
Object.assign(globalThis,{window:mockWindow,document:mockDoc,location:{pathname:'/stafi/'},localStorage:{getItem:()=>JSON.stringify(identity)},MutationObserver:class{observe(){}}});
globalThis.setInterval=()=>0;
globalThis.fetch=async(url,options)=>{
 if(url.endsWith('apc_staff_snapshot'))return new Response(JSON.stringify({players:scopePlayers,staff_profile:{role:staffRole}}));
 assert.ok(url.endsWith('apc-avatar'));
 const body=JSON.parse(options.body);calls.push(body);
 assert.equal(options.cache,'no-store');
 return new Response(new Uint8Array(body.variant==='thumbnail'?4000:250000),{headers:{'Content-Type':'image/jpeg'}});
};
URL.createObjectURL=blob=>originalCreate.call(URL,blob);
URL.revokeObjectURL=url=>{revoked.push(url);originalRevoke.call(URL,url)};
const settle=()=>new Promise(resolve=>setTimeout(resolve,25));
try{
 await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64')+'#runtime');
 await settle();
 assert.deepEqual(calls,[{member_id:'player-1',variant:'thumbnail'}],'visible duplicate shares one preview; offscreen not fetched');
 assert.equal(mockDoc.querySelectorAll('img.staff-selfie-avatar').length,2);
 const previewUrl=mockDoc.querySelector('img.staff-selfie-avatar').src;
 mockWindow.dispatchEvent(new mockWindow.Event('storage'));await settle();
 assert.equal(calls.length,1,'snapshot refresh does not refetch an existing preview');
 mockDoc.getElementById('b').getBoundingClientRect=()=>makeRect(100);
 mockWindow.dispatchEvent(new mockWindow.Event('scroll'));await settle();
 assert.deepEqual(calls[1],{member_id:'player-2',variant:'thumbnail'});
 assert.equal(mockDoc.querySelectorAll('img.staff-selfie-avatar').length,3);
 mockDoc.querySelector('.floor-selfie-button').click();await settle();
 assert.deepEqual(calls[2],{member_id:'player-1',variant:'original'});
 const fullUrl=mockDoc.querySelector('dialog img').src;
 assert.notEqual(fullUrl,previewUrl);
 mockDoc.querySelector('dialog button').click();await settle();
 assert.ok(revoked.includes(fullUrl));
 assert.ok(!revoked.includes(previewUrl),'thumbnail remains available after explicit view');
 scopePlayers=[{...p,verified:false},other];mockWindow.dispatchEvent(new mockWindow.Event('storage'));await settle();
 assert.ok(revoked.includes(previewUrl));assert.equal(mockDoc.querySelector('.floor-selfie-button'),null);
 identity=null;mockWindow.dispatchEvent(new mockWindow.Event('storage'));await settle();
 assert.equal(mockDoc.querySelectorAll('img.staff-selfie-avatar').length,0);
 assert.equal(calls.length,3);
 console.log('PASS: only visible previews, dedup on refresh, explicit original, revocation and logout; no production requests');
}finally{globalThis.fetch=originalFetch;globalThis.setInterval=originalInterval;URL.createObjectURL=originalCreate;URL.revokeObjectURL=originalRevoke;delete globalThis.window;delete globalThis.document;delete globalThis.location;delete globalThis.localStorage;delete globalThis.MutationObserver;}
