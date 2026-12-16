import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {webcrypto} from 'node:crypto';
// Test dependency is supplied externally; it is not shipped to players.
const {parseHTML}=await import(process.env.MERKUR_DOM_MODULE||'linkedom');
if(!globalThis.crypto)Object.defineProperty(globalThis,'crypto',{value:webcrypto});
const dataURL=text=>'data:text/javascript;base64,'+Buffer.from(text).toString('base64');
const rules=await readFile(new URL('../merkur/rules.js',import.meta.url),'utf8');
const source=(await readFile(new URL('../merkur/wheel.js',import.meta.url),'utf8')).replace("'./rules.js?v=7'",JSON.stringify(dataURL(rules)));
const {createMerkurView,spinSegment,wheelRotation}=await import(dataURL(source));
const clone=value=>JSON.parse(JSON.stringify(value));
const wait=()=>new Promise(resolve=>setTimeout(resolve,70));
const badges=[{id:'prize',title:'Ylli',symbol:'star'},{id:'none',title:'Herën tjetër',symbol:'sparkles'},{id:'free_spins',title:'2 rrotullime falas',symbol:'sparkles'}];
const base={badges,day:'2026-12-16',today:null,history:[],spins_remaining:1,bonus_spins_remaining:0,can_spin:true};
const free={id:'a',badge_id:null,won:false,free_spins_awarded:2,outcome:'free_spins',title:'2 rrotullime falas',symbol:'sparkles',day:'2026-12-16'};
assert.equal(spinSegment(free),'free_spins');
assert.equal(spinSegment({...free,free_spins_awarded:0,outcome:'none'}),'none');
assert.equal((wheelRotation(2,3)%360+360)%360,60);

// Real view: +2, consume one, consume the second, disable when exhausted.
{
 const {document,window}=parseHTML('<html><body></body></html>');let current=clone(base),calls=[];
 const results=[{...base,today:free,spins_remaining:2,bonus_spins_remaining:2},
  {...base,today:{...free,id:'b',outcome:'none',free_spins_awarded:0},spins_remaining:1,bonus_spins_remaining:1},
  {...base,today:{...free,id:'c',outcome:'none',free_spins_awarded:0},spins_remaining:0,bonus_spins_remaining:0,can_spin:false}];
 const api=async(kind,action,data)=>{if(action==='state')return clone(current);calls.push(data.request_id);current={...clone(results.shift()),history:[free]};return clone(current);};
 const view=createMerkurView({document,api,reducedMotion:()=>true});document.body.append(view.element);await wait();
 const click=()=>view.element.querySelector('.merkur-spin').dispatchEvent(new window.Event('click'));
 click();click();await wait();assert.equal(calls.length,1,'Double click must make one request');
 assert.equal(view.element.querySelector('.merkur-spin').disabled,false);
 assert.match(view.element.querySelector('.merkur-award').textContent,/2 rrotullime falas/);
 assert.match(view.element.querySelector('.merkur-spin-balance').textContent,/2/);
 await view.reload();assert.equal(view.element.querySelector('.merkur-spin').disabled,false,'Reload must retain usable credits');
 click();await wait();assert.match(view.element.querySelector('.merkur-spin-balance').textContent,/1/);
 assert.match(view.element.querySelector('.merkur-no-win').textContent,/Provo përsëri/);
 click();await wait();assert.equal(view.element.querySelector('.merkur-spin').disabled,true);
 click();await wait();assert.equal(calls.length,3);assert.equal(new Set(calls).size,3);
 view.dispose();
}

// A committed request with a lost response is recovered; the next press uses a new ID.
{
 const {document,window}=parseHTML('<html><body></body></html>');let current=clone(base),calls=[];
 const api=async(kind,action,data)=>{
  if(action==='state')return clone(current);
  calls.push(data.request_id);
  current={...base,today:{...free,request_id:data.request_id},history:[{...free,request_id:data.request_id}],spins_remaining:2,bonus_spins_remaining:2};
  if(calls.length===1)throw Error('Response lost');
  return clone(current);
 };
 const view=createMerkurView({document,api,reducedMotion:()=>true});await wait();
 view.element.querySelector('.merkur-spin').dispatchEvent(new window.Event('click'));await wait();
 assert.equal(view.element.querySelector('.merkur-spin').disabled,false);
 assert.match(view.element.querySelector('[role=status]').textContent,/Rrotullimi u ruajt/);
 view.element.querySelector('.merkur-spin').dispatchEvent(new window.Event('click'));await wait();
 assert.equal(calls.length,2);assert.notEqual(calls[0],calls[1]);view.dispose();
}
console.log('Passed: bonus outcome, pointer, double click, two extra spins, reload, exhaustion and response recovery.');
