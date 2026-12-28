// Cache only public installation assets. Never cache APIs, documents, sessions or GL data.
const CACHE='apc-register-public-v8-push-default';
const PUBLIC_ASSETS=['/regjister/offline.html','/regjister/icons/merkur-192.png','/regjister/icons/merkur-512.png','/regjister/icons/merkur-apple-touch.png','/regjister/manifest.webmanifest'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(PUBLIC_ASSETS)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('apc-register-public-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>clients.claim()))});
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(url.origin!==self.location.origin||event.request.method!=='GET'||(!url.pathname.startsWith('/regjister/')))return;
 if(event.request.mode==='navigate'){event.respondWith(fetch(event.request,{cache:'no-store'}).catch(()=>caches.match('/regjister/offline.html')));return;}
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
  // Both fields travel separately so older installs still display the complete notice.
  const seatCredit=notice&&/^\+[12]$/.test(call.title)&&call.body==='Pike ne llogarine tende.';
  const title=seatCredit?call.title+' '+call.body:call.title;
  await self.registration.showNotification(notice?'MERKUR · '+title:'MERKUR · Është radha jote',{
   body:seatCredit?'':notice?call.body:'Stafi të ka thirrur. Hape app-in dhe paraqitu te floormani.',tag:(notice?'merkur-notice-':'merkur-call-')+id,
   icon:'/regjister/icons/merkur-192.png',badge:'/regjister/icons/merkur-192.png',silent:!sound,
   ...(sound?{vibrate:binding.vibration&&call.vibration===true?[250,120,250,120,400]:[]}:{}),
   timestamp:Date.parse(notice?call.sent_at:call.called_at)||Date.now(),data:{type:call.type,entry_id:call.entry_id,broadcast_id:call.broadcast_id,expires_at:call.expires_at},requireInteraction:true
  });
  if(notice)for(const client of windows){const u=new URL(client.url);if(u.origin===self.location.origin&&u.pathname.startsWith('/regjister/'))client.postMessage({type:'MERKUR_CLUB_NOTICE',player_id:call.player_id,title:call.title,body:call.body})}
 })());
});
