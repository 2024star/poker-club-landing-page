import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import vm from 'node:vm';
const root=new URL('../',import.meta.url),source=await readFile(new URL('regjister/push-recovery.js',root),'utf8');
const {recoverPlayerPush,installDefaultPushPermission}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
function fixture(expired=false){
 const calls=[];let actor='player',sub={endpoint:'old',toJSON:()=>({endpoint:'old'}),unsubscribe:async()=>calls.push('unsubscribe')};
 const d={actor:()=>actor,permission:()=> 'granted',prefs:()=>({enabled:true,sound:true,vibration:true}),key:k=>k,
 registration:async()=>({pushManager:{getSubscription:async()=>sub,subscribe:async options=>{assert.equal(options.userVisibleOnly,true);calls.push('subscribe');return sub={endpoint:'new',toJSON:()=>({endpoint:'new'})};}}}),
 bind:async()=>{calls.push('bind');return true;},rpc:async(actor,name,data)=>{calls.push(name);if(name==='apc_push_device_status')return {expired};if(name==='apc_push_key')return 'key';if(name==='apc_push_register')assert.equal(data.p_subscription.endpoint,expired?'new':'old');return null;}};
 return {d,calls,setActor:value=>{actor=value;}};
}
{
 const f=fixture(true);assert.equal(await recoverPlayerPush(f.d),'ready');assert.deepEqual(f.calls,['apc_push_device_status','unsubscribe','apc_push_key','subscribe','bind','apc_push_register','apc_push_notice_ready']);
}
{
 const f=fixture();await recoverPlayerPush(f.d);assert.ok(!f.calls.includes('unsubscribe'));assert.ok(f.calls.includes('bind'));
}
for(const mode of ['permission','prefs','actor']){
 const f=fixture();if(mode==='permission')f.d.permission=()=> 'denied';if(mode==='prefs')f.d.prefs=()=>({enabled:false});if(mode==='actor')f.setActor(null);
 assert.equal(await recoverPlayerPush(f.d),'inactive');assert.equal(f.calls.length,0);
}
{
 const f=fixture(true),rpc=f.d.rpc;f.d.rpc=async(...args)=>{const result=await rpc(...args);f.setActor('other-player');return result;};
 assert.equal(await recoverPlayerPush(f.d),'changed');assert.ok(!f.calls.includes('unsubscribe'));assert.ok(!f.calls.includes('apc_push_register'));
}
// Installation defaults: prompt once from a trusted gesture, then recover
// without requiring the player to press an app activation button.
function promptFixture(permission='default',enabled=true){
 const handlers={},calls=[];let actor='player',asked=false;
 const d={actor:()=>actor,permission:()=>permission,prefs:()=>({enabled}),asked:()=>asked,markAsked:()=>{asked=true;},
 requestPermission:()=>{calls.push('permission');permission='granted';return Promise.resolve('granted');},recover:()=>{calls.push('recover');},
 document:{addEventListener:(k,fn)=>{handlers[k]=fn;},removeEventListener:k=>delete handlers[k]}};
 const stop=installDefaultPushPermission(d);return {d,handlers,calls,stop,setActor:a=>{actor=a;}};
}
const settle=async()=>{for(let i=0;i<10;i++)await Promise.resolve();};
{
 const f=promptFixture();f.handlers.click({isTrusted:false});assert.equal(f.calls.length,0);
 f.handlers.click({isTrusted:true});assert.equal(f.calls[0],'permission');f.handlers.keydown({isTrusted:true});await settle();assert.deepEqual(f.calls,['permission','recover']);
 f.stop();assert.equal(Object.keys(f.handlers).length,0);
}
for(const [permission,enabled] of [['denied',true],['granted',true],['default',false]]){
 const f=promptFixture(permission,enabled);f.handlers.click({isTrusted:true});await settle();assert.equal(f.calls.length,0);
}
{
 const f=promptFixture();f.handlers.click({isTrusted:true});f.setActor('other-player');await settle();assert.deepEqual(f.calls,['permission']);
}
{
 const f=promptFixture();f.handlers.click({isTrusted:true,target:{closest:()=>({})}});await settle();assert.equal(f.calls.length,0);
}
// Simulate a fresh worker awakened by Web Push: no app windows, Wi-Fi or API.
const handlers={},shown=[];const context=vm.createContext({URL,Date,Promise,binding:{owner:'player',enabled:true,sound:true,vibration:true},
 self:{location:{origin:'https://albpoker.club',pathname:'/regjister/sw.js'},addEventListener:(name,fn)=>{handlers[name]=fn;},registration:{showNotification:async(title,options)=>shown.push({title,options})}},
 clients:{matchAll:async()=>[]},fetch:()=>{throw Error('A push must not require a Wi-Fi/API request');}
});
vm.runInContext(await readFile(new URL('regjister/sw.js',root),'utf8'),context);vm.runInContext('pushBinding=async()=>binding',context);
const payload={type:'club_notice',broadcast_id:'11111111-1111-4111-8111-111111111111',player_id:'player',title:'Turne',body:'Mesazh nga klubi',sent_at:new Date().toISOString(),expires_at:new Date(Date.now()+3600000).toISOString(),sound:true,vibration:true};
let handled;handlers.push({data:{json:()=>payload},waitUntil:p=>{handled=p;}});await handled;
assert.equal(shown.length,1);assert.equal(shown[0].title,'MERKUR · Turne');assert.equal(shown[0].options.body,payload.body);
context.binding.owner='other-player';handlers.push({data:{json:()=>payload},waitUntil:p=>{handled=p;}});await handled;assert.equal(shown.length,1);
console.log('PASS: expired-device renewal, active-device restoration, opt-out, denied permission, account changes and push with the app closed and no hall Wi-Fi/API');
