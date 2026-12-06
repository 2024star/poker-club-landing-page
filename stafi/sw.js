// Cache only public installation assets. Never cache APIs, documents, sessions or GL data.
const CACHE='apc-staff-public-v1';
const PUBLIC_ASSETS=['/stafi/offline.html','/regjister/icons/icon-192.png','/regjister/icons/icon-512.png','/regjister/icons/apple-touch-icon.png','/stafi/manifest.webmanifest'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(PUBLIC_ASSETS)))});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('apc-staff-public-')&&key!==CACHE).map(key=>caches.delete(key)))))});
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(url.origin!==self.location.origin||event.request.method!=='GET'||(!url.pathname.startsWith('/stafi/')))return;
 if(event.request.mode==='navigate'){event.respondWith(fetch(event.request).catch(()=>caches.match('/stafi/offline.html')));return;}
 if(PUBLIC_ASSETS.includes(url.pathname)){event.respondWith(caches.match(event.request).then(hit=>hit||fetch(event.request)));}
});
