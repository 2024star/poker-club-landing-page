import assert from 'node:assert/strict';
import {startStaffQueuePush, staffQueueNotifications} from '../portal-src/scripts/staff-push-default.mjs';
const settle = async () => { for(let i=0;i<20;i++) await Promise.resolve(); };
function surface() {
 const events = new Map();
 return {visibilityState:'visible', addEventListener(k,f){ if(!events.has(k))events.set(k,new Set());events.get(k).add(f); }, removeEventListener(k,f){events.get(k)?.delete(f);}, fire(k,e={isTrusted:true}){for(const f of events.get(k)||[]) f(e);}, count(){return [...events.values()].reduce((n,s)=>n+s.size,0);} };
}
function fixture(permission='granted', existing=false) {
 const calls=[], document=surface(), window=surface();let asked=false, sub=existing?{toJSON:()=>({endpoint:'existing'})}:null;
 const d={supported:()=>true,permission:()=>permission,requestPermission:()=>{calls.push('permission');permission='granted';return Promise.resolve(permission);},asked:()=>asked,markAsked:()=>{asked=true;},document,window,status:t=>calls.push(['status',t]),key:k=>k,
 prepare:async()=>{calls.push('prepare');return {owner:'staff',key:'key',reg:{pushManager:{getSubscription:async()=>sub,subscribe:async options=>{assert.equal(options.userVisibleOnly,true);assert.equal(options.applicationServerKey,'key');calls.push('subscribe');return sub={toJSON:()=>({endpoint:'new'})};}}}};},
 bind:async(reg,owner)=>{assert.equal(owner,'staff');calls.push('bind');},register:async s=>{assert.ok(s.endpoint);calls.push('register');}};
 return {d,calls,document,window,setPermission:p=>{permission=p;}};
}
// Existing OS permission creates the missing subscription automatically.
{
 const f=fixture();const stop=startStaffQueuePush(f.d);await settle();
 assert.deepEqual(f.calls.filter(c=>typeof c==='string'),['prepare','subscribe','bind','register']);
 f.window.fire('focus');f.document.fire('click');await settle();assert.equal(f.calls.filter(c=>c==='register').length,1);
 stop();assert.equal(f.document.count()+f.window.count(),0);
}
// Existing devices re-register without permission prompts or a new subscription.
{
 const f=fixture('granted',true);startStaffQueuePush(f.d);await settle();
 assert.deepEqual(f.calls.filter(c=>typeof c==='string'),['prepare','bind','register']);
}
// Native permission is invoked synchronously on first trusted interaction only.
{
 const f=fixture('default');startStaffQueuePush(f.d);await settle();assert.ok(!f.calls.includes('prepare'));
 f.document.fire('click',{isTrusted:false});assert.ok(!f.calls.includes('permission'));
 f.document.fire('click');assert.equal(f.calls.filter(c=>typeof c==='string')[0],'permission');
 f.document.fire('keydown');await settle();assert.equal(f.calls.filter(c=>c==='permission').length,1);assert.ok(f.calls.includes('register'));
}
// Denial is respected; changing OS settings later triggers automatic setup.
{
 const f=fixture('denied');startStaffQueuePush(f.d);f.document.fire('click');await settle();assert.ok(!f.calls.includes('permission'));assert.ok(!f.calls.includes('prepare'));
 f.setPermission('granted');f.window.fire('focus');await settle();assert.ok(f.calls.includes('register'));
}
// A transient server error retries on focus without duplicating subscriptions.
{
 const f=fixture();const register=f.d.register;let failed=false;
 f.d.register=async s=>{if(!failed){failed=true;throw Error('offline');}return register(s);};
 startStaffQueuePush(f.d);await settle();f.window.fire('focus');await settle();
 assert.equal(f.calls.filter(c=>c==='subscribe').length,1);assert.equal(f.calls.filter(c=>c==='register').length,1);
}
// Navigation/logout cancels in-flight setup before binding/registering the user.
{
 const f=fixture();let release;
 f.d.prepare=()=>new Promise(r=>{release=r;});const stop=startStaffQueuePush(f.d);await settle();stop();release({reg:{pushManager:{getSubscription:async()=>{throw Error('Should not run');}}}});await settle();assert.ok(!f.calls.includes('register'));
}
// Unsupported browsers are safe and the component has no app approval/toggle.
{
 const f=fixture();f.d.supported=()=>false;startStaffQueuePush(f.d);await settle();assert.equal(f.calls.length,0);assert.equal(f.document.count(),0);
 const source=staffQueueNotifications.toString();assert.ok(!source.includes("'button'"));assert.ok(!source.includes('Xs('));
}
console.log('Passed 7 staff push lifecycle checks');
