import {createHistoryList,createShiftPointsView} from './shift-points.js?v=5';
const SYMBOLS={star:'⭐',crown:'👑',heart:'💛',sparkles:'✨',sun:'☀️',moon:'🌙',diamond:'💎',clap:'👏'};
export function createMerkurWinnersView({document:doc=document,load,getOwner,now=()=>Date.now(),scores=false}){
 const make=(tag,cls,text)=>{const node=doc.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
 const title=scores?'Fituesit e Gjej rezultatin':'Fituesit e Rrotullo Merkurin';
 const timeKey=scores?'issued_at':'spun_at';
 const element=make('section','panel player-merkur-winners');
 element.hidden=true;element.setAttribute(scores?'data-score-winners':'data-merkur-winners','true');element.setAttribute('aria-label',title);
 const date=new Intl.DateTimeFormat('sq-AL',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Europe/Tirane'});
 function render(items){
  const header=make('header','player-winners-heading');
  header.append(make('h2','',title),make('p','','7 ditët e fundit'));element.append(header);
  if(!items.length){element.append(make('p','player-shift-points-empty','Ende nuk ka fitues në 7 ditët e fundit.'));return;}
  const list=make('ul','player-winners-list');
  for(const item of items){
   const row=make('li','player-winners-row');
   const icon=make('span','player-winners-icon',scores?'⚽':SYMBOLS[item.symbol]||'✨');
   const info=make('div','player-winners-info'),time=make('time','',date.format(new Date(item[timeKey])));
   icon.setAttribute('aria-hidden','true');
   const prize=scores?'1 kavo · 3/3 · Raundi '+item.round_id:item.title;
   info.append(make('strong','',item.alias),make('span','',prize));
   time.dateTime=item[timeKey];row.append(icon,info,time);list.append(row);
  }
  element.append(list);
 }
 return createHistoryList({doc,element,load,getOwner,now,render,timeKey,duration:168*3600000});
}

// One observer owns all three positions, independent of response order and table redraws.
export function mountMerkurWinners({window:win=window,document:doc=document,fetch:request=fetch,setInterval:repeat=setInterval,clearInterval:stop=clearInterval}={}){
 const config=win.APC_CONFIG;
 let grid=null,owner='',queued=false,disposed=false,views=[];
 const session=()=>{try{const s=JSON.parse(win.localStorage.getItem('apc.portal.auth.v1')||'null');return s?.user?.id&&s.access_token&&s.expires_at>Date.now()/1000+15?s:null;}catch{return null;}};
 function destroy(){for(const view of views)view.dispose();views=[];grid=null;owner='';}
 function options(endpoint,points=false){
  const actor=owner,anchor=grid;
  const getOwner=()=>session()?.user.id===actor&&anchor===grid&&(!points||anchor.dataset.pointsOwner===actor)?actor:'';
  async function load({cursor,limit,signal}){
   const current=session();if(!current||!getOwner())throw Error('Identifikohu përsëri.');
   const control=new AbortController(),abort=()=>control.abort();
   signal.addEventListener('abort',abort,{once:true});
   const timer=setTimeout(abort,10000);
   try{
    const response=await request(config.supabaseUrl+'/rest/v1/rpc/'+endpoint,{
     method:'POST',cache:'no-store',signal:control.signal,
     headers:{apikey:config.supabasePublicKey,Authorization:'Bearer '+current.access_token,'Content-Type':'application/json'},
     body:JSON.stringify({p_cursor:cursor,p_limit:limit})
    });
    if(!response.ok||!getOwner())throw Error('Historiku nuk u ngarkua.');
    return await response.json();
   }finally{clearTimeout(timer);signal.removeEventListener('abort',abort);}
  }
  return {document:doc,load,getOwner};
 }
 function reconcile(){
  if(disposed)return;
  const actor=session()?.user.id||'',next=doc.querySelector('#root .tables-grid');
  if(!actor||!next){destroy();return;}
  const added=[];
  if(actor!==owner||next!==grid){
   destroy();owner=actor;grid=next;
   views.push(createMerkurWinnersView(options('apc_merkur_recent_winners')),
    createMerkurWinnersView({...options('apc_gr_recent_winners'),scores:true}));
   added.push(...views);
  }
  if(grid.dataset.pointsOwner===owner){
   if(views.length===2){
    const points=createShiftPointsView(options('apc_player_recent_points',true));
    views.push(points);added.push(points);
   }
  }else if(views.length===3)views.pop().dispose();
  let anchor=grid;
  for(const view of views){
   if(view.element.previousElementSibling!==anchor)anchor.after(view.element);
   anchor=view.element;
  }
  if(doc.visibilityState!=='hidden')for(const view of added)void view.refresh();
 }
 const schedule=()=>{if(queued||disposed)return;queued=true;queueMicrotask(()=>{queued=false;reconcile();});};
 const observer=new win.MutationObserver(schedule);
 observer.observe(doc.getElementById('root')||doc.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['data-points-owner']});
 const update=()=>{reconcile();if(doc.visibilityState!=='hidden')for(const view of views)void view.refresh();};
 const visibility=()=>{if(doc.visibilityState==='hidden'){for(const view of views)view.suspend();}else update();};
 for(const name of ['apc-points-changed','focus','storage','pageshow'])win.addEventListener(name,update);
 win.addEventListener('pagehide',destroy);doc.addEventListener('visibilitychange',visibility);
 const interval=repeat(update,15000);reconcile();
 return {dispose(){disposed=true;observer.disconnect();stop(interval);for(const name of ['apc-points-changed','focus','storage','pageshow'])win.removeEventListener(name,update);win.removeEventListener('pagehide',destroy);doc.removeEventListener('visibilitychange',visibility);destroy();}};
}
if(typeof window!=='undefined'&&location.pathname.startsWith('/regjister/'))mountMerkurWinners();
