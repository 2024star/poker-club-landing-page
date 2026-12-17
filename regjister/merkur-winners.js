const SYMBOLS={star:'⭐',crown:'👑',heart:'💛',sparkles:'✨',sun:'☀️',moon:'🌙',diamond:'💎',clap:'👏'};
export function createMerkurWinnersView({document:doc=document,load,getOwner,now=()=>Date.now()}){
 const make=(tag,cls,text)=>{const node=doc.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
 const element=make('section','panel player-merkur-winners');element.hidden=true;element.dataset.merkurWinners='true';element.setAttribute('aria-label','Fituesit e Rrotullo Merkurin');
 const date=new Intl.DateTimeFormat('sq-AL',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Europe/Tirane'});
 let items=[],cursor=null,busy=false,disposed=false,sequence=0,controller=null,loaded=false,expiry=null,offset=0;
 function clear(){items=[];cursor=null;loaded=false;clearTimeout(expiry);element.replaceChildren();element.hidden=true;}
 function render(){
  element.replaceChildren();element.hidden=!loaded;if(!loaded)return;
  const header=make('header','player-winners-heading');header.append(make('h2','','Fituesit e Rrotullo Merkurin'),make('p','','7 ditët e fundit'));element.append(header);
  if(!items.length)element.append(make('p','player-shift-points-empty','Ende nuk ka fitues në 7 ditët e fundit.'));
  else{
   const list=make('ul','player-winners-list');
   for(const item of items){const row=make('li','player-winners-row'),icon=make('span','player-winners-icon',SYMBOLS[item.symbol]||'✨'),info=make('div','player-winners-info'),time=make('time','',date.format(new Date(item.spun_at)));icon.setAttribute('aria-hidden','true');info.append(make('strong','',item.alias),make('span','',item.title));time.dateTime=item.spun_at;row.append(icon,info,time);list.append(row);}element.append(list);
  }
  if(cursor){const more=make('button','button outline player-shift-points-more',busy?'Duke ngarkuar…':'Shfaq më shumë');more.type='button';more.disabled=busy;more.addEventListener('click',()=>void refresh(true));element.append(more);}
 }
 function scheduleExpiry(){clearTimeout(expiry);const dates=items.map(item=>Date.parse(item.spun_at)+168*3600000).filter(time=>time>now()+offset);if(dates.length)expiry=setTimeout(()=>void invalidate(),Math.min(2147483647,Math.max(1,Math.min(...dates)-now()-offset+20)));}
 async function refresh(more=false){
  if(disposed||busy)return;const owner=getOwner();if(!owner){clear();return;}const requestedCursor=more?cursor:null;if(more&&!requestedCursor)return;
  const ticket=++sequence;controller=new AbortController();busy=true;if(more)render();
  try{const data=await load({cursor:requestedCursor,signal:controller.signal});if(disposed||ticket!==sequence)return;if(getOwner()!==owner){clear();return;}
   if(data.server_time)offset=Date.parse(data.server_time)-now();const cutoff=now()+offset-168*3600000;
   items=[...new Map([...(more?items:[]),...(data.items||[])].filter(item=>Date.parse(item.spun_at)>=cutoff).map(item=>[item.id,item])).values()];cursor=data.next_cursor||null;loaded=true;scheduleExpiry();
  }catch{if(!disposed&&ticket===sequence)clear();}finally{if(!disposed&&ticket===sequence){busy=false;controller=null;render();}}
 }
 function suspend(){sequence++;controller?.abort();controller=null;busy=false;clear();}
 function invalidate(){suspend();return refresh();}
 return {element,refresh,invalidate,suspend,dispose(){disposed=true;suspend();element.remove();}};
}

export function mountMerkurWinners({window:win=window,document:doc=document,fetch:request=fetch,setInterval:repeat=setInterval,clearInterval:stop=clearInterval}={}){
 const config=win.APC_CONFIG;let view=null,grid=null,owner='',queued=false;
 const session=()=>{try{const s=JSON.parse(win.localStorage.getItem('apc.portal.auth.v1')||'null');return s?.user?.id&&s.access_token&&s.expires_at>Date.now()/1000+15?s:null;}catch{return null;}};
 function destroy(){view?.dispose();view=null;grid=null;owner='';}
 async function load({cursor,signal}){
  const current=session(),actor=owner,requestedView=view;if(!current||current.user.id!==actor)throw Error('Identifikohu përsëri.');
  const timer=setTimeout(()=>{if(view===requestedView&&owner===actor)requestedView?.suspend();},10000);
  try{const response=await request(config.supabaseUrl+'/rest/v1/rpc/apc_merkur_recent_winners',{method:'POST',cache:'no-store',signal,headers:{apikey:config.supabasePublicKey,Authorization:'Bearer '+current.access_token,'Content-Type':'application/json'},body:JSON.stringify({p_cursor:cursor,p_limit:30})});const result=await response.json();if(!response.ok||owner!==actor||session()?.user.id!==actor)throw Error('Fituesit nuk u ngarkuan.');return result;}finally{clearTimeout(timer);}
 }
 function reconcile(){
  const actor=session()?.user.id||'',next=doc.querySelector('#root .tables-grid');if(!actor||!next){destroy();return;}
  if(actor!==owner||next!==grid){destroy();owner=actor;grid=next;view=createMerkurWinnersView({document:doc,load,getOwner:()=>session()?.user.id||''});if(doc.visibilityState!=='hidden')void view.refresh();}
  const anchor=grid.nextElementSibling?.hasAttribute('data-player-shift-points')?grid.nextElementSibling:grid;if(view.element.previousElementSibling!==anchor)anchor.after(view.element);
 }
 const schedule=()=>{if(queued)return;queued=true;queueMicrotask(()=>{queued=false;reconcile();});};const observer=new win.MutationObserver(schedule);observer.observe(doc.getElementById('root')||doc.documentElement,{childList:true,subtree:true});
 const update=()=>{reconcile();if(doc.visibilityState!=='hidden')void view?.invalidate();};const visibility=()=>{if(doc.visibilityState==='hidden')view?.suspend();else update();};
 for(const name of ['apc-points-changed','focus','storage','pageshow'])win.addEventListener(name,update);win.addEventListener('pagehide',destroy);doc.addEventListener('visibilitychange',visibility);
 const interval=repeat(()=>{reconcile();if(doc.visibilityState!=='hidden')void view?.refresh();},15000);reconcile();
 return {dispose(){observer.disconnect();stop(interval);for(const name of ['apc-points-changed','focus','storage','pageshow'])win.removeEventListener(name,update);win.removeEventListener('pagehide',destroy);doc.removeEventListener('visibilitychange',visibility);destroy();}};
}
if(typeof window!=='undefined'&&location.pathname.startsWith('/regjister/'))mountMerkurWinners();
