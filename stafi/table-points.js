export const POINT_DELTAS=[1,2,3,4,7,10,25,-10,-50,-100];
export function findSeatedEntry(row,snapshot){
 const heading=row.querySelector('.seated-player-alias');if(!heading)return null;
 const alias=[...heading.childNodes].filter(n=>n.nodeType===3).map(n=>n.data).join('').trim();
 const matches=(snapshot?.queue||[]).filter(e=>e.status==='seated'&&e.alias===alias);
 return matches.length===1?matches[0]:null;
}
export function canAdjustPoints(entry,snapshot){
 if(!entry||entry.status!=='seated'||entry.verified!==true||entry.phone_verified!==true)return false;
 return snapshot?.players?.some(p=>p.id===entry.player_id&&p.verified===true&&p.phone_verified===true)===true;
}
function autoPointsLabel(value){
 return 'Kjo ulje · '+value+' pikë automatike. Pas orës së 2-të dhe të 3-të shtohet nga 1 pikë. Nga ora e katërt shtohen 2 pikë për çdo orë të plotë.';
}
export function createPointsPicker({document:doc=document,entry,player,pending=null,submit,remember=()=>{},done=()=>{}}){
 const make=(tag,cls,text)=>{const e=doc.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
 const dialog=make('dialog','staff-points-dialog');dialog.setAttribute('aria-labelledby','staff-points-title');
 const header=make('header'),heading=make('div'),title=make('h2','',entry.alias||player?.alias||player?.full_name||'Pikë');title.id='staff-points-title';heading.append(title);
 if(player?.full_name&&player.full_name!==entry.alias)heading.append(make('small','',player.full_name));
 if(player?.points!==null&&player?.points!==undefined)heading.append(make('p','staff-points-balance',new Intl.NumberFormat('sq-AL',{maximumFractionDigits:2}).format(player.points)+' pikë'));
 if(Number.isInteger(entry.auto_seat_points)){
  const auto=make('small','staff-points-auto',autoPointsLabel(entry.auto_seat_points));
  auto.setAttribute('aria-live','polite');heading.append(auto);
 }
 const close=make('button','staff-points-close','×');close.type='button';close.setAttribute('aria-label','Mbyll pikët');close.addEventListener('click',()=>dialog.close());header.append(heading,close);dialog.append(header);
 const notice=make('p','staff-points-status');notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');
 const plus=make('div','staff-points-presets staff-points-plus'),minus=make('div','staff-points-presets staff-points-minus');
 let busy=false;const buttons=[];
 function paint(){for(const button of buttons)button.disabled=busy||!!pending;retry.hidden=!pending;retry.disabled=busy;retry.textContent=pending?'Provo përsëri '+(pending.delta>0?'+':'−')+Math.abs(pending.delta):'';}
 async function send(delta){
  if(busy)return;busy=true;notice.textContent='';
  if(!pending){pending={entry_id:entry.id,player_id:entry.player_id,alias:entry.alias,full_name:player?.full_name||'',delta,request_id:crypto.randomUUID()};remember(pending);}
  paint();
  try{const response=await submit(pending);remember(null);pending=null;dialog.close();done(response,entry);}
  catch(error){notice.textContent=error.message||'Nuk u regjistrua. Provo përsëri.';if(error.definitive){remember(null);pending=null;}}
  finally{busy=false;paint();}
 }
 for(const delta of POINT_DELTAS){const button=make('button','staff-points-preset',(delta>0?'+':'−')+Math.abs(delta));button.type='button';button.dataset.delta=String(delta);button.addEventListener('click',()=>void send(delta));buttons.push(button);(delta>0?plus:minus).append(button);}
 const retry=make('button','staff-points-retry');retry.type='button';retry.addEventListener('click',()=>{if(pending)void send(pending.delta);});
 dialog.append(plus,minus,notice,retry);paint();return dialog;
}
if(typeof window!=='undefined'&&location.pathname.startsWith('/stafi/')){
 const config=window.APC_CONFIG;let snapshot=null,owner='',dialog=null,syncing=false,queued=false,lastSync=0;
 const session=()=>{try{const s=JSON.parse(localStorage.getItem('apc.staff.auth.v1')||'null');return s?.user?.id&&s.access_token&&s.expires_at>Date.now()/1000+15?s:null;}catch{return null;}};
 const pendingKey=actor=>'apc.staff.points.pending.v1.'+actor;
 function readPending(){try{const value=JSON.parse(localStorage.getItem(pendingKey(owner))||'null');return value&&POINT_DELTAS.includes(value.delta)&&value.entry_id&&value.request_id?value:null;}catch{return null;}}
 function remember(value){try{if(value)localStorage.setItem(pendingKey(owner),JSON.stringify(value));else localStorage.removeItem(pendingKey(owner));}catch{}}
 function close(){dialog?.close();dialog?.remove();dialog=null;}
 function clear(){close();document.querySelector('.staff-points-toast')?.remove();snapshot=null;document.querySelectorAll('[data-staff-points]').forEach(b=>b.remove());}
 async function request(name,payload){
  const s=session(),actor=owner;if(!s||s.user.id!==actor)throw Error('Identifikohu përsëri.');
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),20000);
  try{
   const response=await fetch(config.supabaseUrl+'/rest/v1/rpc/'+name,{method:'POST',cache:'no-store',signal:controller.signal,headers:{apikey:config.supabasePublicKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify(payload)});
   const result=await response.json();if(session()?.user.id!==actor||owner!==actor)throw Error('Llogaria ka ndryshuar.');
   if(!response.ok){const error=Error(result?.message||'Nuk u regjistrua. Provo përsëri.');error.definitive=response.status===400&&result?.code==='P0001';throw error;}return result;
  }finally{clearTimeout(timeout);}
 }
 function toast(text){document.querySelector('.staff-points-toast')?.remove();const e=document.createElement('div');e.className='staff-points-toast';e.setAttribute('role','status');e.textContent=text;document.body.append(e);setTimeout(()=>e.remove(),3500);}
 function open(entry){
  if(!session()||!canAdjustPoints(entry,snapshot))return;
  close();let saved=readPending();
  if(saved){
   const original=snapshot?.players?.find(p=>p.id===saved.player_id);
   if(!original?.verified||!original.phone_verified){remember(null);saved=null;}
   else entry={id:saved.entry_id,player_id:saved.player_id,alias:saved.alias};
  }
  const player=snapshot?.players?.find(p=>p.id===entry.player_id)||{full_name:saved?.full_name||''};
  dialog=createPointsPicker({entry,player,pending:saved,remember,submit:async value=>{
   if(!snapshot?.players?.some(p=>p.id===value.player_id&&p.verified===true&&p.phone_verified===true)){
    remember(null);close();throw Error('Lojtari duhet të verifikohet përpara se të marrë pikë.');
   }
   if(!navigator.onLine)throw Error('Lidhu me internet dhe provo përsëri.');
   return request('apc_staff_adjust_points',{p_entry_id:value.entry_id,p_delta:value.delta,p_request_id:value.request_id});
  },done:(result,selected)=>{if(player)player.points=result.points;window.dispatchEvent(new Event('apc-points-changed'));toast((result.delta>0?'+':'−')+Math.abs(result.delta)+' pikë · '+selected.alias);void sync(true);}});
  const opened=dialog;opened.dataset.pointsOwner=entry.player_id;opened.dataset.pointsEntry=entry.id;opened.addEventListener('close',()=>{opened.remove();if(dialog===opened)dialog=null;},{once:true});document.body.append(opened);opened.showModal();
 }
 function paint(){
  if(!session()||session().user.id!==owner){clear();return;}
  if(dialog&&!snapshot?.players?.some(p=>p.id===dialog.dataset.pointsOwner&&p.verified===true&&p.phone_verified===true))close();
  if(dialog){
   const points=dialog.querySelector('.staff-points-auto');
   const entry=snapshot?.queue?.find(e=>e.id===dialog.dataset.pointsEntry&&e.player_id===dialog.dataset.pointsOwner);
   if(points&&Number.isInteger(entry?.auto_seat_points)){
    const label=autoPointsLabel(entry.auto_seat_points);
    if(points.textContent!==label)points.textContent=label;
    const balance=dialog.querySelector('.staff-points-balance'),player=snapshot.players.find(p=>p.id===entry.player_id);
    if(balance&&player?.points!=null){
     const total=new Intl.NumberFormat('sq-AL',{maximumFractionDigits:2}).format(player.points)+' pikë';
     if(balance.textContent!==total)balance.textContent=total;
    }
   }
  }
  for(const row of document.querySelectorAll('.seated-entry')){
   const actions=row.querySelector('.seated-actions');if(!actions)continue;
   const entry=findSeatedEntry(row,snapshot);let button=actions.querySelector('[data-staff-points]');
   if(!canAdjustPoints(entry,snapshot)){button?.remove();continue;}
   if(!button){button=document.createElement('button');button.type='button';button.className='mini-button action-info staff-points-open';button.dataset.staffPoints='true';button.textContent='Pikë ±';button.addEventListener('click',()=>{const latest=findSeatedEntry(row,snapshot);if(latest)open(latest);});actions.prepend(button);}
   const active=!!snapshot.my_membership&&!!snapshot.shift&&(snapshot.role!=='floor'||!!snapshot.my_membership.operator_code);button.disabled=!active;
   const label='Pikë për '+entry.alias;if(button.getAttribute('aria-label')!==label)button.setAttribute('aria-label',label);
  }
 }
 function schedule(){if(queued)return;queued=true;queueMicrotask(()=>{queued=false;paint();});}
 async function sync(force=false){
  const actor=session()?.user.id||'';if(actor!==owner){clear();owner=actor;lastSync=0;}
  if(!owner||syncing||document.visibilityState==='hidden')return;
  if(!force&&Date.now()-lastSync<10000){schedule();return;}
  syncing=true;try{const data=await request('apc_staff_snapshot',{});snapshot=data;lastSync=Date.now();schedule();}catch{}finally{syncing=false;}
 }
 new MutationObserver(schedule).observe(document.getElementById('root')||document.documentElement,{childList:true,characterData:true,subtree:true});
 window.addEventListener('apc-points-changed',()=>void sync(true));window.addEventListener('focus',()=>void sync());window.addEventListener('storage',()=>void sync(true));window.addEventListener('pagehide',clear);
 document.addEventListener('visibilitychange',()=>void sync());setInterval(()=>void sync(),10000);void sync(true);
}
