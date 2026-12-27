import {registerPromotion,backToPromotions} from './promotions.js?v=1';
const staff=location.pathname.startsWith('/stafi/');
const key=staff?'apc.staff.auth.v1':'apc.portal.auth.v1';
const status={draft:'Draft',open:'Hapur',paused:'Në pauzë',final:'Përfunduar',cancelled:'Anuluar'};
const session=()=>{
 try{const s=JSON.parse(localStorage.getItem(key));return s?.user?.id&&s.access_token&&s.expires_at>Date.now()/1000+10?s:null}
 catch{return null}
};
function el(tag,cls,...nodes){
 const n=document.createElement(tag);if(cls)n.className=cls;
 n.append(...nodes.filter(x=>x!=null));return n;
}
const box=(...nodes)=>el('section','gr-card',...nodes);
const line=(...nodes)=>el('div','gr-line',...nodes);
const small=s=>el('small','',s);
const bold=s=>el('strong','',s);
function button(label,doIt,cls='gr-button'){
 const b=el('button',cls,label);b.type='button';b.addEventListener('click',doIt);return b;
}
const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Tirane',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const date=x=>fmt.format(Date.parse(x)).replaceAll('/','.');
const pair=x=>x?x.join(' – '):'—';
const ref=r=>({id:r.id,version:r.version});
const active=r=>['open','paused'].includes(r.status);
let current=null;
function close(){
 if(!current)return;
 const c=current;current=null;clearInterval(c.timer);clearInterval(c.poll);c.abort?.abort();
 c.dialog.close();c.dialog.remove();
}
function open(){
 const owner=session()?.user.id;if(!owner)return;
 close();
 const dialog=el('dialog','gr-dialog'),ctx=current={owner,dialog};
 const notice=el('div','gr-notice');notice.setAttribute('role','status');
 const body=el('div','gr-body');
 const refresh=button('↻',()=>{if(!dirty||confirm('Të rifreskohet lista? Ndryshimet e paruajtura do të humbasin.'))request()},'gr-icon');
 const exit=button('×',close,'gr-icon');
 refresh.setAttribute('aria-label','Rifresko');exit.setAttribute('aria-label','Mbyll');
 dialog.setAttribute('aria-label','Gjej rezultatin');
 dialog.append(el('header','gr-head',backToPromotions('scores',close),el('h2','','Gjej rezultatin'),refresh,exit),notice,body);
 document.body.append(dialog);dialog.showModal();
 dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
 let data=null,selected=null,busy=false,dirty=false,editing=false,offset=0,tick=()=>{};
 const now=()=>Date.now()+offset;
 const tell=s=>{notice.textContent=s;dialog.scrollTop=0};
 body.addEventListener('input',e=>{if(e.target.matches('input'))dirty=true});
 async function request(action='state',params={},quiet=false){
  if(current!==ctx||busy||(quiet&&(dirty||editing||document.hidden||body.contains(document.activeElement))))return;
  const s=session();if(s?.user.id!==owner){close();return}
  busy=true;refresh.disabled=true;
  if(!quiet){body.inert=true;tell(action==='state'?'Po ngarkohet…':'Duke ruajtur…')}
  const abort=ctx.abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),15000);
  try{
   const cfg=window.APC_CONFIG;
   const res=await fetch(cfg.supabaseUrl+'/rest/v1/rpc/apc_gjej_rezultatin',{
    method:'POST',cache:'no-store',signal:abort.signal,headers:{apikey:cfg.supabasePublicKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},
    body:JSON.stringify({p_action:action,p_data:params})});
   const result=await res.json();
   if(current!==ctx)return;
   if(session()?.user.id!==owner){close();return}
   if(!res.ok||result?.staff!==staff){
    if(res.status===401||res.status===403||res.ok){body.replaceChildren();data=null;tick=()=>{}}
    tell(result?.code==='P0001'?result.message:'Nuk u krye veprimi. Rifresko listën.');return;
   }
   offset=Date.parse(result.server_time)-Date.now();
   if(quiet&&result.eligible&&(dirty||editing||body.contains(document.activeElement)))return;
   const changed=JSON.stringify(data?.rounds)!==JSON.stringify(result.rounds)||data?.admin!==result.admin||data?.eligible!==result.eligible;
   data=result;
   if(quiet&&!changed)return;
   if(action==='draft'&&!params.id)selected=data.rounds[0].id;
   dirty=false;editing=false;render();
   const messages={draft:'Drafti u ruajt. Hapet vetëm kur klikon Aktivizo.',open:'Raundi u aktivizua.',pause:'Parashikimet u ndalën.',resume:'Raundi u rihap.',cancel:'Raundi u anulua.',predict:'Parashikimet u ruajtën.',final:'Rezultatet u konfirmuan. Fituesit u llogaritën automatikisht.',redeem:'U regjistrua përdorimi i 1 kavo.'};
   if(!quiet)tell(messages[action]||'');
  }catch{
   if(current===ctx&&!quiet)tell('Lidhja u ndërpre. Rifresko për të verifikuar ruajtjen.');
  }finally{clearTimeout(timeout);busy=false;body.inert=false;refresh.disabled=false}
 }
 function draft(r){
  editing=true;tick=()=>{};body.replaceChildren();tell('');
  body.append(bold(r?'Ndrysho draftin':'Përgatit raund të ri'),small('Vendos ekipet dhe oraret sipas Tiranës. Drafti është i dukshëm vetëm për stafin.'));
  const form=el('form','gr-form'),fields=[];
  for(let i=0;i<3;i++){
   const m=r?.matches[i],card=box(bold('Ndeshja '+(i+1))),cols=el('div','gr-cols'),row=[];
   card.append(cols);
   for(const [name,value,type] of [['Vendas',m?.home,'text'],['Mysafir',m?.away,'text'],['Fillimi · Tiranë',m?.local,'datetime-local']]){
    const input=el('input');input.type=type;input.required=true;input.maxLength=48;
    input.value=value||'';input.autocomplete='off';input.setAttribute('aria-label',name+' '+(i+1));
    row.push(input);(type==='text'?cols:card).append(el('label','',name,input));
   }
   form.append(card);fields.push(row);
  }
  const submit=el('button','gr-primary','Ruaj draftin');submit.type='submit';
  form.onsubmit=e=>{
   e.preventDefault();
   const matches=fields.map(([h,a,t])=>({home:h.value.trim(),away:a.value.trim(),local:t.value}));
   request('draft',{...(r?ref(r):{}),matches});
  };
  form.append(submit,button('Kthehu pa ruajtur',()=>{editing=dirty=false;tell('');render()}));
  body.append(form);
 }
 function awardList(r){
  if(staff)body.append(bold('Fituesit · '+r.awards.length));
  for(const a of r.awards){
   const code=a.id.slice(0,8).toUpperCase();
   const card=box(line(bold(staff?a.alias:'Shpërblimi im'),el('span','gr-pill','1 kavo')),small('Kodi '+code+' · '+date(a.issued)));
   if(a.used)card.append(small('Përdorur më '+date(a.used)+(a.by?' · '+a.by:'')));
   else if(staff)card.append(button('Konfirmo përdorimin',()=>{
    if(confirm('Të konfirmohet përdorimi i 1 kavo për '+a.alias+' ('+code+')?'))request('redeem',{award:a.id});
   }));
   else card.append(small('Tregoja kodin stafit për ta përdorur.'));
   body.append(card);
  }
 }
 function render(){
  tick=()=>{};body.replaceChildren();
  if(!data.eligible){body.append(box(bold('Kërkohet verifikimi'),small('Vetëm lojtarët 21+ me identitet dhe telefon të verifikuar mund të marrin pjesë.')));return}
  const rounds=data.rounds;
  const r=rounds.find(z=>z.id===selected)||rounds.find(z=>z.status==='open')||rounds.find(active)||rounds[0];
  const hero=el('div','gr-hero',bold('3 rezultate të sakta · 1 kavo'),el('p','',staff?'Pas përfundimit të tri ndeshjeve, konfirmo rezultatet. Aplikacioni zgjedh automatikisht të gjithë fituesit me 3/3.':'Çdo parashikim mbyllet në orën e fillimit të ndeshjes. Orari sipas Tiranës.'));
  if(!staff){
   hero.prepend(line(hero.firstElementChild,small('21+')));
   hero.append(small('Sapo i ruan, lojtarët e verifikuar mund t’i shohin parashikimet me pseudonimin tënd.'));
  }
  body.append(hero);
  const adminView=staff&&data.admin;
  body.append(button(adminView?'Historiku':'Parashikimet e të gjithëve',async()=>{
   try{
    const {showHistory}=await import('/stafi/promo-history.js?v=2');
    const roundId=adminView||['open','paused','final'].includes(r?.status)?r?.id:null;
    if(current===ctx)showHistory(adminView?'scores':'predictions',roundId,dialog,owner,session);
   }catch{tell('Lista nuk u ngarkua. Provo përsëri.');}
  },adminView?'ph-link':'gr-button gr-predictions'));
  if(data.admin)body.append(button('+ Raund i ri',()=>draft(null),'gr-primary'));
  if(!rounds.some(active))body.append(box(bold('Nuk ka raund aktiv.'),small(staff?'Vetëm administratori mund të aktivizojë një draft.':'Raundi i ardhshëm do të shfaqet këtu kur ta hapë stafi.')));
  if(!r)return;
  selected=r.id;
  if(rounds.length>1){
   const select=el('select');select.setAttribute('aria-label','Zgjidh raundin');
   for(const x of rounds)select.add(new Option('Raundi '+x.id+' · '+status[x.status]+' · '+date(x.matches[0].kickoff).slice(0,10),x.id));
   select.value=String(selected);
   select.onchange=()=>{
    if(dirty&&!confirm('Të ndryshohet raundi pa ruajtur?')){select.value=String(selected);return}
    selected=Number(select.value);dirty=false;tell('');render();
   };
   body.append(select);
  }
  const isFinal=r.status==='final',isOpen=r.status==='open';
  const phase=el('span','gr-pill',status[r.status]);
  const summary=line(bold('Raundi '+r.id),phase);
  body.append(summary);
  if(staff)body.append(small(r.participants+' pjesëmarrës · Ora e Tiranës'));
  if(data.admin&&r.status==='draft'){
   body.append(line(button('Ndrysho',()=>draft(r)),button('Aktivizo',()=>{
    if(confirm('Të hapet raundi '+r.id+' për lojtarët? Ekipet dhe oraret nuk do të mund të ndryshohen.'))request('open',ref(r));
   },'gr-primary')));
  }
  if(data.admin&&active(r)){
   const toggle=button(isOpen?'Ndalo përkohësisht':'Rihap parashikimet',()=>{
    if(confirm(isOpen?'Të ndalohen parashikimet? Afatet nuk ndryshojnë.':'Të rihapen vetëm ndeshjet që ende nuk kanë nisur?'))request(isOpen?'pause':'resume',ref(r));
   });
   body.append(toggle);
  }
  if(!staff){
   const hits=r.matches.filter(m=>m.pick&&m.score&&pair(m.pick)===pair(m.score)).length;
   if(isFinal)body.append(bold(hits+' / 3 të sakta · '+(r.awards.length?'1 kavo':'0 kavo')));
   else if(active(r))body.append(small(r.matches.filter(m=>m.pick).length+' / 3 parashikime të ruajtura'));
  }
  if(isFinal)awardList(r);
  const rows=[];
  for(const [i,m] of r.matches.entries()){
   const flag=el('span','gr-pill'),score=el('div','gr-score'),inputs=[];
   const team=(name,side)=>el('div','gr-team',el('span','gr-badge '+side,name.slice(0,2).toUpperCase()),bold(name));
   const card=box(line(small((i+1)+' · '+date(m.kickoff)),flag));
   const editable=staff?active(r):isOpen;
   if(editable){
    for(let j=0;j<2;j++){
     if(j)score.append('–');
     const input=el('input');input.type='text';input.inputMode='numeric';input.maxLength=2;input.placeholder='–';
     input.autocomplete='off';input.setAttribute('aria-label',(staff?'Rezultati ':'Parashikimi ')+(j?m.away:m.home)+' '+(i+1));
     input.value=String(m.pick?.[j]??'');
     input.oninput=()=>{input.value=input.value.replace(/[^0-9]/g,'').slice(0,2)};
     inputs.push(input);score.append(input);
    }
   }else score.textContent=isFinal?pair(m.score):m.pick?pair(m.pick):'VS';
   card.append(el('div','gr-match',team(m.home,'gr-home'),score,team(m.away,'gr-away')));
   if(!staff){
    const saved=m.pick?'Parashikimi i ruajtur · '+pair(m.pick):'Pa parashikim të ruajtur';
    const info=small(saved);card.append(info);
    for(const input of inputs)input.addEventListener('input',()=>{
     info.textContent=Date.parse(m.kickoff)<=now()?saved:'Ndryshime të paruajtura';
    });
    card.dataset.saved=saved;
   }
   if(staff&&active(r))card.append(small('Rezultati përfundimtar'));
   body.append(card);rows.push({flag,inputs,m,score,card});
  }
  const send=button(staff?'Konfirmo rezultatet':'Ruaj parashikimet',()=>{
   const scores=rows.map(({m,inputs})=>{
    if(!staff&&Date.parse(m.kickoff)<=now())return null;
    const values=inputs.map(input=>input.value);
    if(!staff&&values.every(v=>!v))return null;
    return values;
   });
   if(scores.some(p=>p&&p.some(v=>!/^[0-9]{1,2}$/.test(v))))return tell('Plotëso të dyja shifrat për secilën ndeshje.');
   if(!scores.some(Boolean))return tell('Vendos të paktën një parashikim.');
   if(staff){
    const recap=r.matches.map((m,i)=>m.home+' '+pair(scores[i])+' '+m.away).join('\n');
    if(!confirm('Konfirmon që të tria ndeshjet kanë mbaruar dhe rezultatet janë të sakta?\n\n'+recap+'\n\nFituesit me 3/3 do të marrin nga 1 kavo. Rezultatet nuk mund të ndryshohen më.'))return;
   }
   request(staff?'final':'predict',{...ref(r),scores,finished:staff});
  },'gr-primary');
  const hint=small('');
  if(active(r)&&(staff||isOpen))body.append(hint,send);
  if(data.admin&&(active(r)||r.status==='draft'))body.append(button('Anulo raundin',()=>{
   if(confirm('Të anulohet përfundimisht raundi '+r.id+' pa shpërblime?'))request('cancel',ref(r));
  },'gr-cancel'));
  tick=()=>{
   const time=now(),allStarted=rows.every(row=>Date.parse(row.m.kickoff)<=time);
   for(const {m,inputs,flag,score,card} of rows){
    const begun=Date.parse(m.kickoff)<=time;
    let label=status[r.status];
    if(isFinal&&!staff)label=m.pick?(pair(m.pick)===pair(m.score)?'Saktë':'Gabim'):'Pa parashikim';
    if(active(r)&&begun)label='Mbyllur';
    if(flag.textContent!==label)flag.textContent=label;
    if(!staff&&begun&&card.lastChild.textContent!==card.dataset.saved)card.lastChild.textContent=card.dataset.saved;
    if(inputs.length){
     for(const [j,input] of inputs.entries()){
      input.disabled=staff?!allStarted:begun;
      if(!staff&&begun)input.value=String(m.pick?.[j]??'');
     }
     if(staff)score.classList.toggle('gr-wait',!allStarted);
    }
   }
   if(active(r)&&allStarted)phase.textContent='Në pritje të rezultateve';
   send.disabled=staff?!allStarted:allStarted;
   hint.textContent=staff?(allStarted?'Plotëso rezultatet vetëm pasi të kenë përfunduar të tria ndeshjet.':'Konfirmimi hapet pasi të ketë nisur edhe ndeshja e fundit.'):(allStarted?'Parashikimet janë mbyllur. Në pritje të rezultateve.':'Mund të ndryshosh rezultatin deri në fillimin e secilës ndeshje.');
  };
  tick();
 }
 ctx.sync=()=>request('state',{},true);
 ctx.timer=setInterval(()=>{if(session()?.user.id!==owner)close();else tick()},1000);
 ctx.poll=setInterval(ctx.sync,30000);
 request();
}
if(document.getElementById('root')){
 registerPromotion('scores',{order:3,name:'Gjej rezultatin',symbol:'⚽',icon:'mp-scores',
  player:'Ndeshjet dhe parashikimet e mia',staff:'Raundet, rezultatet dhe fituesit',open,onAccount:close});
 window.addEventListener('pagehide',close);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)current?.sync()});
}
