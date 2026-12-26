import {localInput} from './rules.js?v=11';

export function turboPanel({node,api,badges,data,onChange,formatExpiry,now}){
 const root=node('section',{class:'mt-admin'});
 let model=data, editing=null, busy=false;
 const click=(label,fn,cls='mt-minor')=>{
  const b=node('button',{type:'button',class:cls},label);
  b.addEventListener('click',()=>{if(!busy)fn();});return b;
 };
 async function send(action,body,status){
  if(busy)return;busy=true;status.textContent='Duke ruajtur…';
  try{
   model=await api('rules',action,body);onChange(model);editing=null;
   render(action==='turbo_save'?'Turbo Night u programua.':action==='turbo_cancel'?'Programi u ndal. Çmimet e fituara ruhen.':'Lista u rifreskua.');
  }catch(e){status.textContent=e.message||'Ruajtja dështoi.';}
  finally{busy=false;}
 }
 function render(message=''){
  const status=node('p',{class:'mt-note',role:'status'},message);
  root.replaceChildren(node('div',{class:'mt-bar'},node('h2',{},'⚡ Turbo Night'),click('Rifresko',()=>send('turbo_list',{},status))),status);
  const ts=now();
  if(model.can_manage){
   const form=node('form',{class:'mt-config'});
   const box=node('details',{class:'mt-setup'},node('summary',{},editing?'Ndrysho programin':'+ Programo Turbo Night'),form);
   if(editing)box.open=true;
   const input=(type,value,props={})=>node('input',{type,required:'',...props,value});
   const start=input('datetime-local',editing?localInput(Date.parse(editing.starts_at)):localInput(Math.ceil((ts+300000)/60000)*60000),{name:'starts_local'});
   const length=input('number',editing?Math.round((Date.parse(editing.ends_at)-Date.parse(editing.starts_at))/60000):30,{name:'minutes',min:1,max:1439});
   const gap=input('number',editing?.gap_minutes||5,{name:'gap',min:1});
   const expiry=input('datetime-local',editing?localInput(Date.parse(editing.expires_at)):'',{name:'expires_local'});
   let custom=!!editing;
   const preview=node('p',{class:'mt-note'});
   function sync(){
    const begin=Date.parse(start.value+':00Z'),mins=Number(length.value),interval=Number(gap.value);
    if(!Number.isFinite(begin)||!Number.isFinite(mins)||mins<1||mins>1439||interval<1){preview.textContent='';return;}
    const end=new Date(begin+mins*60000);
    const limit=new Date(end);limit.setUTCHours(3,0,0,0);
    if(limit<=end)limit.setUTCDate(limit.getUTCDate()+1);
    if(!custom)expiry.value=limit.toISOString().slice(0,16);
    gap.max=String(mins);
    preview.textContent='Mbaron më '+end.toISOString().slice(0,16).replace('T',' në ')+' · Deri në '+Math.ceil(mins/interval)+' rrotullime për lojtar.';
   }
   for(const field of [start,length,gap])field.addEventListener('input',sync);
   expiry.addEventListener('input',()=>{custom=true;});sync();
   const field=(name,item)=>node('label',{},name,item);
   form.append(node('div',{class:'mt-grid'},field('Fillimi · Tiranë',start),field('Kohëzgjatja (min)',length),field('Çdo sa minuta',gap),field('Skadenca · Tiranë',expiry)),preview,node('strong',{},'Çmimet dhe sasitë'));
   const items=badges.filter(b=>b.enabled).map(b=>{
    const val=editing?(editing.prizes.find(p=>p.id===b.id)?.qty||0):(/^kavo\b/i.test(b.title)?3:0);
    return {id:b.id,title:b.title,input:input('number',val,{name:'qty',min:0,max:10000})};
   });
   const error=node('p',{role:'status',class:'mt-note'});
   form.append(node('div',{class:'mt-grid'},items.map(v=>field(v.title,v.input))),
    node('p',{class:'mt-note'},'Vendos 0 për të përjashtuar një çmim. Vetëm lojtarë të verifikuar jashtë tavolinave. Një fitore për lojtar. Çmimet hapen rastësisht në intervale të barabarta. Çmimet e padhëna mbyllen me eventin.'),error,
    node('div',{class:'mt-actions'},node('button',{class:'mt-main',type:'submit'},editing?'Ruaj ndryshimet':'Programo'),editing?click('Anulo ndryshimin',()=>{editing=null;render();}):null));
   form.addEventListener('submit',ev=>{
    ev.preventDefault();
    const prizes=items.map(b=>({id:b.id,qty:Number(b.input.value)})).filter(b=>b.qty>0);
    if(!prizes.length){error.textContent='Zgjidh të paktën një çmim aktiv.';return;}
    void send('turbo_save',{id:editing?.id||null,starts_local:start.value,minutes:Number(length.value),gap:Number(gap.value),expires_local:expiry.value,prizes},error);
   });
   root.append(box);
  }
  const list=node('div',{class:'mt-events'});
  const events=[...model.events].sort((a,b)=>{const rank=e=>!e.cancelled_at&&Date.parse(e.ends_at)>ts?0:1;return rank(a)-rank(b)||(rank(a)?-1:1)*(Date.parse(a.starts_at)-Date.parse(b.starts_at));});
  for(const e of events){
   const future=ts<Date.parse(e.starts_at),open=!e.cancelled_at&&ts<Date.parse(e.ends_at);
   const actions=node('div',{class:'mt-actions'});
   const row=node('article',{},node('strong',{},formatExpiry(e.starts_at)+' – '+formatExpiry(e.ends_at)),
    node('small',{},(e.cancelled_at?'Anuluar':open?(future?'Programuar':'Aktiv'):'Përfunduar')+' · Çdo '+e.gap_minutes+' min · Afati '+formatExpiry(e.expires_at)),
    node('span',{},e.attempts+' rrotullime'),e.prizes.map(p=>node('span',{},p.title+' × '+p.qty+' · Fituar '+p.won+' · Përdorur '+p.used)),actions);
   if(open&&model.can_manage){
    if(future)actions.append(click('Ndrysho',()=>{editing=e;render();root.querySelector('summary')?.focus();}));
    actions.append(click(future?'Anulo':'Ndalo',()=>actions.replaceChildren(
      click('Konfirmo ndalimin',()=>send('turbo_cancel',{id:e.id},status),'mt-main'),click('Kthehu',()=>render()))));
   }
   list.append(row);
  }
  root.append(list);
 }
 render();return root;
}
