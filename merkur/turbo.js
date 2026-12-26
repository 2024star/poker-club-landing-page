import {localInput} from './rules.js?v=11';

export function turboPanel({node,api,badges,data,onChange,formatExpiry,now}){
 const root=node('section',{class:'mt-admin'});
 let model=data, editing=null, busy=false;
 const addDays=(local,count)=>{
  const value=new Date(local+':00Z');
  value.setUTCDate(value.getUTCDate()+count);
  return value.toISOString().slice(0,16);
 };
 const labelDate=local=>local.slice(0,10).split('-').reverse().join('.');
 const click=(label,fn,cls='mt-minor')=>{
  const b=node('button',{type:'button',class:cls},label);
  b.addEventListener('click',()=>{if(!busy)fn();});return b;
 };
 async function send(action,body,status){
  if(busy)return;busy=true;status.textContent='Duke ruajtur…';
  try{
   model=await api('rules',action,body);onChange(model);editing=null;
   render(action==='turbo_save'?(body.nights>1?'U programuan '+body.nights+' net nga '+labelDate(body.starts_local)+' deri më '+labelDate(addDays(body.starts_local,body.nights-1))+'.':'Turbo Night u programua.'):action==='turbo_cancel'?'Programi u ndal. Çmimet e fituara ruhen.':'Lista u rifreskua.');
  }catch(e){status.textContent=e.message||'Ruajtja dështoi.';}
  finally{busy=false;}
 }
 function render(message=''){
  const status=node('p',{class:'mt-note',role:'status'},message);
  root.replaceChildren(node('div',{class:'mt-bar'},node('h2',{},'⚡ Turbo Night'),click('Rifresko',()=>send('turbo_list',{},status))),status);
  const ts=now();
  if(model.can_manage){
   const form=node('form',{class:'mt-config'});
   const box=node('details',{class:'mt-setup'},node('summary',{},editing?.copy?'Përsërit nga nesër':editing?.remaining?'Ndrysho nga kjo natë':editing?'Ndrysho programin':'+ Programo Turbo Night'),form);
   if(editing)box.open=true;
   const input=(type,value,props={})=>node('input',{type,required:'',...props,value});
   const start=input('datetime-local',editing?(editing.copyStart||localInput(Date.parse(editing.starts_at))):localInput(Math.ceil((ts+300000)/60000)*60000),{name:'starts_local'});
   const nights=input('number',editing?.count||1,{name:'nights',min:1,max:366,step:1,inputmode:'numeric'});
   const length=input('number',editing?Math.round((Date.parse(editing.ends_at)-Date.parse(editing.starts_at))/60000):30,{name:'minutes',min:1,max:1439});
   const gap=input('number',editing?.gap_minutes||5,{name:'gap',min:1});
   const expiry=input('datetime-local',editing?(editing.copyExpiry||localInput(Date.parse(editing.expires_at))):'',{name:'expires_local'});
   let custom=!!editing;
   const preview=node('p',{class:'mt-note','aria-live':'polite'});
   const totals=node('p',{class:'mt-note','aria-live':'polite'});
   function sync(){
    const count=Number(nights.value),begin=Date.parse(start.value+':00Z'),mins=Number(length.value),interval=Number(gap.value);
    if(!Number.isFinite(begin)||!Number.isFinite(mins)||mins<1||mins>1439||interval<1){preview.textContent='';return;}
    const end=new Date(begin+mins*60000);
    const limit=new Date(end);limit.setUTCHours(3,0,0,0);
    if(limit<=end)limit.setUTCDate(limit.getUTCDate()+1);
    if(!custom)expiry.value=limit.toISOString().slice(0,16);
    gap.max=String(mins);
    totals.textContent='';
    if(!Number.isInteger(count)||count<1||count>366){preview.textContent='Vendos nga 1 deri në 366 net.';return;}
    const last=addDays(start.value,count-1);
    const dateRange=count===1?labelDate(start.value):labelDate(start.value)+' – '+labelDate(last)+' · '+count+' net radhazi';
    preview.textContent=dateRange+' · '+start.value.slice(11,16)+'–'+end.toISOString().slice(11,16)+' · Deri në '+Math.ceil(mins/interval)+' rrotullime për lojtar çdo natë.';
    const qty=items.reduce((sum,x)=>sum+Number(x.input.value),0);
    if(qty>0)totals.textContent=qty+' çmime për natë × '+count+' = '+(qty*count)+' çmime gjithsej.';
   }
   let priorDate=start.value.slice(0,10);
   start.addEventListener('input',()=>{
    if(!start.value)return;
    const nextDate=start.value.slice(0,10);
    if(custom&&expiry.value&&priorDate&&nextDate!==priorDate){
     const days=Math.round((Date.parse(nextDate)-Date.parse(priorDate))/86400000);
     expiry.value=addDays(expiry.value,days);
    }
    priorDate=nextDate;
   });
   for(const field of [start,length,gap,nights])field.addEventListener('input',sync);
   expiry.addEventListener('input',()=>{custom=true;});
   const field=(name,item)=>node('label',{},name,item);
   form.append(node('div',{class:'mt-grid'},field('Fillimi · Tiranë',start),field('Numri i netëve',nights),field('Kohëzgjatja (min)',length),field('Çdo sa minuta',gap),field('Skadenca e natës së parë',expiry)),preview,node('p',{class:'mt-note'},'Nata e parë përfshihet. Orari dhe skadenca përsëriten çdo natë sipas orës së Tiranës.'),node('strong',{},'Çmimet për çdo natë'));
   const items=badges.filter(b=>b.enabled).map(b=>{
    const val=editing?(editing.prizes.find(p=>p.id===b.id)?.qty||0):(/^kavo\b/i.test(b.title)?3:0);
    return {id:b.id,title:b.title,input:input('number',val,{name:'qty',min:0,max:10000})};
   });
   for(const item of items)item.input.addEventListener('input',sync);
   sync();
   const error=node('p',{role:'status',class:'mt-note'});
   form.append(node('div',{class:'mt-grid'},items.map(v=>field(v.title,v.input))),totals,
    node('p',{class:'mt-note'},'Vendos 0 për të përjashtuar një çmim. Vetëm lojtarë të verifikuar jashtë tavolinave. Një fitore për lojtar çdo natë. Çmimet hapen rastësisht në intervale të barabarta. Çmimet e padhëna mbyllen me eventin.'),error,
    node('div',{class:'mt-actions'},node('button',{class:'mt-main',type:'submit'},editing&&!editing.copy?'Ruaj ndryshimet':'Programo'),editing?click('Anulo ndryshimin',()=>{editing=null;render();}):null));
   form.addEventListener('submit',ev=>{
    ev.preventDefault();
    const prizes=items.map(b=>({id:b.id,qty:Number(b.input.value)})).filter(b=>b.qty>0);
    if(!prizes.length){error.textContent='Zgjidh të paktën një çmim aktiv.';return;}
    if(!Number.isInteger(Number(nights.value))||Number(nights.value)<1||Number(nights.value)>366){error.textContent='Numri i netëve duhet të jetë nga 1 deri në 366.';return;}
    void send('turbo_save',{id:editing?.id||null,scope:editing?.remaining?'remaining':'single',nights:Number(nights.value),starts_local:start.value,minutes:Number(length.value),gap:Number(gap.value),expires_local:expiry.value,prizes},error);
   });
   root.append(box);
  }
  const list=node('div',{class:'mt-events'});
  const events=[...model.events].sort((a,b)=>{const rank=e=>!e.cancelled_at&&Date.parse(e.ends_at)>ts?0:1;return rank(a)-rank(b)||(rank(a)?-1:1)*(Date.parse(a.starts_at)-Date.parse(b.starts_at));});
  const recent=events.find(e=>!e.cancelled_at&&Date.parse(e.starts_at)<=ts);
  const edit=e=>{editing=e;render();root.querySelector('summary')?.focus();};
  for(const e of events){
   const future=ts<Date.parse(e.starts_at),open=!e.cancelled_at&&ts<Date.parse(e.ends_at);
   const actions=node('div',{class:'mt-actions'});
   const row=node('article',{},node('strong',{},formatExpiry(e.starts_at)+' – '+formatExpiry(e.ends_at)),
    node('small',{},(e.cancelled_at?'Anuluar':open?(future?'Programuar':'Aktiv'):'Përfunduar')+' · Çdo '+e.gap_minutes+' min · Afati '+formatExpiry(e.expires_at)),
    e.series_id?node('small',{},'Nata '+e.series_night+' nga '+e.series_length):null,
    node('span',{},e.attempts+' rrotullime'),e.prizes.map(p=>node('span',{},p.title+' × '+p.qty+' · Fituar '+p.won+' · Përdorur '+p.used)),actions);
   if(model.can_manage&&recent===e){
    actions.append(click('Përsërit nga nesër',()=>{
     const local=localInput(Date.parse(e.starts_at)),exp=localInput(Date.parse(e.expires_at));
     const days=Math.round((Date.parse(localInput(ts).slice(0,10))-Date.parse(local.slice(0,10)))/86400000)+1;
     edit({...e,id:null,copy:true,starts_at:e.starts_at,copyStart:addDays(local,days),copyExpiry:addDays(exp,days)});
    }));
   }
   if(open&&model.can_manage){
    const cancel=(scope,legend)=>actions.replaceChildren(
     click(legend,()=>send('turbo_cancel',{id:e.id,scope},status),'mt-main'),click('Kthehu',()=>render()));
    if(future)actions.append(click(e.series_id?'Ndrysho natën':'Ndrysho',()=>edit(e)));
    actions.append(click(future?'Anulo natën':'Ndalo',()=>cancel('single','Konfirmo ndalimin')));
    if(future&&e.series_id&&e.series_night<e.series_length){
     const rest=events.filter(x=>x.series_id===e.series_id&&!x.cancelled_at&&x.series_night>=e.series_night);
     if(rest.length>1){
      if(rest.length===e.series_length-e.series_night+1)actions.append(click('Ndrysho nga kjo natë',()=>edit({...e,remaining:true,count:rest.length})));
      actions.append(click('Anulo nga kjo natë',()=>cancel('remaining','Anulo '+rest.length+' net')));
     }
    }
   }
   list.append(row);
  }
  root.append(list);
 }
 render();return root;
}
