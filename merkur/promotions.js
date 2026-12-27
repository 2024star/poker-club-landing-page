// One navigation item for every promotion. Each panel keeps its own API and session checks.
const staff=location.pathname.startsWith('/stafi/');
const storageKey=staff?'apc.staff.auth.v1':'apc.portal.auth.v1';
const entries=new Map();
let owner='',dialog=null,turbo=false;
function sessionId(){
 try{
  const s=JSON.parse(localStorage.getItem(storageKey));
  return s?.access_token&&s.expires_at>Date.now()/1000+15?s.user?.id||'':'';
 }catch{return ''}
}
function make(tag,cls,text){
 const e=document.createElement(tag);e.className=cls;
 if(text)e.textContent=text;
 if(tag==='button')e.type='button';
 return e;
}
function hide(){
 if(!dialog)return;
 dialog.close();dialog.remove();dialog=null;
}
function show(focus){
 if(!owner||sessionId()!==owner)return;
 hide();
 dialog=make('dialog','mp-dialog');
 dialog.setAttribute('aria-labelledby','mp-title');
 const header=make('header','mp-head'),title=make('h2','','Promocione'),exit=make('button','mp-exit','×');
 title.id='mp-title';exit.setAttribute('aria-label','Mbyll promocionet');
 exit.addEventListener('click',hide);header.append(title,exit);dialog.append(header);
 const list=make('div','mp-list');
 for(const [id,p] of [...entries].sort((a,b)=>a[1].order-b[1].order)){
  const item=make('button','mp-item');item.dataset.promo=id;
  const icon=make('span','mp-icon '+p.icon,p.symbol),text=make('span','mp-text');
  icon.setAttribute('aria-hidden','true');
  text.append(make('strong','',p.name),make('small','',staff?p.staff:p.player));
  const arrow=make('span','mp-arrow','›');arrow.setAttribute('aria-hidden','true');
  item.append(icon,text,arrow);
  item.addEventListener('click',()=>{
   hide();
   if(owner&&sessionId()===owner)p.open();
  });
  list.append(item);
 }
 dialog.append(list);
 dialog.addEventListener('cancel',e=>{e.preventDefault();hide()});
 document.body.append(dialog);updateLabels();dialog.showModal();
 const target=[...list.children].find(b=>b.dataset.promo===focus)||list.firstElementChild;
 target?.focus({preventScroll:true});
}
function updateLabels(){
 const sub=dialog?.querySelector('[data-promo="wheel"] small');
 if(sub&&!staff){
  sub.textContent=turbo?'⚡ Turbo Night aktiv':entries.get('wheel').player;
  sub.classList.toggle('mp-live',turbo);
 }
 for(const b of document.querySelectorAll('[data-merkur-menu]')){
  const icon=b.firstElementChild;
  const glyph=turbo?'⚡':'✦';
  if(icon&&icon.textContent!==glyph)icon.textContent=glyph;
  b.setAttribute('aria-label',turbo?'Promocione · Turbo Night aktiv':'Promocione');
 }
}
function sync(){
 const id=sessionId();
 if(owner!==id){
  hide();turbo=false;owner=id;
  for(const p of entries.values())p.onAccount?.(id);
 }
 for(const nav of document.querySelectorAll('#root .sidebar nav,#root .bottom-nav')){
  let b=nav.querySelector('[data-merkur-menu]');
  if(!id||!entries.size){b?.remove();continue}
  if(!b){
   b=make('button',nav.classList.contains('bottom-nav')?'merkur-nav-button':'nav-item merkur-nav-button');
   b.dataset.merkurMenu='true';b.setAttribute('aria-haspopup','dialog');
   const mark=make('span','merkur-nav-icon','✦');mark.setAttribute('aria-hidden','true');
   b.append(mark,make('span','','Promocione'));
   b.addEventListener('click',()=>show());
  }
  const other=[...nav.children].filter(n=>n!==b);
  const next=other[staff?3:0]||null;
  if(!b.isConnected||b.nextElementSibling!==next)nav.insertBefore(b,next);
 }
 updateLabels();
}
export function registerPromotion(id,p){
 entries.set(id,p);
 const before=owner;sync();
 if(before===owner&&owner)p.onAccount?.(owner);
 if(dialog)show();
}
export function setTurbo(active){
 if(turbo===!!active)return;
 turbo=!!active;updateLabels();
}
export function backToPromotions(id,close){
 const back=make('button','mp-back','‹');
 back.setAttribute('aria-label','Kthehu te promocionet');
 back.addEventListener('click',()=>{close();show(id)});
 return back;
}
if(typeof window!=='undefined'&&document.getElementById('root')){
 new MutationObserver(sync).observe(document.getElementById('root'),{childList:true,subtree:true});
 for(const name of ['storage','focus','pageshow'])window.addEventListener(name,sync);
 window.addEventListener('pagehide',hide);
 document.addEventListener('visibilitychange',sync);
 setInterval(sync,15000);
}
