export function createShiftPointsView({document:doc=document,load,getOwner,now=()=>Date.now(),setTimeout:later=setTimeout,clearTimeout:cancel=clearTimeout}){
 const make=(tag,cls,text)=>{const node=doc.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
 const element=make('section','panel player-shift-points');element.hidden=true;element.dataset.playerShiftPoints='true';element.setAttribute('aria-label','Pikët e lojtarëve të verifikuar në 24 orët e fundit');
 const date=new Intl.DateTimeFormat('sq-AL',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Europe/Tirane'});
 const number=new Intl.NumberFormat('sq-AL',{maximumFractionDigits:2}),day=24*3600000;
 function render(items){
  const heading=make('header','player-shift-points-heading'),title=make('div','player-shift-points-title');
  title.append(make('h2','','Pikët e lojtarëve të verifikuar'),make('p','player-shift-points-period','24 orët e fundit'));heading.append(title);element.append(heading);
  if(!items.length)element.append(make('p','player-shift-points-empty','Ende nuk ka lëvizje pikësh në 24 orët e fundit.'));
  else{
   const list=make('ul','player-shift-points-list');
   for(const item of items){
    const row=make('li','player-shift-points-row'),info=make('div','player-shift-points-info'),value=make('div','player-shift-points-value');
    const automatic=item.source==='seat'||/^Qëndrimi në lojë · ora \d+$/.test(item.note);
    info.append(make('strong','player-shift-points-nickname',item.alias),make('span','',automatic?'auto-pike':item.note||'Ndryshim pikësh'));
    if(!automatic&&item.table_name)info.append(make('small','',item.table_name));
    const amount=Number(item.amount),formatted=(amount>0?'+':amount<0?'−':'')+number.format(Math.abs(amount));
    value.append(make('strong',amount<0?'negative':amount>0?'positive':'',formatted+' pikë'));
    const time=make('time','',date.format(new Date(item.created_at)));time.dateTime=item.created_at;value.append(time);row.append(info,value);list.append(row);
   }element.append(list);
  }
 }
 return createHistoryList({doc,element,load,getOwner,now,later,cancel,render,timeKey:'created_at',duration:day,
  valid:item=>Number.isFinite(Number(item.amount))&&typeof item.alias==='string'});
}

// Each panel has its own cursor and visible count. Refresh the expanded window without collapsing it.
export function createHistoryList({doc,element,load,getOwner,now,render,timeKey,duration,valid=()=>true,later=setTimeout,cancel=clearTimeout}){
 const step=5;
 let items=[],cursor=null,visible=step,loaded=false,disposed=false,request=null,expiry=null,offset=0;
 function clear(){
  cancel(expiry);items=[];cursor=null;loaded=false;element.replaceChildren();element.hidden=true;
 }
 function suspend(){
  request?.abort();request=null;clear();
 }
 function paint(){
  element.replaceChildren();element.hidden=false;render(items);
  if(!cursor)return;
  const more=doc.createElement('button');
  more.type='button';more.className='button outline player-shift-points-more';
  more.textContent='Shfaq më shumë';
  more.addEventListener('click',()=>void refresh(true));
  element.append(more);
 }
 function prune(rows){
  const stamp=now()+offset;
  return rows.filter(row=>{
   const time=Date.parse(row[timeKey]);
   return time>=stamp-duration&&time<=stamp&&valid(row);
  });
 }
 function scheduleExpiry(){
  cancel(expiry);
  const next=items.reduce((t,row)=>Math.min(t,Date.parse(row[timeKey])+duration+1),Infinity);
  if(Number.isFinite(next))expiry=later(()=>{
   items=prune(items);paint();scheduleExpiry();
   if(cursor&&items.length<visible)void refresh();
  },Math.max(1,next-now()-offset));
 }
 async function refresh(more=false){
  if(disposed||more&&!cursor)return;
  const owner=getOwner();if(!owner){suspend();return;}
  if(request){
   if(!more)return;
   request.abort();
  }
  const active=request=new AbortController();
  const button=more&&element.querySelector('button');
  if(button){button.disabled=true;button.textContent='Duke ngarkuar…';}
  const target=more?visible+step:visible;
  let after=more?cursor:null,remaining=more?step:target,rows=more?[...items]:[];
  try{
   do{
    const limit=Math.min(100,remaining);
    const data=await load({cursor:after,limit,signal:active.signal});
    if(active!==request||disposed)return;
    if(getOwner()!==owner){suspend();return;}
    if(!Array.isArray(data?.items)||!Number.isFinite(Date.parse(data.server_time)))throw Error('Të dhëna të pavlefshme.');
    offset=Date.parse(data.server_time)-now();
    rows.push(...data.items);after=data.next_cursor||null;remaining-=limit;
   }while(after&&remaining>0);
   const updated=prune([...new Map(rows.map(item=>[item.id,item])).values()]);
   const changed=!loaded||more||!!cursor!==!!after||JSON.stringify(updated)!==JSON.stringify(items);
   items=updated;cursor=after;visible=target;loaded=true;
   if(changed)paint();
   scheduleExpiry();
  }catch{
   if(request===active)clear();
  }finally{if(request===active)request=null;}
 }
 return {element,refresh,invalidate(){suspend();return refresh();},suspend,dispose(){disposed=true;suspend();element.remove();}};
}
