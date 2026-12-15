import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const root=new URL('../',import.meta.url);
const html=await readFile(new URL('regjister/index.html',root),'utf8');
const asset=html.match(/src="(\/regjister\/assets\/[^"]+\.js)"/)[1];
const bundle=await readFile(new URL(asset.slice(1),root),'utf8');
const start=bundle.indexOf('function Jc({callAlerts:e})');
const end=bundle.indexOf('function Yc(e,t,n,r=Date.now())',start);
const jsx=(type,props)=>({type,props});
const render=vm.runInNewContext(bundle.slice(start,end)+';Jc',{G:{jsx,jsxs:jsx}});
for(const active of [false,true]){
 let calls=0;
 const tree=render({callAlerts:{notificationsEnabled:active,enableNotifications:()=>{calls++},push:{supported:true,ready:true,busy:false}}});
 const children=tree.props.children.filter(Boolean);
 assert.equal(children.length,1,'only one profile notification control');
 const button=children[0];
 assert.equal(button.type,'button');
 assert.equal(button.props.children,'Më njofto për turnet');
 assert.equal(button.props.disabled,active);
 if(!active){button.props.onClick();assert.equal(calls,1);}
 assert.ok(!JSON.stringify(tree).includes('Çaktivizo'));
}
for(const push of [{supported:false,ready:false,busy:false},{supported:true,ready:false,busy:false},{supported:true,ready:true,busy:true}]){
 const tree=render({callAlerts:{notificationsEnabled:false,enableNotifications:()=>{},push}});
 assert.equal(tree.props.children[0].props.disabled,true);
}
const handler=bundle.match(/async function C\(\)\{if\(v\|\|_\.busy[\s\S]*?(?=return\{prefs:o,notice:c)/)?.[0];
assert.ok(handler);
async function activation(permission,active=false){
 const calls=[],push={supported:true,ready:true,busy:false,enable:async()=>{calls.push('register');return true;},disable:()=>{throw Error('must never disable')}};
 const activate=vm.runInNewContext(handler+';C',{v:active,_:push,x:()=>calls.push('audio'),S:()=>calls.push('save'),l:()=>{},Notification:{requestPermission:()=>{calls.push('permission');return Promise.resolve(permission)}}});
 await activate();return calls;
}
assert.deepEqual(await activation('granted'),['audio','permission','register','save']);
assert.deepEqual(await activation('denied'),['audio','permission']);
assert.deepEqual(await activation('granted',true),[],'already active button cannot unregister');
const recovery=await readFile(new URL('regjister/push-recovery.js',root),'utf8');
assert.ok(!recovery.includes('installDefaultPushPermission({actor:deps.actor'),'no permission prompt on unrelated clicks');
assert.match(html,/push-settings.css\?v=2/);
assert.match(html,/push-recovery.js\?v=3/);
console.log('PASS: profile has one activation-only button, active devices cannot disable, permission is explicit, denied permission never registers');
