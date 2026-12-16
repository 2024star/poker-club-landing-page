// Cache only public installation assets. Never cache APIs, documents, sessions or GL data.
const CACHE='apc-staff-public-v13-compact-history';
const PUBLIC_ASSETS=['/stafi/offline.html','/regjister/icons/merkur-192.png','/regjister/icons/merkur-512.png','/regjister/icons/merkur-apple-touch.png','/stafi/manifest.webmanifest'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(PUBLIC_ASSETS)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',event=>{event.waitUntil((async()=>{
 await Promise.all((await caches.keys()).filter(key=>key.startsWith('apc-staff-public-')&&key!==CACHE).map(key=>caches.delete(key)));
 await clients.claim();
 // One-time migration: installed windows can retain a ten-minute-old HTML page.
 // Navigate once to a versioned URL; authentication and push bindings stay intact.
 const windows=await clients.matchAll({type:'window',includeUncontrolled:true});
 for(const client of windows){
  const url=new URL(client.url);
  if(url.origin!==self.location.origin||!['/stafi/','/stafi/index.html','/stafi'].includes(url.pathname)||url.searchParams.get('app_version')==='staff-compact-history-v1')continue;
  url.pathname='/stafi/index.html';url.searchParams.set('app_version','staff-compact-history-v1');
  // Do not hold activation open while navigation waits for this worker.
  client.navigate(url.href).catch(()=>{});
 }
})())});
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(url.origin!==self.location.origin||event.request.method!=='GET'||(!url.pathname.startsWith('/stafi/')))return;
 if(event.request.mode==='navigate'){event.respondWith(fetch(url.pathname==='/stafi/'?new URL('index.html'+url.search,url).href:event.request,{cache:'no-store'}).catch(()=>caches.match('/stafi/offline.html')));return;}
 if(PUBLIC_ASSETS.includes(url.pathname)){event.respondWith(caches.match(event.request).then(hit=>hit||fetch(event.request)));}
});

self.addEventListener('notificationclick',event=>{event.notification.close();const path=self.location.pathname.replace(/sw\.js$/,'');event.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(windows=>{const open=windows.find(client=>{const u=new URL(client.url);return u.origin===self.location.origin&&u.pathname.startsWith(path)});return open?open.focus():clients.openWindow(path)}));});

// Only the device notification owner/preferences are persisted; never sessions.
function pushBinding(value){return new Promise((resolve,reject)=>{
 const request=indexedDB.open('merkur-push-device',1);
 request.onupgradeneeded=()=>request.result.createObjectStore('settings');request.onerror=()=>reject(Error('Device settings unavailable'));
 request.onsuccess=()=>{const db=request.result,writing=value!==undefined,tx=db.transaction('settings',writing?'readwrite':'readonly'),store=tx.objectStore('settings');let result;
  const op=writing?store.put(value,'binding'):store.get('binding');op.onsuccess=()=>{result=op.result};tx.oncomplete=()=>{db.close();resolve(writing?value:result)};tx.onerror=()=>{db.close();reject(Error('Device settings unavailable'))};
 };
})}
self.addEventListener('message',event=>{
 if(event.data?.type!=='MERKUR_PUSH_BIND'||!self.location.pathname.startsWith('/regjister/'))return;
 event.waitUntil((async()=>{
  try{
   const source=event.source?.id&&await clients.get(event.source.id);if(!source)throw Error();const url=new URL(source.url);if(url.origin!==self.location.origin||!url.pathname.startsWith('/regjister/'))throw Error();
   const owner=event.data.owner;if(owner!==null&&!/^[0-9a-f-]{36}$/i.test(owner))throw Error();const p=event.data.prefs;
   const previous=await pushBinding();await pushBinding(owner?{owner,enabled:p?.enabled===true,sound:p?.sound===true,vibration:p?.vibration===true}:null);
   if(!owner||!p?.enabled||previous?.owner!==owner){const notifications=await self.registration.getNotifications();notifications.forEach(n=>n.close())}
   event.ports[0]?.postMessage({ok:true,noticeReady:true});
  }catch{event.ports[0]?.postMessage({ok:false})}
 })());
});
self.addEventListener('push',event=>{
 if(!self.location.pathname.startsWith('/regjister/'))return;
 event.waitUntil((async()=>{
  let call;try{call=event.data?.json()}catch{return}
  const expiry=Date.parse(call?.expires_at||'');
  const notice=call?.type==='club_notice',called=call?.type==='player_called',id=notice?call.broadcast_id:call?.entry_id;
  if((!notice&&!called)||!/^[0-9a-f-]{36}$/i.test(id||'')||!Number.isFinite(expiry)||expiry<=Date.now())return;
  if(notice&&(typeof call.title!=='string'||call.title.length<2||call.title.length>80||typeof call.body!=='string'||call.body.length<2||call.body.length>500))return;
  const binding=await pushBinding();if(!binding?.enabled||binding.owner!==call.player_id)return;
  const windows=await clients.matchAll({type:'window',includeUncontrolled:true});
  const foreground=windows.some(client=>{const u=new URL(client.url);return u.origin===self.location.origin&&u.pathname.startsWith('/regjister/')&&client.visibilityState==='visible'});
  const sound=(!foreground||notice)&&binding.sound&&call.sound===true;
  await self.registration.showNotification(notice?'MERKUR · '+call.title:'MERKUR · Është radha jote',{
   body:notice?call.body:'Stafi të ka thirrur. Hape app-in dhe paraqitu te floormani.',tag:(notice?'merkur-notice-':'merkur-call-')+id,
   icon:'/regjister/icons/merkur-192.png',badge:'/regjister/icons/merkur-192.png',silent:!sound,
   ...(sound?{vibrate:binding.vibration&&call.vibration===true?[250,120,250,120,400]:[]}:{}),
   timestamp:Date.parse(notice?call.sent_at:call.called_at)||Date.now(),data:{type:call.type,entry_id:call.entry_id,broadcast_id:call.broadcast_id,expires_at:call.expires_at},requireInteraction:true
  });
  if(notice)for(const client of windows){const u=new URL(client.url);if(u.origin===self.location.origin&&u.pathname.startsWith('/regjister/'))client.postMessage({type:'MERKUR_CLUB_NOTICE',player_id:call.player_id,title:call.title,body:call.body})}
 })());
});

// Staff-only Push receiver. No auth tokens or player financial data are stored here.
function staffBinding(value){return new Promise((resolve,reject)=>{
 const request=indexedDB.open('merkur-staff-push-device',1);
 request.onupgradeneeded=()=>request.result.createObjectStore('settings');request.onerror=()=>reject(Error('Device settings unavailable'));
 request.onsuccess=()=>{const db=request.result,writing=value!==undefined,tx=db.transaction('settings',writing?'readwrite':'readonly'),store=tx.objectStore('settings');let result;
 const op=writing?store.put(value,'binding'):store.get('binding');op.onsuccess=()=>{result=op.result};tx.oncomplete=()=>{db.close();resolve(writing?value:result)};tx.onerror=()=>{db.close();reject(Error('Device settings unavailable'))}};
})}
self.addEventListener('message',event=>{
 if(event.data?.type!=='MERKUR_STAFF_PUSH_BIND'||self.location.pathname!=='/stafi/sw.js')return;
 event.waitUntil((async()=>{try{
 const source=event.source?.id&&await clients.get(event.source.id);if(!source)throw Error();const url=new URL(source.url);if(url.origin!==self.location.origin||!url.pathname.startsWith('/stafi/'))throw Error();
 const owner=event.data.owner;if(owner!==null&&!/^[0-9a-f-]{36}$/i.test(owner))throw Error();
 const old=await staffBinding();await staffBinding(owner?{owner}:null);
 if(!owner||old?.owner!==owner)(await self.registration.getNotifications()).forEach(n=>n.close());event.ports[0]?.postMessage({ok:true});
 }catch{event.ports[0]?.postMessage({ok:false})}})());
});
self.addEventListener('push',event=>{
 if(self.location.pathname!=='/stafi/sw.js')return;
 event.waitUntil((async()=>{
 let arrival;try{arrival=event.data?.json()}catch{return}
 if(arrival?.type!=='staff_queue_joined'||!/^[0-9a-f-]{36}$/i.test(arrival.entry_id||'')||!Number.isFinite(Date.parse(arrival.expires_at))||Date.parse(arrival.expires_at)<=Date.now()||typeof arrival.body!=='string'||arrival.body.length<2||arrival.body.length>200)return;
 const binding=await staffBinding();if(!binding?.owner||binding.owner!==arrival.player_id)return;
 await self.registration.showNotification('MERKUR · Lojtar i ri në radhë',{body:arrival.body,tag:'merkur-staff-queue-'+arrival.entry_id,icon:'/regjister/icons/merkur-192.png',badge:'/regjister/icons/merkur-192.png',silent:false,vibrate:[200,100,200],timestamp:Date.parse(arrival.event_at)||Date.now(),data:{type:'staff_queue_joined'},requireInteraction:true});
 })());
});
