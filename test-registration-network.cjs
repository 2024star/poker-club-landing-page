const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(__dirname + '/script.js', 'utf8');
function setup() {
 const link = {hidden:true}, year = {}, events = {}, docEvents = {}, timers = new Map();
 let timerId=0;
 const responses=[];
 const window={APC_CONFIG:{registrationEnabled:true,supabaseUrl:'https://example.supabase.co',supabasePublicKey:'public'},addEventListener:(name,fn)=>events[name]=fn};
 const document={visibilityState:'visible',getElementById:id=>id==='year'?year:link,addEventListener:(name,fn)=>docEvents[name]=fn};
 const navigator={onLine:true,connection:{addEventListener:(name,fn)=>events['connection-'+name]=fn}};
 vm.runInNewContext(source,{window,document,navigator,Intl,Date,AbortController,fetch:(url,options)=>new Promise((resolve,reject)=>responses.push({url,options,resolve,reject})),setTimeout:(fn,ms)=>{timers.set(++timerId,{fn,ms});return timerId},clearTimeout:id=>timers.delete(id),setInterval:fn=>{events.poll=fn}});
 return {link,year,events,docEvents,document,navigator,responses,timers};
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
 const ctx=setup();
 assert.equal(ctx.link.hidden,true,'hidden during initial check');
 assert.match(ctx.responses[0].url,/apc_registration_network_allowed$/);
 assert.equal(ctx.responses[0].options.cache,'no-store');
 ctx.responses.shift().resolve({ok:true,json:async()=>false});await flush();
 assert.equal(ctx.link.hidden,true,'hidden outside hall');
 ctx.events.poll();ctx.responses.shift().resolve({ok:true,json:async()=>true});await flush();
 assert.equal(ctx.link.hidden,false,'visible on hall network');
 ctx.events.offline();assert.equal(ctx.link.hidden,true,'hidden immediately offline');
 ctx.events.online();const stale=ctx.responses.shift();
 ctx.events['connection-change']();const latest=ctx.responses.shift();
 latest.resolve({ok:true,json:async()=>false});stale.resolve({ok:true,json:async()=>true});await flush();
 assert.equal(ctx.link.hidden,true,'stale hall response cannot restore link');
 ctx.events.focus();ctx.responses.shift().resolve({ok:false,json:async()=>true});await flush();
 assert.equal(ctx.link.hidden,true,'HTTP failure stays hidden');
 ctx.events.poll();ctx.responses.shift().reject(Error('offline'));await flush();
 assert.equal(ctx.link.hidden,true,'network failure stays hidden');
 ctx.events.poll();ctx.responses.shift().resolve({ok:true,json:async()=>true});await flush();
 assert.equal(ctx.link.hidden,false);
 const lease=[...ctx.timers.values()].find(timer=>timer.ms===10000);assert.ok(lease);lease.fn();assert.equal(ctx.link.hidden,true,'expired check hides link');
 ctx.events.poll();const pending=ctx.responses.shift();ctx.document.visibilityState='hidden';ctx.docEvents.visibilitychange();
 pending.resolve({ok:true,json:async()=>true});await flush();
 assert.equal(ctx.link.hidden,true,'hidden page cannot accept stale hall response');
 ctx.document.visibilityState='visible';ctx.docEvents.visibilitychange();ctx.responses.shift().resolve({ok:true,json:async()=>true});await flush();
 assert.equal(ctx.link.hidden,false,'rechecks on return');
 ctx.events.pagehide();assert.equal(ctx.link.hidden,true,'bfcache does not preserve visible link');
 assert.equal(ctx.year.textContent,String(new Date().getFullYear()));
 console.log('PASS: hall/offsite, pending, stale response, offline, failures, expiry, network change and page lifecycle');
})().catch(error=>{console.error(error);process.exitCode=1});

