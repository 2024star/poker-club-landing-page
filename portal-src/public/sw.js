// Cache only public installation assets. Never cache APIs, documents, sessions or GL data.
const CACHE='apc-register-public-v3-merkur';
const PUBLIC_ASSETS=['/regjister/offline.html','/regjister/icons/merkur-192.png','/regjister/icons/merkur-512.png','/regjister/icons/merkur-apple-touch.png','/regjister/manifest.webmanifest'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(PUBLIC_ASSETS)))});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('apc-register-public-')&&key!==CACHE).map(key=>caches.delete(key)))))});
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(url.origin!==self.location.origin||event.request.method!=='GET'||(!url.pathname.startsWith('/regjister/')))return;
 if(event.request.mode==='navigate'){event.respondWith(fetch(event.request).catch(()=>caches.match('/regjister/offline.html')));return;}
 if(PUBLIC_ASSETS.includes(url.pathname)){event.respondWith(caches.match(event.request).then(hit=>hit||fetch(event.request)));}
});

self.addEventListener('notificationclick',event=>{event.notification.close();const path=self.location.pathname.replace(/sw\.js$/,'');event.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(windows=>{const open=windows.find(client=>{const u=new URL(client.url);return u.origin===self.location.origin&&u.pathname.startsWith(path)});return open?open.focus():clients.openWindow(path)}));});
