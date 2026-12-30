import {registerPromotion,backToPromotions} from './promotions.js?v=1';
const promotionName='1 Shok = 1 Kavo';
const staff=location.pathname.startsWith('/stafi/');
const key=staff?'apc.staff.auth.v1':'apc.portal.auth.v1';
const session=()=>{
 try{
  const s=JSON.parse(localStorage.getItem(key));
  return s?.user?.id && s.access_token && s.expires_at>Date.now()/1000+10?s:null;
 }catch{return null}
};
const el=(tag,cls,...content)=>{
 const n=document.createElement(tag);
 if(cls)n.className=cls;
 n.append(...content.flat().filter(x=>x!=null));
 return n;
};
function button(label,fn,cls='mf-btn'){
 const b=el('button',cls,label);b.type='button';b.addEventListener('click',fn);return b;
}
const fmt=new Intl.DateTimeFormat('sq-AL',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Europe/Tirane'});
function date(x){
 const parts=Object.fromEntries(fmt.formatToParts(Date.parse(x)).map(p=>[p.type,p.value]));
 return parts.day+'.'+parts.month+'.'+parts.year+' · '+parts.hour+':'+parts.minute;
}
const tiny=t=>el('small','',t);
const labelOf=i=>staff?i.owner+' · '+(i.guest||'••• '+i.suffix):'••• '+i.suffix;
let current=null;
function closePanel(){
 if(!current)return;
 const {dialog,tick,poll,controller}=current;
 current=null;clearInterval(tick);clearInterval(poll);controller?.abort();dialog.close();dialog.remove();
}
function openPanel(){
 const owner=session()?.user.id;
 if(!owner)return;
 closePanel();
 const dialog=el('dialog','mf-dialog');
 const ctx=current={owner,dialog};
 const note=el('div','mf-notice');note.setAttribute('role','status');
 const body=el('div','mf-content');
 const exit=button('×',closePanel,'mf-close');
 exit.setAttribute('aria-label','Mbyll');
 const refresh=button('Rifresko',()=>request(),'mf-refresh');
 const header=el('header','mf-head',backToPromotions('friends',closePanel),el('h2','',promotionName),refresh,exit);
 dialog.setAttribute('aria-label',promotionName);
 dialog.append(header,note,body);
 dialog.addEventListener('cancel',e=>{e.preventDefault();closePanel()});
 document.body.append(dialog);dialog.showModal();
 let data=null,delta=0,loading=false,tab=staff?'awards':'invites',search='',draft='',consent=false,contactConsent=false;
 const now=()=>Date.now()+delta;
 const available=a=>!a.used && Date.parse(a.expires)>now();
 let updateSlots;
 function tick(){
  updateSlots?.();
  for(const n of body.querySelectorAll('[data-until]')){
   const seconds=Math.max(0,Math.ceil((Date.parse(n.dataset.until)-now())/1000));
   if(!seconds){
    n.textContent='Skaduar';n.classList.add('mf-muted');
    const b=n.closest('.mf-row')?.querySelector('button');if(b)b.disabled=true;
   }else n.textContent=Math.floor(seconds/3600)+' orë '+String(Math.floor(seconds/60)%60).padStart(2,'0')+' min '+String(seconds%60).padStart(2,'0')+' s';
  }
 }
 function until(value){
  const n=el('strong','mf-clock');n.dataset.until=value;return n;
 }
 function inviteForm(){
  const input=el('input','mf-input');input.type='tel';input.required=true;input.maxLength=24;
  input.placeholder='69 123 4567';input.autocomplete='off';input.value=draft;
  input.addEventListener('input',()=>{draft=input.value});
  const check=el('input');check.type='checkbox';check.required=true;check.checked=consent;
  check.addEventListener('change',()=>{consent=check.checked});
  const save=el('input');save.type='checkbox';save.required=true;save.checked=contactConsent;
  save.addEventListener('change',()=>{contactConsent=save.checked});
  const submit=el('button','mf-btn','Shto ftesën');submit.type='submit';
  const form=el('form','mf-form',el('label','mf-label','9 shifrat e fundit të telefonit',input),
    el('label','mf-check',check,'Konfirmoj që shoku është 21+ vjeç dhe pranon ftesën.'),
    el('label','mf-check',save,'Shoku pranon që administratori ta ruajë numrin edhe pas skadimit të ftesës.'),submit,
    tiny('Njoftoje vetë shokun. Aplikacioni nuk dërgon mesazh. Kontrollo numrin para ruajtjes, sepse çdo ftesë zë një vend.'));
  form.addEventListener('submit',e=>{
   e.preventDefault();
   if(!input.value.trim()||!check.checked||!save.checked)return;
   request('invite',{phone:input.value.trim(),campaign:data.campaign,consent:check.checked,save_contact:save.checked});
  });
  return form;
 }
 function render(){
  const pos=dialog.scrollTop;
  updateSlots=null;
  body.replaceChildren();
  if(!data.eligible){
   body.append(el('p','mf-box','Promocioni «'+promotionName+'» është për lojtarët 21+ me identitet dhe telefon të verifikuar. Kontrollo profilin ose kontakto stafin.'));return;
  }
  const all=data.invites,awards=data.awards;
  const byId=new Map(all.map(i=>[i.id,i]));
  const batch=all.filter(i=>i.campaign===data.campaign);
  const earned=awards.filter(a=>byId.get(a.invitation)?.campaign===data.campaign);
  const good=batch.filter(i=>i.qualified&&!i.held).length;
  const banner=el('section','mf-hero',el('div','mf-line',el('b','',data.active?'Promocioni aktiv':'Ftesat janë të mbyllura'),
    el('span','mf-chip','21+')),el('div','mf-grid'));
  const stat=(value,label)=>el('div','',el('b','',String(value)),tiny(label));
  const slots=stat(batch.length,staff?'Ftesa gjithsej':'Vende të zëna');
  banner.lastChild.append(slots,stat(good,'Realizuar'),stat(earned.length,'Distinktivë'));
  if(data.opened)banner.append(tiny('Fillimi '+date(data.opened)+(data.closed?' · Mbyllja '+date(data.closed):'')+' · Tiranë'));
  body.append(banner);
  if(staff&&data.admin)body.append(button('Historiku',async()=>{
   try{
    const {showHistory}=await import('/stafi/promo-history.js?v=4');
    if(current===ctx)showHistory('friends',data.campaign,dialog,owner,session);
   }catch{note.textContent='Historiku nuk u ngarkua. Provo përsëri.';}
  },'ph-link'));
  if(staff&&data.admin){
   body.append(button('Kontaktet',async()=>{
    try{
     const {showContacts}=await import('/stafi/friend-contacts.js?v=2');
     if(current===ctx&&data.admin)showContacts(dialog,owner,session);
    }catch{note.textContent='Kontaktet nuk u ngarkuan. Provo përsëri.';}
   },'ph-link'));
   const active=data.active;
   const change=button(active?'Mbyll ftesat e reja':'Hap promocion të ri',()=>{
    if(confirm(active?'Të mbyllen ftesat e reja? Ftesat dhe distinktivët e dhënë ruajnë afatet e tyre.':'Të hapet promocioni «'+promotionName+'» për lojtarët e verifikuar 21+ me tri ftesa të reja për secilin?')){
     request(active?'stop':'start',{campaign:data.campaign});
    }
   },'mf-btn mf-admin');
   body.append(change,tiny(active?'Mbyllja ruan afatet ekzistuese.':'Hapja e një promocioni të ri jep 3 ftesa për lojtar. Historiku ruhet.'));
  }
  const rules=el('section','mf-rules',el('b','','1 shok → 1 distinktiv · 2 → 2 · 3 → 4'),
   el('p','','Fto vetëm shokë që nuk janë regjistruar më parë. Secili ka 72 orë për t’u regjistruar, për t’u verifikuar dhe për t’u ulur në tavolinë.'),
   el('p','','Sapo shoku të verifikojë llogarinë dhe të ulet në tavolinë, ju përfitoni 1 Kavo.'));
  body.append(rules);
  const tabs=el('div','mf-tabs');
  for(const [id,title] of [['invites','Ftesat'],['awards','Distinktivët']]){
   const b=button(title,()=>{tab=id;render()},'mf-tab');b.setAttribute('aria-pressed',String(tab===id));tabs.append(b);
  }
  body.append(tabs);
  if(!staff){
   const form=tab==='invites'&&data.active?inviteForm():null;
   if(form)body.append(form);
   let previous=-1;
   updateSlots=()=>{
    const time=now();
    const used=batch.filter(i=>i.qualified||Date.parse(i.deadline)>time).length;
    if(used===previous)return;
    previous=used;
    slots.firstChild.textContent=used+' / 3';
    if(form)form.style.display=used<3?'':'none';
   };
  }
  const list=el('section','mf-list');
  const matches=i=>!search||[i.owner,i.guest,i.suffix].join(' ').toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());
  function rows(){
   list.replaceChildren();
   if(tab==='invites'){
    for(const i of all.filter(matches)){
     const status=i.held?'Kontroll GL / verifikimi':i.qualified?'Realizuar':null;
     list.append(el('article','mf-row',el('div','mf-line',el('b','',labelOf(i)),status?el('strong',i.held?'mf-muted':'mf-ok',status):until(i.deadline)),
      tiny('Ftuar '+date(i.invited)+' · '+(i.qualified?'Realizuar '+date(i.qualified):'Afati '+date(i.deadline)))));
    }
   }else{
    const active=a=>available(a)&&!byId.get(a.invitation)?.held;
    const sorted=awards.filter(a=>matches(byId.get(a.invitation))).sort((a,b)=>Number(active(b))-Number(active(a))||(active(a)?Date.parse(a.expires)-Date.parse(b.expires):0));
    for(const a of sorted){
     const i=byId.get(a.invitation);
     const code=a.id.slice(0,8).toUpperCase();
     const row=el('article','mf-row',el('div','mf-line',el('b','','1 kavo · '+code),
      a.used?el('strong','mf-muted','Përdorur'):i.held?el('strong','mf-muted','Në kontroll'):until(a.expires)),
      tiny((staff?'Ftuesi '+i.owner+' · ':'')+'Ftesa ••• '+i.suffix),
      tiny('Marrë '+date(a.issued)+' · '+(a.used?'Përdorur '+date(a.used)+(a.by?' · '+a.by:''):'Skadon '+date(a.expires))));
     if(staff&&active(a))row.append(button('Konfirmo përdorimin',()=>{
      if(confirm('Konfirmon përdorimin e 1 kavo për '+i.owner+' ('+code+')?'))request('redeem',{award:a.id});
     }));
     list.append(row);
    }
   }
   if(!list.children.length)list.append(el('p','mf-empty',search?'Nuk ka rezultate.':tab==='invites'?'Nuk ka ftesa.':'Nuk ka distinktivë.'));
   tick();
  }
  if(staff){
   const field=el('input','mf-input');field.type='search';field.placeholder='Pseudonimi ose 3 shifrat e fundit';
   field.setAttribute('aria-label','Kërko në historik');field.value=search;
   field.addEventListener('input',()=>{search=field.value;rows()});
   body.append(field);
  }
  body.append(el('h3','','Historiku i të gjitha promocioneve'),list);
  rows();dialog.scrollTop=pos;
 }
 async function request(action='state',params={},quiet=false){
  if(current!==ctx||loading)return;
  const s=session();if(s?.user.id!==owner){closePanel();return}
  if(quiet&&dialog.querySelector('input:focus'))return;
  loading=true;refresh.disabled=true;
  if(!quiet)note.textContent=action==='state'?'Po ngarkohet…':'Duke ruajtur…';
  const control=ctx.controller=new AbortController();
  const timeout=setTimeout(()=>control.abort(),15000);
  try{
   const config=window.APC_CONFIG;
   const response=await fetch(config.supabaseUrl+'/rest/v1/rpc/apc_merkuri_friends',{
    method:'POST',cache:'no-store',signal:control.signal,
    headers:{apikey:config.supabasePublicKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},
    body:JSON.stringify({p_action:action,p_data:params})});
   const result=await response.json();
   if(current!==ctx)return;
   if(session()?.user.id!==owner){closePanel();return}
   if(!response.ok||result?.staff!==staff){
    note.textContent=result?.code==='P0001'?result.message:'Nuk u krye veprimi. Rifresko ose identifikohu përsëri.';
    if(response.status===401||response.status===403||response.ok)body.replaceChildren();
    return;
   }
   delta=Date.parse(result.server_time)-Date.now();
   if(action==='invite'){draft='';consent=false;contactConsent=false}
   note.textContent=({invite:'Ftesa u ruajt për 72 orë.',redeem:'Përdorimi u konfirmua.',start:'Promocioni u hap.',stop:'Ftesat e reja u mbyllën.'})[action]||'';
   const changed=!data||JSON.stringify({...data,server_time:null})!==JSON.stringify({...result,server_time:null});
   data=result;
   if(!quiet||changed||!body.children.length)render();
  }catch{
   if(current===ctx)note.textContent='Lidhja u ndërpre. Rifresko për të kontrolluar gjendjen.';
  }finally{clearTimeout(timeout);loading=false;refresh.disabled=false}
 }
 ctx.sync=()=>request('state',{},true);
 ctx.tick=setInterval(tick,1000);
 ctx.poll=setInterval(()=>{if(!document.hidden)ctx.sync()},30000);
 request();
}
if(document.getElementById('root')){
 registerPromotion('friends',{
  order:2,icon:'mp-friends',name:promotionName,
  player:'Ftesat dhe distinktivët e mi',staff:'Ftesat dhe përdorimi i distinktivëve',
  open:openPanel,onAccount:closePanel
 });
 for(const event of ['storage','focus','pageshow'])window.addEventListener(event,()=>current?.sync());
 window.addEventListener('pagehide',closePanel);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)current?.sync()});
}
