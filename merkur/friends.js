// Merkuri Friends • player and floor panels share one authenticated API.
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
 const header=el('header','mf-head',el('h2','','Merkuri Friends'),refresh,exit);
 dialog.setAttribute('aria-label','Merkuri Friends');
 dialog.append(header,note,body);
 dialog.addEventListener('cancel',e=>{e.preventDefault();closePanel()});
 document.body.append(dialog);dialog.showModal();
 let data=null,delta=0,loading=false,tab=staff?'awards':'invites',search='',draft='',consent=false;
 const now=()=>Date.now()+delta;
 const available=a=>!a.used && Date.parse(a.expires)>now();
 function tick(){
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
  input.placeholder='+355 69 123 4567';input.autocomplete='off';input.value=draft;
  input.addEventListener('input',()=>{draft=input.value});
  const check=el('input');check.type='checkbox';check.required=true;check.checked=consent;
  check.addEventListener('change',()=>{consent=check.checked});
  const submit=el('button','mf-btn','Shto ftesën');submit.type='submit';
  const form=el('form','mf-form',el('label','mf-label','Numri i telefonit',input),
    el('label','mf-check',check,'Kam pëlqimin e shokut për këtë ftesë dhe konfirmoj se është 21+.'),submit,
    tiny('Njoftoje vetë shokun. Aplikacioni nuk dërgon mesazh. Kontrollo numrin para ruajtjes, sepse çdo ftesë zë një vend.'));
  form.addEventListener('submit',e=>{
   e.preventDefault();
   if(!input.value.trim()||!check.checked)return;
   request('invite',{phone:input.value.trim(),campaign:data.campaign,consent:true});
  });
  return form;
 }
 function render(){
  const pos=dialog.scrollTop;
  body.replaceChildren();
  if(!data.eligible){
   body.append(el('p','mf-box','Merkuri Friends është për lojtarët 21+ me identitet dhe telefon të verifikuar. Kontrollo profilin ose kontakto stafin.'));return;
  }
  const all=data.invites,awards=data.awards;
  const byId=new Map(all.map(i=>[i.id,i]));
  const batch=all.filter(i=>i.campaign===data.campaign);
  const earned=awards.filter(a=>byId.get(a.invitation)?.campaign===data.campaign);
  const good=batch.filter(i=>i.qualified&&!i.held).length;
  const banner=el('section','mf-hero',el('div','mf-line',el('b','',data.active?'Promocioni aktiv':'Ftesat janë të mbyllura'),
    el('span','mf-chip','21+')),el('div','mf-grid'));
  const stat=(value,label)=>el('div','',el('b','',String(value)),tiny(label));
  banner.lastChild.append(stat(staff?batch.length:batch.length+' / 3','Ftesa'),stat(good,'Realizuar'),stat(earned.length,'Distinktivë'));
  if(data.opened)banner.append(tiny('Fillimi '+date(data.opened)+(data.closed?' · Mbyllja '+date(data.closed):'')+' · Tiranë'));
  body.append(banner);
  if(staff&&data.admin){
   const active=data.active;
   const change=button(active?'Mbyll ftesat e reja':'Hap promocion të ri',()=>{
    if(confirm(active?'Të mbyllen ftesat e reja? Ftesat dhe distinktivët e dhënë ruajnë afatet e tyre.':'Të hapet Merkuri Friends për lojtarët e verifikuar 21+ me tri ftesa të reja për secilin?')){
     request(active?'stop':'start',{campaign:data.campaign});
    }
   },'mf-btn mf-admin');
   body.append(change,tiny(active?'Mbyllja ruan afatet ekzistuese.':'Hapja e një promocioni të ri jep 3 ftesa për lojtar. Historiku ruhet.'));
  }
  const rules=el('section','mf-rules',el('b','','1 shok → 1 distinktiv · 2 → 2 · 3 → 4'),
   el('p','','Çdo shok i ri duhet të regjistrohet, të verifikohet dhe të ulet në tavolinë brenda 72 orëve nga ftesa.'),
   el('p','','Çdo distinktiv vlen 50 kavo dhe skadon 7 ditë nga marrja. Përdorimin e konfirmon stafi në sallë.'));
  if(!staff)rules.append(tiny('Lojërat e fatit krijojnë varësi. Kujdes në ushtrimin e tyre të tejzgjatur.'));
  body.append(rules);
  const tabs=el('div','mf-tabs');
  for(const [id,title] of [['invites','Ftesat'],['awards','Distinktivët']]){
   const b=button(title,()=>{tab=id;render()},'mf-tab');b.setAttribute('aria-pressed',String(tab===id));tabs.append(b);
  }
  body.append(tabs);
  if(!staff&&tab==='invites'&&data.active&&batch.length<3)body.append(inviteForm());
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
     const row=el('article','mf-row',el('div','mf-line',el('b','','50 kavo · '+code),
      a.used?el('strong','mf-muted','Përdorur'):i.held?el('strong','mf-muted','Në kontroll'):until(a.expires)),
      tiny((staff?'Ftuesi '+i.owner+' · ':'')+'Ftesa ••• '+i.suffix),
      tiny('Marrë '+date(a.issued)+' · '+(a.used?'Përdorur '+date(a.used)+(a.by?' · '+a.by:''):'Skadon '+date(a.expires))));
     if(staff&&active(a))row.append(button('Konfirmo përdorimin',()=>{
      if(confirm('Konfirmon përdorimin e 50 kavo për '+i.owner+' ('+code+')?'))request('redeem',{award:a.id});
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
   if(action==='invite'){draft='';consent=false}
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
function menus(){
 const id=session()?.user.id;
 if(current&&current.owner!==id)closePanel();
 for(const nav of document.querySelectorAll('#root .sidebar nav,#root .bottom-nav')){
  let b=nav.querySelector('[data-mf-menu]');
  if(!id){b?.remove();continue}
  if(!b){
   b=button('',openPanel,nav.classList.contains('bottom-nav')?'mf-menu':'nav-item mf-menu');
   b.dataset.mfMenu='true';b.setAttribute('aria-haspopup','dialog');b.setAttribute('aria-label','Merkuri Friends');
   const icon=el('span','mf-people');icon.setAttribute('aria-hidden','true');
   b.replaceChildren(icon,el('span','','Merkuri Friends'));
   nav.append(b);
  }
  const wheel=nav.querySelector('[data-merkur-menu]');
  if(wheel&&(!staff||nav.children.length>=5)&&wheel.nextElementSibling!==b)wheel.after(b);
 }
}
const root=document.getElementById('root');
if(root){
 new MutationObserver(menus).observe(root,{childList:true,subtree:true});
 for(const event of ['storage','focus','pageshow'])window.addEventListener(event,()=>{menus();current?.sync()});
 window.addEventListener('pagehide',closePanel);
 document.addEventListener('visibilitychange',()=>{menus();if(!document.hidden)current?.sync()});
 setInterval(menus,15000);menus();
}
