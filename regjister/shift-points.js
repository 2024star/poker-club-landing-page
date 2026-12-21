export function createShiftPointsView({document:doc=document,load,getOwner,now=()=>Date.now(),setTimeout:later=setTimeout,clearTimeout:cancel=clearTimeout}){
 const make=(tag,cls,text)=>{const node=doc.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
 const element=make('section','panel player-shift-points');element.hidden=true;element.dataset.playerShiftPoints='true';element.setAttribute('aria-label','Pikët e lojtarëve të verifikuar në 24 orët e fundit');
 const date=new Intl.DateTimeFormat('sq-AL',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Europe/Tirane'});
 const number=new Intl.NumberFormat('sq-AL',{maximumFractionDigits:2}),day=24*3600000;
 let items=[],cursor=null,busy=false,disposed=false,sequence=0,controller=null,loaded=false,expiry=null,offset=0;
 function clear(){items=[];cursor=null;loaded=false;cancel(expiry);expiry=null;element.replaceChildren();element.hidden=true;}
 function prune(){
  const stamp=now()+offset;
  items=items.filter(item=>Number.isFinite(Number(item.amount))&&typeof item.alias==='string'&&Date.parse(item.created_at)>=stamp-day&&Date.parse(item.created_at)<=stamp);
 }
 function render(){
  element.replaceChildren();element.hidden=!loaded;if(!loaded)return;
  const heading=make('header','player-shift-points-heading'),title=make('div','player-shift-points-title');
  title.append(make('h2','','Pikët e lojtarëve të verifikuar'),make('p','player-shift-points-period','24 orët e fundit'));heading.append(title);element.append(heading);
  if(!items.length)element.append(make('p','player-shift-points-empty','Ende nuk ka lëvizje pikësh në 24 orët e fundit.'));
  else{
   const list=make('ul','player-shift-points-list');
   for(const item of items){
    const row=make('li','player-shift-points-row'),info=make('div','player-shift-points-info'),value=make('div','player-shift-points-value');
    info.append(make('strong','player-shift-points-nickname',item.alias),make('span','',item.note||'Ndryshim pikësh'));if(item.table_name)info.append(make('small','',item.table_name));
    const amount=Number(item.amount),formatted=(amount>0?'+':amount<0?'−':'')+number.format(Math.abs(amount));
    value.append(make('strong',amount<0?'negative':amount>0?'positive':'',formatted+' pikë'));
    const time=make('time','',date.format(new Date(item.created_at)));time.dateTime=item.created_at;value.append(time);row.append(info,value);list.append(row);
   }element.append(list);
  }
  if(cursor){const more=make('button','button outline player-shift-points-more',busy?'Duke ngarkuar…':'Shfaq më shumë');more.type='button';more.disabled=busy;more.addEventListener('click',()=>void refresh(true));element.append(more);}
 }
 function scheduleExpiry(){
  cancel(expiry);expiry=null;const next=Math.min(...items.map(item=>Date.parse(item.created_at)+day+1));
  if(Number.isFinite(next))expiry=later(()=>{prune();render();scheduleExpiry();},Math.min(2147483647,Math.max(1,next-now()-offset)));
 }
 async function refresh(more=false){
  if(disposed||busy)return;const owner=getOwner();if(!owner){clear();return;}const requestedCursor=more?cursor:null;if(more&&!requestedCursor)return;
  const ticket=++sequence;controller=new AbortController();busy=true;if(more)render();
  try{
   const data=await load({cursor:requestedCursor,signal:controller.signal});
   if(disposed||ticket!==sequence)return;if(getOwner()!==owner){clear();return;}
   if(!data||!Array.isArray(data.items)||!Number.isFinite(Date.parse(data.server_time))){clear();return;}
   offset=Date.parse(data.server_time)-now();
   items=[...new Map([...(more?items:[]),...data.items].map(item=>[item.id,item])).values()];prune();cursor=data.next_cursor||null;loaded=true;scheduleExpiry();
  }catch{if(!disposed&&ticket===sequence)clear();}
  finally{if(!disposed&&ticket===sequence){busy=false;controller=null;render();}}
 }
 function suspend(){sequence++;controller?.abort();controller=null;busy=false;clear();}
 return {element,refresh,invalidate(){suspend();return refresh();},suspend,dispose(){disposed=true;suspend();element.remove();}};
}

export function mountShiftPoints({window:win=window,document:doc=document,fetch:request=fetch,setInterval:repeat=setInterval,clearInterval:stop=clearInterval}={}){
 const config=win.APC_CONFIG,key='apc.portal.auth.v1';let view=null,anchor=null,owner='',queued=false;
 const session=()=>{try{const s=JSON.parse(win.localStorage.getItem(key)||'null');return s?.user?.id&&s.access_token&&s.expires_at>Date.now()/1000+15?s:null;}catch{return null;}};
 function destroy(){view?.dispose();view=null;anchor=null;owner='';}
 async function load({cursor,signal}){
  const current=session(),actor=owner;if(!current||current.user.id!==actor)throw Error('Identifikohu përsëri.');
  const requestedView=view,timer=setTimeout(()=>{if(view===requestedView&&owner===actor)requestedView?.suspend();},10000);
  try{
   const response=await request(config.supabaseUrl+'/rest/v1/rpc/apc_player_recent_points',{method:'POST',cache:'no-store',signal,headers:{apikey:config.supabasePublicKey,Authorization:'Bearer '+current.access_token,'Content-Type':'application/json'},body:JSON.stringify({p_cursor:cursor,p_limit:30})});
   const result=await response.json();if(!response.ok||session()?.user.id!==actor||owner!==actor)throw Error('Historiku nuk u ngarkua.');return result;
  }finally{clearTimeout(timer);}
 }
 function reconcile(){
  const actor=session()?.user.id||'',grid=doc.querySelector('#root .tables-grid');
  if(!actor||!grid||grid.dataset.pointsOwner!==actor){destroy();return;}
  if(actor!==owner||grid!==anchor){destroy();owner=actor;anchor=grid;view=createShiftPointsView({document:doc,load,getOwner:()=>session()?.user.id||''});grid.after(view.element);if(doc.visibilityState!=='hidden')void view.refresh();}
  else if(view.element.previousElementSibling!==grid)grid.after(view.element);
 }
 const schedule=()=>{if(queued)return;queued=true;queueMicrotask(()=>{queued=false;reconcile();});};
 const observer=new win.MutationObserver(schedule);observer.observe(doc.getElementById('root')||doc.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['data-points-owner']});
 const update=()=>{reconcile();if(doc.visibilityState!=='hidden')void view?.invalidate();};
 const visibility=()=>{if(doc.visibilityState==='hidden')view?.suspend();else update();};
 for(const name of ['apc-points-changed','focus','storage','pageshow'])win.addEventListener(name,update);
 win.addEventListener('pagehide',destroy);doc.addEventListener('visibilitychange',visibility);
 const interval=repeat(()=>{reconcile();if(doc.visibilityState!=='hidden')void view?.refresh();},15000);reconcile();
 return {dispose(){observer.disconnect();stop(interval);for(const name of ['apc-points-changed','focus','storage','pageshow'])win.removeEventListener(name,update);win.removeEventListener('pagehide',destroy);doc.removeEventListener('visibilitychange',visibility);destroy();}};
}
if(typeof window!=='undefined'&&location.pathname.startsWith('/regjister/'))mountShiftPoints();
