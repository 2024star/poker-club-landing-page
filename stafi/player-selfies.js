// Staff-only display of a verified live selfie. Images remain memory-only blobs.
export function findAvatarPlayer(host,players){
 const parent=host.parentElement;
 if(!parent)return null;
 const text=node=>Array.from(node.childNodes).filter(n=>n.nodeType===3).map(n=>n.data).join('').trim();
 let alias='',name='';
 if(parent.classList.contains('seated-player-alias')||parent.classList.contains('entry-name'))alias=text(parent);
 else if(parent.classList.contains('presence-name')){
  name=text(parent);const row=parent.closest('.player-row');
  alias=(row?.querySelector('.player-alias-cell')||row?.querySelector('.mobile-player-alias'))?.textContent.trim()||'';
 }
 if(!alias)return null;
 const matches=players.filter(p=>p.alias===alias&&(!name||p.full_name===name));
 return matches.length===1&&matches[0].verified===true?matches[0]:null;
}
if(typeof window!=='undefined'&&location.pathname.startsWith('/stafi/')){
 const config=window.APC_CONFIG,cache=new Map();let actor='',players=[],busy=false,painting=false,queued=false,dirty=false,version=0,lastSync=0;
 function session(){try{const s=JSON.parse(localStorage.getItem('apc.staff.auth.v1')||'null');return s?.user?.id&&s.access_token&&s.expires_at>Date.now()/1000+15?s:null;}catch{return null;}}
 function remove(host){host.querySelector('img.staff-selfie-avatar')?.remove();if(host.hasAttribute('data-avatar-for'))host.removeAttribute('data-avatar-for');}
 function clear(){version++;for(const item of cache.values())if(item.url)URL.revokeObjectURL(item.url);cache.clear();players=[];document.querySelectorAll('.app-presence[data-avatar-for]').forEach(remove);}
 function same(owner){return session()?.user.id===owner;}
 async function photo(player,owner){
  const known=cache.get(player.id);if(known?.pending)return known.pending;if(known&&known.until>Date.now())return known.url;
  if(known?.url)URL.revokeObjectURL(known.url);
  const entry={url:null,until:Date.now()+60000,pending:null};cache.set(player.id,entry);
  const request=(async()=>{
  const s=session();if(!s||s.user.id!==owner)return null;
  const response=await fetch(config.supabaseUrl+'/functions/v1/apc-avatar',{method:'POST',cache:'no-store',redirect:'error',headers:{apikey:config.supabasePublicKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify({member_id:player.id})});
  if(!same(owner)||!response.ok)return null;
  const blob=await response.blob();if(!same(owner)||blob.size>10485760||!['image/jpeg','image/png','image/webp'].includes(blob.type))return null;
  const url=URL.createObjectURL(blob);cache.set(player.id,{url,until:Date.now()+300000});return url;
  })();
  entry.pending=request;try{return await request;}finally{entry.pending=null;}
 }
 async function paint(){
  if(painting)return;
  painting=true;
  try{
   const owner=actor,stamp=version,hosts=[...document.querySelectorAll('.app-presence')];
   // Two requests at a time; shared device images are reused across all lists.
   let index=0;
   async function next(){while(index<hosts.length){
    const host=hosts[index++];if(!same(owner)||version!==stamp)return;
    const player=findAvatarPlayer(host,players);
    if(!player){remove(host);continue;}
    let url;try{url=await photo(player,owner);}catch{continue;}
    if(!same(owner)||version!==stamp||!host.isConnected)return;
    if(findAvatarPlayer(host,players)?.id!==player.id){remove(host);continue;}
    if(!url){remove(host);continue;}
    if(host.dataset.avatarFor===player.id&&host.querySelector('img.staff-selfie-avatar')?.src===url)continue;
    remove(host);const img=document.createElement('img');img.className='staff-selfie-avatar';img.alt='Selfie e '+player.alias;img.src=url;img.width=32;img.height=32;
    img.addEventListener('error',()=>{if(host.querySelector('img.staff-selfie-avatar')===img)remove(host);},{once:true});host.appendChild(img);host.dataset.avatarFor=player.id;
   }}
   await Promise.all([next(),next()]);
  }finally{painting=false;if(dirty){dirty=false;schedule();}}
 }
 function schedule(){if(painting){dirty=true;return;}if(queued)return;queued=true;queueMicrotask(()=>{queued=false;void paint();});}
 async function sync(force=false){
  const s=session(),owner=s?.user.id||'';
  if(owner!==actor){clear();actor=owner;lastSync=0;}
  if(!owner||busy||document.visibilityState!=='visible')return;
  if(!force&&Date.now()-lastSync<15000){schedule();return;}
  busy=true;
  try{
   const response=await fetch(config.supabaseUrl+'/rest/v1/rpc/apc_staff_snapshot',{method:'POST',cache:'no-store',headers:{apikey:config.supabasePublicKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:'{}'});
   if(!same(owner))return;
   if(!response.ok){if(response.status===401||response.status===403)clear();return;}
   const data=await response.json();if(!same(owner))return;
   players=Array.isArray(data.players)?data.players:[];lastSync=Date.now();schedule();
  }catch{/* Keep the presence indicator when a photo cannot be loaded. */}
  finally{busy=false;}
 }
 new MutationObserver(schedule).observe(document.documentElement,{childList:true,characterData:true,subtree:true});
 window.addEventListener('focus',()=>void sync());window.addEventListener('storage',()=>void sync(true));
 document.addEventListener('visibilitychange',()=>void sync());
 window.addEventListener('pagehide',clear);window.addEventListener('pageshow',()=>void sync(true));
 setInterval(()=>void sync(),15000);void sync(true);
}
