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
// Only request list previews for elements intersecting the visible viewport.
export function avatarVisible(host,viewport=window){
 if(!host.isConnected)return false;
 const r=host.getBoundingClientRect();
 return r.width>0&&r.height>0&&r.bottom>0&&r.right>0&&r.top<viewport.innerHeight&&r.left<viewport.innerWidth;
}
if(typeof window!=='undefined'&&location.pathname.startsWith('/stafi/')){
 const config=window.APC_CONFIG,cache=new Map();let actor='',players=[],busy=false,painting=false,queued=false,dirty=false,version=0,lastSync=0;
 let viewer=null,viewerUrl=null,viewerPlayer='',pageActive=true;
 function closeSelfie(){
  if(viewer){viewer.close();viewer.remove();viewer=null;}
  if(viewerUrl){URL.revokeObjectURL(viewerUrl);viewerUrl=null;}
  viewerPlayer='';
 }
 function session(){try{const s=JSON.parse(localStorage.getItem('apc.staff.auth.v1')||'null');return s?.user?.id&&s.access_token&&s.expires_at>Date.now()/1000+15?s:null;}catch{return null;}}
 function remove(host){host.querySelector('img.staff-selfie-avatar')?.remove();if(host.hasAttribute('data-avatar-for'))host.removeAttribute('data-avatar-for');}
 function drop(id){const known=cache.get(id);if(known?.url)URL.revokeObjectURL(known.url);cache.delete(id);}
 function clear(){closeSelfie();version++;for(const id of cache.keys())drop(id);players=[];lastSync=0;document.querySelectorAll('.app-presence[data-avatar-for]').forEach(remove);selfieButtons();}
 function same(owner){return pageActive&&session()?.user.id===owner;}
 function allowed(player,owner,stamp){return same(owner)&&version===stamp&&players.some(p=>p.id===player.id&&p.verified===true&&!p.archived_at);}
 async function requestPhoto(player,owner,stamp,variant){
  const s=session();if(!s||!allowed(player,owner,stamp))return null;
  const response=await fetch(config.supabaseUrl+'/functions/v1/apc-avatar',{method:'POST',cache:'no-store',redirect:'error',headers:{apikey:config.supabasePublicKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify({member_id:player.id,variant})});
  if(!allowed(player,owner,stamp)||!response.ok)return null;
  const blob=await response.blob(),limit=variant==='thumbnail'?50*1024:10485760;
  if(!allowed(player,owner,stamp)||blob.size>limit||!['image/jpeg','image/png','image/webp'].includes(blob.type))return null;
  return blob;
 }
 async function photo(player,owner,stamp){
  if(!allowed(player,owner,stamp))return null;
  const known=cache.get(player.id);if(known?.pending)return known.pending;if(known&&known.until>Date.now())return known.url;
  if(known?.url)URL.revokeObjectURL(known.url);
  const entry={url:null,until:Date.now()+60000,pending:null};cache.set(player.id,entry);
  const request=(async()=>{
   const blob=await requestPhoto(player,owner,stamp,'thumbnail');
   if(!blob||!allowed(player,owner,stamp)||cache.get(player.id)!==entry)return null;
   entry.url=URL.createObjectURL(blob);entry.until=Date.now()+300000;return entry.url;
  })();
  entry.pending=request;try{return await request;}finally{entry.pending=null;}
 }

 async function openSelfie(player,button){
  const owner=actor,stamp=version;button.disabled=true;button.textContent='Duke hapur…';
  try{
   // Full-resolution photos are fetched solely on explicit staff request and
   // revoked immediately on close; they never enter the automatic avatar cache.
   const blob=await requestPhoto(player,owner,stamp,'original');
   if(!allowed(player,owner,stamp))return;
   if(!blob){button.textContent='Selfie nuk disponohet';return;}
   closeSelfie();viewerUrl=URL.createObjectURL(blob);viewerPlayer=player.id;
   const dialog=document.createElement('dialog');dialog.className='staff-selfie-viewer';
   const title=document.createElement('h3');title.textContent='Selfie · '+player.alias;
   const img=document.createElement('img');img.src=viewerUrl;img.alt='Selfie e '+player.alias;
   const close=document.createElement('button');close.type='button';close.className='button outline';close.textContent='Mbyll';close.addEventListener('click',closeSelfie);
   dialog.append(title,img,close);dialog.addEventListener('click',event=>{if(event.target===dialog)closeSelfie();});dialog.addEventListener('cancel',event=>{event.preventDefault();closeSelfie();});
   document.body.appendChild(dialog);viewer=dialog;dialog.showModal();
  }catch{closeSelfie();button.textContent='Selfie nuk u hap';}
  finally{button.disabled=false;if(button.textContent==='Duke hapur…')button.textContent='Shiko selfie';}
 }
 function selfieButtons(){
  for(const drawer of document.querySelectorAll('.player-action-drawer[id^="player-actions-"]')){
   const id=drawer.id.slice('player-actions-'.length),player=players.find(p=>p.id===id);
   let button=drawer.querySelector('.floor-selfie-button');
   if(!player?.verified){button?.remove();continue;}
   if(button)continue;
   button=document.createElement('button');button.type='button';button.className='mini-button floor-selfie-button';button.textContent='Shiko selfie';
   button.addEventListener('click',()=>void openSelfie(player,button));(drawer.querySelector('.row-actions')||drawer).appendChild(button);
  }
 }

 async function paint(){
  if(painting||!pageActive||document.visibilityState!=='visible')return;
  painting=true;
  try{
   selfieButtons();
   const owner=actor,stamp=version,hosts=[...document.querySelectorAll('.app-presence')];
   // Two requests at a time; shared device images are reused across all lists.
   let index=0;
   async function next(){while(index<hosts.length){
    const host=hosts[index++];if(!same(owner)||version!==stamp)return;
    const player=findAvatarPlayer(host,players);
    if(!player){remove(host);continue;}
    if(!avatarVisible(host))continue;
    let url;try{url=await photo(player,owner,stamp);}catch{continue;}
    if(!same(owner)||version!==stamp)return;
    if(!host.isConnected)continue;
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
  if(!owner||busy||!pageActive||document.visibilityState!=='visible')return;
  if(!force&&Date.now()-lastSync<15000){schedule();return;}
  busy=true;const stamp=version;
  try{
   const response=await fetch(config.supabaseUrl+'/rest/v1/rpc/apc_staff_snapshot',{method:'POST',cache:'no-store',headers:{apikey:config.supabasePublicKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:'{}'});
   if(!same(owner)||version!==stamp)return;
   if(!response.ok){clear();return;}
   const data=await response.json();if(!same(owner)||version!==stamp)return;
   if(!['floor','admin'].includes(data.staff_profile?.role||'')){clear();return;}
   players=Array.isArray(data.players)?data.players.filter(p=>!p.archived_at):[];
   const verified=new Set(players.filter(p=>p.verified===true&&!p.archived_at).map(p=>p.id));
   for(const id of cache.keys())if(!verified.has(id))drop(id);
   if(viewerPlayer&&!verified.has(viewerPlayer))closeSelfie();
   for(const host of document.querySelectorAll('.app-presence[data-avatar-for]'))if(!verified.has(host.dataset.avatarFor))remove(host);
   lastSync=Date.now();schedule();
  }catch{/* Keep the presence indicator when a photo cannot be loaded. */}
  finally{busy=false;}
 }
 new MutationObserver(schedule).observe(document.documentElement,{childList:true,characterData:true,subtree:true});
 window.addEventListener('focus',()=>void sync());window.addEventListener('storage',()=>void sync(true));
 document.addEventListener('visibilitychange',()=>void sync());
 window.addEventListener('scroll',schedule,{capture:true,passive:true});window.addEventListener('resize',schedule,{passive:true});
 window.addEventListener('pagehide',()=>{pageActive=false;clear();});window.addEventListener('pageshow',()=>{pageActive=true;void sync(true);});
 setInterval(()=>void sync(),15000);void sync(true);
}
