// Shared presentation. Player predictions use a separate, restricted read endpoint.
const el=(tag,cls,...items)=>{
 const node=document.createElement(tag);
 if(cls)node.className=cls;
 node.append(...items.filter(i=>i!=null));return node;
};
const text=s=>el('small','',s);
const bold=s=>el('strong','',s);
const row=(...items)=>el('div','ph-row',...items);
const chip=(label,positive=false)=>el('span',positive?'ph-chip ph-positive':'ph-chip',label);
const score=pair=>pair?pair.join('–'):'—';
const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Tirane',hourCycle:'h23',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
const date=t=>fmt.format(Date.parse(t)).replaceAll('/','.');
const labels={open:'Hapur',closed:'Mbyllur',draft:'Draft',paused:'Pauzë',final:'Përfunduar',cancelled:'Anuluar'};
function button(title,callback){
 const node=el('button','',title);node.type='button';node.addEventListener('click',callback);return node;
}
function optionList(label){
 const node=el('select');node.setAttribute('aria-label',label);return node;
}
let dispose;
export function showHistory(kind,id,host,owner,session){
 const shared=kind==='predictions';
 if((!shared&&!location.pathname.startsWith('/stafi/'))||!host.open||!owner||owner!==session()?.user.id)return;
 dispose?.();
 const friends=kind==='friends',title=friends?'Merkuri Friends':'Gjej rezultatin';
 const heading=shared?'Parashikimet':'Historiku';
 const dialog=el('dialog','ph-dialog');dialog.setAttribute('aria-label',heading+' · '+title);
 const body=el('div','ph-body'),refresh=button('Rifresko',()=>load());
 const back=button('‹',close);back.setAttribute('aria-label','Kthehu te '+title);
 const header=el('header','ph-head',back,el('div','',bold(heading),text(title)),refresh);
 dialog.append(header,body);document.body.append(dialog);dialog.showModal();
 let report=null,filter='all',search='',controller=null,closed=false;
 function valid(){
  if(!closed&&host.open&&session()?.user.id===owner)return true;
  close();return false;
 }
 function close(){
  if(closed)return;closed=true;controller?.abort();report=null;
  clearInterval(timer);window.removeEventListener('pagehide',close);
  window.removeEventListener('storage',valid);host.removeEventListener('close',close);
  document.removeEventListener('visibilitychange',valid);
  dialog.close();dialog.remove();dispose=null;
 }
 const timer=setInterval(valid,1000);
 dispose=close;
 window.addEventListener('pagehide',close);window.addEventListener('storage',valid);
 document.addEventListener('visibilitychange',valid);
 host.addEventListener('close',close);
 dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
 function render(){
  body.replaceChildren();dialog.scrollTop=0;
  if(!report.periods.length){body.append(el('p','ph-empty',friends?'Nuk ka ende promocione.':'Nuk ka ende raunde.'));return}
  const period=optionList(friends?'Zgjidh promocionin':'Zgjidh raundin në historik');
  for(const item of report.periods)period.add(new Option((friends?'Promocioni ':'Raundi ')+item.id+' · '+labels[item.status]+' · '+date(item.start).slice(0,10),item.id));
  period.value=String(report.id);
  period.onchange=()=>{id=Number(period.value);search='';filter='all';load()};
  const done=report.periods.find(p=>p.id===report.id)?.status==='final';
  const list=report.entries,stamp=Date.parse(report.now);
  const summary=el('div','ph-summary');
  function metric(n,label){summary.append(el('div','',bold(String(n)),text(label)))}
  const state=i=>friends?(i.held?'held':i.qualified?'qualified':Date.parse(i.deadline)<=stamp?'expired':'pending'):
    (i.won?'won':Object.keys(i.picks).length===3?'full':'partial');
  if(friends){
   metric(list.length,'Ftesa');metric(list.filter(i=>state(i)==='qualified').length,'Realizuar');
   metric(list.reduce((sum,i)=>sum+i.awards.length,0),'Distinktivë');
  }else{
   metric(list.length,'Lojtarë');metric(list.filter(i=>Object.keys(i.picks).length===3).length,'Të plota');
   metric(done?list.filter(i=>i.won).length:'—','Fitues');
  }
  body.append(period,summary);
  if(!friends){
   const legend=el('section','ph-card');
   for(const [i,m] of report.matches.entries())
    legend.append(row(el('span','',String(i+1)+'. '+m.home+' – '+m.away),m.score?bold(score(m.score)):text(date(m.kickoff))));
   body.append(legend);
  }
  body.append(text((friends?'Ftesat sipas kohës së krijimit':'Parashikimi i fundit i ruajtur për çdo ndeshje')+' · Ora e Tiranës'));
  const input=el('input');input.type='search';input.autocomplete='off';input.value=search;
  input.placeholder=friends?'Pseudonim ose 3 shifra':'Kërko lojtarin';
  input.setAttribute('aria-label',input.placeholder);
  const select=optionList('Filtro sipas statusit');
  const filters=friends?{all:'Të gjitha',pending:'Në pritje',qualified:'Realizuar',expired:'Skaduar',held:'Në kontroll'}:
   {all:'Të gjithë',full:'Të plota',partial:'Pjesërisht',...(done?{won:'Fituesit'}:{})};
  for(const [k,v] of Object.entries(filters))select.add(new Option(v,k));
  if(!filters[filter])filter='all';select.value=filter;
  const results=el('div','ph-results');
  function populate(){
   results.replaceChildren();
   const key=search.toLocaleLowerCase().trim();
   for(const i of list){
    if(![i.name,i.guest,i.suffix].join(' ').toLocaleLowerCase().includes(key))continue;
    if(filter!=='all'&&state(i)!==filter&&!(filter==='full'&&!friends&&Object.keys(i.picks).length===3))continue;
    const card=el('article','ph-card');
    if(friends){
     const category=state(i);
     card.append(row(bold(i.name),chip(filters[category],category==='qualified')),
      el('span','','Ftoi '+(i.guest?i.guest+' · ':'')+'••• '+i.suffix),
      text('Ftesa · '+date(i.time)),text(i.qualified?'U ul në tavolinë · '+date(i.seated||i.qualified):'Afati · '+date(i.deadline)));
     for(const [n,a] of i.awards.entries()){
      const info=a.used?'Përdorur '+date(a.used)+(a.by?' · '+a.by:''):i.held?'Në kontroll':(Date.parse(a.expires)<=stamp?'Skaduar ':'Skadon ')+date(a.expires);
      card.append(row(text('Distinktivi '+(n+1)+' · 50 kavo'),text(info)));
     }
    }else{
     const n=Object.keys(i.picks).length;
     const hits=report.matches.filter((m,k)=>m.score&&score(i.picks[k+1]?.score)===score(m.score)).length;
     card.append(row(bold(i.name+(shared&&i.mine?' · Ti':'')),chip(done?hits+'/3 të sakta':n+'/3 të ruajtura',!!i.won)));
     const grid=el('div','ph-picks');
     for(let k=1;k<=3;k++){
      const p=i.picks[k],hit=done&&p&&score(p.score)===score(report.matches[k-1].score);
      grid.append(el('div',hit?'ph-hit':'',text('Ndeshja '+k),bold(score(p?.score)+(hit?' ✓':'')),text(p?date(p.time):'Pa zgjedhur')));
     }
     card.append(grid);
     if(i.won)card.append(shared?row(chip('Fitues · 1 kavo',true)):row(chip('1 kavo',true),text(i.used?'Përdorur '+date(i.used)+(i.by?' · '+i.by:''):'Pa përdorur')));
    }
    results.append(card);
   }
   if(!results.childElementCount)results.append(el('p','ph-empty',list.length?'Nuk ka rezultate për këtë kërkim.':friends?'Nuk ka ende ftesa.':'Nuk ka ende parashikime.'));
  }
  input.oninput=()=>{search=input.value;populate()};
  select.onchange=()=>{filter=select.value;populate()};
  body.append(el('div','ph-filters',input,select),results);
  populate();
 }
 async function load(){
  if(!valid())return;
  const s=session(),cfg=window.APC_CONFIG;refresh.disabled=true;
  controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),15000);
  const endpoint=shared?'apc_gr_predictions':'apc_promo_history';
  const params=shared?{p_id:id??null}:{p_kind:kind,p_id:id??null};
  body.replaceChildren(text(shared?'Po ngarkohen parashikimet…':'Duke ngarkuar historikun…'));
  try{
   const response=await fetch(cfg.supabaseUrl+'/rest/v1/rpc/'+endpoint,{
    method:'POST',cache:'no-store',signal:controller.signal,
    headers:{apikey:cfg.supabasePublicKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},
    body:JSON.stringify(params)});
   const data=await response.json();
   if(!valid())return;
   if(!response.ok||data?.kind!==kind){
    report=null;body.replaceChildren(text(response.status===403?(shared?'Kërkohet profil i verifikuar.':'Vetëm administratori ka akses.'):'Lista nuk u ngarkua. Provo përsëri.'));return;
   }
   report=data;id=data.id;render();
  }catch{
   if(valid())body.replaceChildren(text('Lista nuk u ngarkua. Kliko Rifresko.'));
  }finally{clearTimeout(timeout);refresh.disabled=false}
 }
 load();
}
