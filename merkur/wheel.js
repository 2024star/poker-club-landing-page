import {registerPromotion,backToPromotions,setTurbo} from './promotions.js?v=1';
import {turboPanel} from './turbo.js?v=2';
import {createRulesPanel} from './rules.js?v=11';
// Rrotullo Merkurin: hourly spins and promotional progress, with server-authoritative draws.
export const SYMBOLS={star:'⭐',crown:'👑',heart:'💛',sparkles:'✨',sun:'☀️',moon:'🌙',diamond:'💎',clap:'👏'};
export const COLORS=['#285979','#36846f','#a97c22','#725891','#ae6559','#3c7b8c','#a4714b','#50725c'];
const NONWINNING_COLOR='#a97c22',OTHER_COLORS=COLORS.filter(color=>color!==NONWINNING_COLOR);
const isEmptySector=sector=>sector.is_empty===true||['none','none_again','none_tomorrow'].includes(sector.id);
const sectorTitle=sector=>isEmptySector(sector)?'Herën tjetër':sector.title;
const sectorColor=(sector,index)=>sector.tone||(isEmptySector(sector)?NONWINNING_COLOR:OTHER_COLORS[index%OTHER_COLORS.length]);
// Spread the three empty sectors around the circle, retaining stable outcome IDs.
export function wheelSectors(badges){
 const empty=badges.filter(isEmptySector),other=badges.filter(sector=>!isEmptySector(sector));
 if(!empty.length)return [...badges];
 const positions=new Set(empty.map((_,index)=>Math.floor(index*badges.length/empty.length)));
 let e=0,o=0;return badges.map((_,index)=>positions.has(index)?empty[e++]:other[o++]);
}
export const isFreeSpin=spin=>spin?.free_spins_awarded===2||spin?.outcome==='free_spins';
const partial=spin=>spin?.won===false&&spin.hit_number>0&&spin.hit_number<spin.hit_goal;
const hitLabel=spin=>spin.title+' · '+spin.hit_number+'/'+spin.hit_goal;
export const spinSegment=spin=>partial(spin)?spin.segment_id:isFreeSpin(spin)?'free_spins':spin?.won===false?(['none','none_again','none_tomorrow'].includes(spin.segment_id)?spin.segment_id:({'Provo sërish':'none_again','Provo nesër':'none_tomorrow'}[spin.title]||'none')):spin?.badge_id;
export const availableSpins=data=>data?.verified!==true||data?.verification_required===true?0:Number.isInteger(data?.spins_remaining)?data.spins_remaining:data?.today?0:1;
export function wheelRotation(index,count,current=0){
 if(!Number.isInteger(index)||!Number.isInteger(count)||count<1||index<0||index>=count)throw Error('Invalid wheel segment');
 const target=(360-(index+.5)*360/count)%360;
 return current+1800+(target-current%360+360)%360;
}
export function drawWheel(badges,doc=document){
 const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 360 360');svg.setAttribute('class','merkur-wheel');svg.setAttribute('role','img');svg.setAttribute('aria-label','Rrota e distinktiveve MERKUR');
 const rows=badges.length?badges:Array.from({length:6},()=>({title:'MERKUR',symbol:'sparkles'})),n=rows.length;
 const add=(tag,attrs,text)=>{const node=doc.createElementNS(svg.namespaceURI,tag);for(const [key,value]of Object.entries(attrs))node.setAttribute(key,String(value));if(text!==undefined)node.textContent=text;svg.append(node);return node;};
 rows.forEach((badge,i)=>{
  const a=(-90+i*360/n)*Math.PI/180,b=(-90+(i+1)*360/n)*Math.PI/180,mid=(a+b)/2;
  if(n===1)add('circle',{cx:180,cy:180,r:169,fill:sectorColor(badge,i)});
  else add('path',{d:`M180 180 L${180+169*Math.cos(a)} ${180+169*Math.sin(a)} A169 169 0 ${360/n>180?1:0} 1 ${180+169*Math.cos(b)} ${180+169*Math.sin(b)} Z`,fill:sectorColor(badge,i),stroke:'#ffffff', 'stroke-width':2});
  const x=180+112*Math.cos(mid),y=180+112*Math.sin(mid);
  add('text',{x,y:y-4,'text-anchor':'middle','dominant-baseline':'middle',class:'merkur-sector-symbol'},SYMBOLS[badge.symbol]||'✨');
  const max=isEmptySector(badge)?13:rows.length>8?11:13,label=sectorTitle(badge),title=label.length>max?label.slice(0,max-1)+'…':label;
  add('text',{x,y:y+20,'text-anchor':'middle',class:'merkur-sector-label'},title);
 });
 add('circle',{cx:180,cy:180,r:172,fill:'none',stroke:'#dfb758','stroke-width':7});
 return svg;
}

export function createMerkurView({document:doc=document,staff=false,api,onVerify=()=>{},now=()=>Date.now(),reducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches}){
 const node=(tag,attrs={},...children)=>{const e=doc.createElement(tag);for(const [key,value]of Object.entries(attrs)){if(key==='class')e.className=value;else if(key==='value')e.value=value;else if(key==='checked')e.checked=value;else e.setAttribute(key,String(value));}for(const child of children.flat())if(child!==null&&child!==undefined)e.append(typeof child==='string'?doc.createTextNode(child):child);return e;};
 const wrap=node('div',{class:'merkur-view'}),notice=node('p',{class:'merkur-status',role:'status','aria-live':'polite'});let state=null,disposed=false,rotation=0,timer=null,expiryTimer=null,refreshing=false,serverOffset=0,pendingSpinRequest=null,pendingPointRequest=null,spinning=false,epoch=0;
 const formatDay=value=>new Intl.DateTimeFormat('sq-AL',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Tirane'}).format(new Date(value+'T12:00:00Z'));
 const fail=error=>{notice.textContent=error?.message||'Nuk u ngarkua. Provo përsëri.';notice.classList.add('merkur-error');};
 const legend=badges=>node('div',{class:'merkur-legend'},badges.map((b,i)=>node('div',{},node('span',{class:'merkur-color',style:'background:'+sectorColor(b,i)}),node('span',{},(SYMBOLS[b.symbol]||'✨')+' '+sectorTitle(b)))));
 const formatExpiry=value=>new Intl.DateTimeFormat('sq-AL',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Europe/Tirane'}).format(new Date(value));
 const isExpired=spin=>spin.won!==false&&!spin.redeemed_at&&(spin.status==='expired'||(spin.expires_at&&Date.parse(spin.expires_at)<=now()+serverOffset));
 const badgeState=spin=>spin.redeemed_at||spin.status==='used'?'I përdorur':isExpired(spin)?'I skaduar':spin.expires_at?'Vlen deri '+formatExpiry(spin.expires_at):'Distinktiv virtual';
 const award=(spin,headline)=>partial(spin)?node('div',{class:'merkur-award'},node('span',{class:'merkur-award-icon','aria-hidden':'true'},SYMBOLS[spin.symbol]||'✨'),node('div',{},node('small',{},'DALJE E REGJISTRUAR'),node('strong',{},hitLabel(spin)),node('span',{},'Që ta fitosh, duhet të të bjerë edhe '+(spin.hit_goal-spin.hit_number)+' herë.'))):isFreeSpin(spin)?node('div',{class:'merkur-award merkur-free-award'},node('span',{class:'merkur-award-icon','aria-hidden':'true'},'✨'),node('div',{},node('small',{},headline),node('strong',{},'2 rrotullime falas'),node('span',{},'U shtuan automatikisht në llogarinë tënde.'))):spin.won===false?node('div',{class:'merkur-ready merkur-no-win'},node('span',{},'Herën tjetër'),node('p',{},availableSpins(state)>0?'Ke ende rrotullime falas. Provo përsëri!':state.can_spin_point?'Mund të përdorësh 1 pikë ose të presësh rrotullimin falas.':'Prit rrotullimin e radhës.')):node('div',{class:'merkur-award'+(spin.redeemed_at?' merkur-used':'')},node('span',{class:'merkur-award-icon','aria-hidden':'true'},SYMBOLS[spin.symbol]||'✨'),node('div',{},node('small',{},spin.won&&spin.hit_goal?'FITOVE · '+spin.hit_number+'/'+spin.hit_goal:headline),node('strong',{},spin.title),node('span',{class:'merkur-badge-state'},badgeState(spin))));
 function personalHistory(history){const visible=history.filter(spin=>!isExpired(spin));return node('section',{class:'merkur-history'},node('h3',{},'Rrotullimet e mia'),visible.length?node('div',{class:'merkur-history-list'},visible.map(spin=>node('div',{class:'merkur-history-item'+(spin.redeemed_at?' merkur-used':'')},node('span',{'aria-hidden':'true'},SYMBOLS[spin.symbol]||'✨'),node('div',{},node('strong',{},partial(spin)?hitLabel(spin):isFreeSpin(spin)?'2 rrotullime falas':spin.won===false?'Herën tjetër':spin.title),spin.point_cost===1?node('small',{class:'merkur-debit'},'−1 pikë'):null,isFreeSpin(spin)?node('small',{},'+2 rrotullime'):spin.won!==false?node('small',{class:'merkur-badge-state'},badgeState(spin)):null),node('time',{datetime:spin.day},formatDay(spin.day))))):node('p',{class:'merkur-muted'},'Ende pa rrotullime.'));}
 function scheduleExpiry(){
  clearTimeout(expiryTimer);if(staff)return;
  const deadlines=[state?.today,...(state?.history||[])].filter(spin=>spin&&spin.won!==false&&!spin.redeemed_at&&spin.expires_at).map(spin=>Date.parse(spin.expires_at)).filter(value=>value>now()+serverOffset);
  const cutoff=Date.parse('2026-12-27T03:00:00+01:00');
  if(now()+serverOffset>=Date.parse('2026-12-26T23:30:00+01:00')&&now()+serverOffset<cutoff)deadlines.push(cutoff);
  const refreshAt=Date.parse(state?.next_refresh_at);
  if(refreshAt>now()+serverOffset&&refreshAt-now()-serverOffset<2147483000)deadlines.push(refreshAt);
  if(deadlines.length)expiryTimer=setTimeout(()=>{if(!disposed){renderPlayer();void refresh();}},Math.max(1,Math.min(...deadlines)-now()-serverOffset+20));
 }
 function staffAwards(){
  const section=node('section',{class:'merkur-staff-awards merkur-history'},node('h3',{},'Distinktivet e fituara'));
  const available=(state.awards||[]).filter(item=>!isExpired(item));
  clearTimeout(expiryTimer);
  const expiry=Math.min(...available.map(item=>Date.parse(item.expires_at)).filter(Number.isFinite));
  if(Number.isFinite(expiry))expiryTimer=setTimeout(()=>{if(!disposed){wrap.querySelector('.merkur-staff-awards')?.replaceWith(staffAwards());wrap.querySelector('.merkur-staff-history')?.replaceWith(staffHistory());void refresh();}},Math.max(1,expiry-now()-serverOffset+20));
  if(!available.length)section.append(node('p',{class:'merkur-muted'},'Nuk ka distinktive për përdorim.'));
  for(const item of available){
   const use=node('button',{type:'button',class:'merkur-primary merkur-redeem'},'Përdor distinktivin');
   const card=node('article',{class:'merkur-redemption'},node('span',{'aria-hidden':'true'},SYMBOLS[item.symbol]||'✨'),node('div',{},node('strong',{},item.alias||item.full_name),item.alias&&item.full_name?node('small',{},item.full_name):null,node('span',{},item.title),node('time',{datetime:item.expires_at},'Vlen deri '+formatExpiry(item.expires_at))),use);
   use.addEventListener('click',async()=>{
    if(use.disabled||disposed)return;use.disabled=true;notice.textContent='';
    try{const response=await api('staff','redeem',{spin_id:item.id});if(disposed)return;state={...response,rules:state.rules};syncClock();updateReport();wrap.querySelector('.merkur-staff-awards')?.replaceWith(staffAwards());wrap.querySelector('.merkur-staff-history')?.replaceWith(staffHistory());}
    catch(error){if(!disposed){fail(error);use.disabled=false;void refresh();}}
   });section.append(card);
  }
  return section;
 }
 function staffHistory(){
  const history=node('section',{class:'merkur-history merkur-staff-history'},node('h3',{},'Rrotullimet e fundit'));
  if(state.history.length)history.append(node('div',{class:'merkur-history-list'},state.history.map(item=>node('div',{class:'merkur-history-item'},node('span',{'aria-hidden':'true'},SYMBOLS[item.symbol]||'✨'),node('div',{},node('strong',{},item.alias||item.full_name),node('small',{},partial(item)?hitLabel(item):isFreeSpin(item)||item.title==='2 rrotullime falas'?'2 rrotullime falas':item.won===false?'Herën tjetër':item.title||'Pa distinktiv'),item.won?node('small',{class:'merkur-badge-state'},badgeState(item)):null),node('time',{datetime:item.day},formatDay(item.day))))));
  else history.append(node('p',{class:'merkur-muted'},'Ende pa rrotullime.'));
  return history;
 }
 function syncClock(){if(state?.server_time)serverOffset=Date.parse(state.server_time)-now();}
 async function refresh(){
  if(disposed||refreshing||timer||spinning)return;refreshing=true;const version=epoch;
  try{
   const response=await api(staff?'staff':'player','state');if(disposed||spinning||timer||version!==epoch)return;
   state=staff?{...response,rules:state?.rules}:response;syncClock();
   if(staff){updateReport(true);wrap.querySelector('.merkur-staff-awards')?.replaceWith(staffAwards());wrap.querySelector('.merkur-staff-history')?.replaceWith(staffHistory());}
   else if(!timer)renderPlayer();
  }catch{if(staff&&!disposed&&state&&epoch===version){delete state.kavo_report;updateReport();}}finally{refreshing=false;}
 }
 async function load(){
  if(disposed)return;
  notice.textContent='Duke ngarkuar…';notice.classList.remove('merkur-error');
  try{const result=staff?await Promise.all([api('staff','state'),api('rules','state')]).then(([base,rules])=>({...base,rules})):await api('player','state');if(disposed)return;state=result;syncClock();notice.textContent='';staff?renderStaff():renderPlayer();}catch(e){if(!disposed)fail(e);}
 }
 function frame(){wrap.replaceChildren(notice);}
 let turboVersion=0,turboTick=null;
 function turboNight(){
  clearInterval(turboTick);
  const version=++turboVersion;
  const start=Date.parse('2026-12-26T23:30:00+01:00'),end=start+1800000;
  const clock=()=>now()+serverOffset;
  if(!state.server_time||clock()<start||clock()>=end+3*3600000)return;
  const panel=node('section',{class:'merkur-turbo','aria-label':'Turbo Night',style:'background:linear-gradient(115deg,#20161f,#661523);color:white;border-radius:18px;padding:18px;margin-bottom:24px;overflow-wrap:anywhere'});
  panel.hidden=true;wrap.append(panel);
  const alive=()=>!disposed&&version===turboVersion;
  const title=node('h2',{style:'font-size:22px;margin:0;color:white'},'⚡ Turbo Night');
  const time=node('strong',{style:'color:#ffda80;font-variant-numeric:tabular-nums;white-space:nowrap'});
  const top=node('div',{style:'display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px'},title,time);
  const text=node('p',{role:'status',style:'margin:8px 0 10px;color:white;font-size:15px'});
  const button=(label,fn)=>{
   const btn=node('button',{type:'button',class:'merkur-primary',style:'background:#ffdb82;color:#291323;font-weight:750;border:0;border-radius:12px;padding:12px 18px;min-height:46px;cursor:pointer'},label);
   btn.addEventListener('click',()=>{if(!btn.disabled&&alive()){btn.disabled=true;void fn();}});return btn;
  };
  const rules=()=>node('details',{style:'margin-top:10px;font-size:14px'},node('summary',{style:'cursor:pointer'},'Kushtet e pjesëmarrjes'),node('div',{style:'padding-top:6px'},'Një hyrje falas për profil të verifikuar. Duhet të jesh jashtë tavolinës kur regjistrohesh dhe kur përzgjidhen fituesit. Pas mbylljes zgjidhen rastësisht deri në 3 lojtarë të ndryshëm. Secili fiton një distinktiv virtual Kavo që skadon më 27 dhjetor në 03:00. Rrotullimet e zakonshme nuk ndikojnë në short.'));
  let busy=false;
  async function check(join=false){
   if(!alive()||busy)return;
   busy=true;
   clearInterval(turboTick);
   try{
    const data=await api('turbo',join?'join':'state');
    if(!alive())return;
    if(data.status==='closed'){panel.remove();return;}
    const open=Date.parse(data.server_time)<end;
    const labels={
     ready:'3 Kavo · 23:30–00:00. Regjistrohu falas. Kavo skadon në 03:00.',
     entered:'✓ Hyrja jote u regjistrua. Rezultati shfaqet pas mbylljes. Kavo skadon në 03:00.',
     verify:'Verifiko identitetin për të marrë pjesë.',
     seated:open?(data.registered?'Hyrja është regjistruar. Nuk mund të fitosh nëse je ulur në tavolinë në momentin e shortit.':'Nuk mund të regjistrohesh kur je ulur në tavolinë.'):'Nuk more pjesë në short pasi ishe ulur në tavolinë.',
     pending:'Hyrja është regjistruar. Po pritet rezultati i shortit.',
     ineligible:'Profili nuk i plotësonte kushtet në momentin e shortit.',
     won:'👑 Fitove një Kavo! Afati i përdorimit mbaron në 03:00 më 27 dhjetor.',
     missed:'Shorti përfundoi. Këtë herë nuk fitove Kavo.'
    };
    if(!Object.hasOwn(labels,data.status))throw Error('status');
    text.textContent=labels[data.status];time.textContent='';
    panel.hidden=false;panel.replaceChildren(top,text);
    if(data.status==='ready')panel.append(button('Merr pjesë falas',()=>check(true)));
    if(open&&data.status==='seated')panel.append(button('Rikontrollo statusin',()=>check()));
    if(open)panel.append(rules());
    if(open){
     const until=now()+Math.max(0,end-Date.parse(data.server_time));
     const tick=()=>{
      if(!alive())return;
      const left=Math.ceil((until-now())/1000);
      if(left<=0){clearInterval(turboTick);panel.replaceChildren(top);time.textContent='Hyrjet u mbyllën';void check();return;}
      time.textContent=Math.floor(left/60)+':'+String(left%60).padStart(2,'0')+' për hyrje';
     };
     turboTick=setInterval(tick,1000);busy=false;tick();
    }else if(data.status==='pending')turboTick=setInterval(()=>void check(),5000);
   }catch{
    if(!alive())return;
    time.textContent='';text.textContent='Nuk u konfirmua statusi i hyrjes. Kontrolloje përsëri.';
    panel.hidden=false;panel.replaceChildren(top,text,button('Rikontrollo',()=>check()));
   }finally{busy=false;}
  }
  void check();
 }
 let liveTick=null, turboRequest=null, turboEvent=null;
 function liveWheel(data){
  const t=data.turbo;
  if(turboEvent!==t.id){turboEvent=t.id;turboRequest=null;notice.textContent='';}
  if(t.last?.request_id===turboRequest)turboRequest=null;
  const segments=[];
  for(let i=0;i<Math.max(3,t.badges.length);i++){
   const badge=t.badges[i%t.badges.length];
   segments.push({...badge,tone:i%2?'#a01631':'#cf2340'},{id:'miss',title:'Herën tjetër',symbol:'sparkles',tone:'#211624'});
  }
  const target=result=>{
   const options=segments.map((v,i)=>v.id===(result.won?result.id:'miss')?i:-1).filter(i=>i>=0);
   return options[parseInt(result.request_id.slice(-4),16)%options.length];
  };
  const shell=node('section',{class:'mt-live','aria-label':'Turbo Night'});
  const counter=node('strong',{class:'mt-counter'});
  const header=node('div',{class:'mt-bar'},node('h2',{},'⚡ Turbo Night'),counter);
  const svg=drawWheel(segments,doc);
  let angle=t.last?wheelRotation(target(t.last),segments.length)%360:0;
  svg.style.transform='rotate('+angle+'deg)';
  const button=node('button',{type:'button',class:'merkur-spin','aria-label':'Rrotullo Turbo Night'},node('span',{},'⚡'),node('strong',{},'TURBO'));
  const box=node('div',{class:'merkur-wheel-box'},node('span',{class:'merkur-pointer','aria-hidden':'true'}),svg,button);
  const result=node('div',{class:'mt-result',role:'status'});
  const status=node('p',{class:'mt-msg'});
  const labels={verify:'Verifiko identitetin për të marrë pjesë.',seated:'Nuk mund të marrësh pjesë kur je ulur në tavolinë.',won:'Një çmim për lojtar në këtë event.',closed:'Rrotullimet Turbo janë mbyllur.',limit:'I kreve rrotullimet për këtë event.'};
  if(t.last?.won)result.append(node('strong',{},'Fitove '+t.last.title+'!'),node('div',{},t.last.redeemed_at?'Çmimi u përdor.':'Përdore deri më '+formatExpiry(t.expires_at)));
  else if(t.last)result.append(node('strong',{},'Këtë herë nuk fitove.'));
  const info=node('div',{class:'mt-info'},result,status);
  if(t.reason==='verify'){
   const verify=node('button',{type:'button',class:'mt-main'},'Verifiko identitetin');verify.addEventListener('click',onVerify);info.append(verify);
  }
  if(t.reason==='seated'){
   const again=node('button',{type:'button',class:'mt-minor'},'Rikontrollo statusin');again.addEventListener('click',()=>void refresh());info.append(again);
  }
  info.append(node('div',{class:'mt-prizes'},t.badges.map(b=>node('span',{},(SYMBOLS[b.symbol]||'✨')+' '+b.title))),
   node('p',{class:'mt-note'},'Një rrotullim falas çdo '+t.gap+' min. Çmimet skadojnë më '+formatExpiry(t.expires_at)+'.'),
   node('details',{},node('summary',{},'Kushtet e Turbo Night'),node('p',{},'Vetëm për lojtarët e verifikuar që nuk janë ulur në tavolinë. Çmimet hapen në momente të rastësishme. Fiton rrotullimi i parë i vlefshëm pas hapjes së secilit çmim. Lejohet një fitore për lojtar. Rrotullimet Turbo nuk prekin progresin normal. Distinktivet janë virtuale dhe pa vlerë monetare.')));
  shell.append(header,node('div',{class:'merkur-play-layout'},box,info));
  wrap.append(shell,personalHistory(data.history||[]));
  const remaining=ms=>{const s=Math.max(0,Math.ceil(ms/1000));return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');};
  let retry=0;
  function tick(){
   const stamp=now()+serverOffset;
   const left=Date.parse(t.ends_at)-stamp,wait=Date.parse(t.ready_at)-stamp;
   counter.textContent=remaining(left);
   if(spinning||timer||disposed)return;
   button.disabled=!!t.reason||left<=0||wait>0;
   status.textContent=left<=0?'Turbo Night përfundoi.':t.reason==='wait'?'Rrotullimi tjetër pas '+remaining(wait):labels[t.reason]||'Shtyp TURBO për të rrotulluar.';
   if((left<=0||(t.reason==='wait'&&wait<=0))&&stamp>=retry){retry=stamp+2000;void refresh();}
  }
  button.addEventListener('click',async()=>{
   if(button.disabled||disposed||spinning||timer||t.reason||now()+serverOffset>=Date.parse(t.ends_at))return;
   spinning=true;epoch++;button.disabled=true;notice.textContent='';notice.classList.remove('merkur-error');
   status.textContent='Duke rrotulluar…';
   try{
    turboRequest=turboRequest||crypto.randomUUID();
    const response=await api('player','turbo:'+t.id,{request_id:turboRequest});
    if(disposed)return;
    const outcome=response.turbo?.last;
    if(!outcome||outcome.request_id!==turboRequest)throw Error('Po rifreskohet rezultati.');
    state=response;syncClock();turboRequest=null;
    const ms=reducedMotion()?0:Math.max(0,Math.min(2400,Date.parse(t.ends_at)-now()-serverOffset-60));
    void svg.getBoundingClientRect();svg.style.transition=ms?'transform '+ms+'ms cubic-bezier(.12,.72,.12,1)':'none';
    svg.style.transform='rotate('+wheelRotation(target(outcome),segments.length,angle)+'deg)';
    spinning=false;timer=setTimeout(()=>{timer=null;if(!disposed)renderPlayer();},ms+25);
   }catch(err){
    spinning=false;if(disposed)return;fail(err);await refresh();
    if(!disposed&&state?.turbo?.last?.request_id&&state.turbo.last.request_id!==t.last?.request_id)notice.textContent='';
    if(!disposed&&state===data)tick();
   }
  });
  liveTick=setInterval(tick,250);tick();
 }
 function renderPlayer(){
  clearInterval(liveTick);clearInterval(turboTick);clearTimeout(expiryTimer);
  const keepRulesOpen=wrap.querySelector('.merkur-kavo-rules')?.open===true;
  frame();
  if(state.turbo){turboVersion++;liveWheel(state);return;}
  if(turboEvent){turboEvent=null;turboRequest=null;notice.textContent='';rotation=0;}
  turboNight();const data=state,badges=wheelSectors(data.badges||[]);
  const goals=data.period?(data.progress||[]).filter(item=>item.required>1):[];
  const heading=node('div',{class:'merkur-intro'},node('span',{class:'merkur-eyebrow'},'1 RROTULLIM FALAS ÇDO ORË'),node('h2',{},goals.length?'Si fitohen çmimet?':'Rrotullo Merkurin'));
  if(data.kavo_wheel){
   const rules=node('details',{class:'merkur-kavo-rules',style:'text-align:left;font-size:14px;line-height:1.45;margin:10px 0;color:#25445b'},
    node('summary',{style:'cursor:pointer;font-weight:700'},'Si fitohet 1 Kavo në rrotë?'),
    node('p',{},'Për çdo 120 pikë të shpenzuara nga të gjithë lojtarët, hapen dy çmime nga 1 Kavo në dy momente të rastësishme. Çmimet e padhëna ruhen.'),
    node('p',{},'Mund të fitosh direkt në rrotën normale, falas, me bonus ose me 1 pikë. Vetëm rrotullimet me pikë rrisin totalin.'),
    node('p',{},'Kur ka çmim të hapur, ke një mundësi për grup në rrotullimin e parë që përndryshe do të dilte pa çmim, bonus ose progres. Rrotullimet e tjera nuk japin mundësi shtesë për të njëjtin grup.'),
    node('p',{},'Shansi për atë mundësi është 1 në 6 sot, 2 në 6 pas 15 ditësh larg tavolinës dhe deri në 3 në 6 pas 30 ditësh. Rritet çdo ditë të plotë. Nëse nuk je ulur ende, koha llogaritet nga regjistrimi. Distinktivi vlen 36 orë.'));
   rules.open=keepRulesOpen;heading.append(rules);
  }
  if(goals.length){
   const rules=node('div',{class:'merkur-hit-rules'});
   for(const item of goals){
    rules.append(node('div',{},node('strong',{},item.title),node('span',{},'E fiton kur të bie ',node('b',{},item.required+' herë'),'.')));
   }
   heading.append(rules,node('p',{},'Daljet numërohen brenda të njëjtit promocion. Nuk ka nevojë të jenë radhazi.'));
  }
  const layout=node('div',{class:'merkur-play-layout'}),wheelBox=node('div',{class:'merkur-wheel-box'}),pointer=node('span',{class:'merkur-pointer','aria-hidden':'true'});let svg=drawWheel(badges,doc);
  if(data.today){const index=badges.findIndex(b=>b.id===spinSegment(data.today));if(index>=0)rotation=wheelRotation(index,badges.length,0)%360;else rotation=0;svg.style.transform='rotate('+rotation+'deg)';}
  const needsVerification=data.verified!==true||data.verification_required===true;
  const spin=node('button',{type:'button',class:'merkur-spin','aria-label':needsVerification?'Verifikimi i identitetit kërkohet':'Rrotullo Merkurin falas'},node('span',{'aria-hidden':'true'},'✦'),node('strong',{},needsVerification?'Verifikohu':availableSpins(data)>0?'Rrotullo':'Në pritje'));
  spin.disabled=availableSpins(data)<=0||!badges.length||data.can_spin===false;
  wheelBox.append(pointer,svg,spin);
  const details=node('div',{class:'merkur-details'}),result=node('div',{'aria-live':'polite','aria-atomic':'true'});
  if(data.today&&!isExpired(data.today))result.append(award(data.today,'REZULTATI I FUNDIT'));
  if(needsVerification){
   const verify=node('button',{type:'button',class:'merkur-primary merkur-verify'},'Verifiko identitetin');
   verify.addEventListener('click',()=>{if(!disposed)onVerify();});
   details.append(node('div',{class:'merkur-verification',role:'status'},node('p',{},'Verifiko identitetin për të rrotulluar Merkurin.'),verify));
  }
  const paid=node('button',{type:'button',class:'merkur-primary merkur-point-spin'},'Rrotullo me 1 pikë');
  const showPoints=!needsVerification&&Number.isFinite(data.points_balance);
  paid.disabled=!showPoints||data.can_spin_point!==true||availableSpins(data)>0||!badges.length;
  if(showPoints){
   const balance=node('div',{class:'merkur-point-balance','aria-live':'polite'},node('span',{},'Bilanci yt'),node('strong',{},data.points_balance+' pikë'));
   const panel=node('div',{class:'merkur-point-box'},balance);
   if(availableSpins(data)===0)panel.append(paid);
   details.append(panel);
  }
  details.append(result);
  if(!needsVerification)details.append(node('p',{class:'merkur-spin-balance','aria-live':'polite'},'Rrotullime falas: '+String(availableSpins(data))));
  if(!needsVerification&&data.daily_spin_available===false&&data.next_spin_at){
   details.append(node('p',{class:'merkur-next'},'Rrotullimi tjetër falas më ',node('time',{datetime:data.next_spin_at},formatExpiry(data.next_spin_at))));
  }
  if(data.period&&data.progress?.length){
   const section=node('section',{class:'merkur-progress'},node('h3',{},'Daljet e mia'),node('small',{},'Deri më '+formatExpiry(data.period.ends_at)));
   for(const item of data.progress){
    const status=item.hits>=item.required?' · Fituar':'';
    section.append(node('div',{},node('span',{},item.title),node('strong',{},item.hits+'/'+item.required+status)));
   }
   section.append(node('small',{},'Daljet nisin nga zero me promocionin tjetër.'));
   details.append(section);
  }else if(!data.period&&!data.kavo_wheel)details.append(node('p',{class:'merkur-muted'},'Nuk ka promocion aktiv. Daljet për çmime nuk mblidhen.'));
  details.append(node('p',{class:'merkur-fineprint'},'Përdor fillimisht rrotullimet falas. Çdo rrotullim shtesë kushton 1 pikë dhe nuk shtyn orarin e rrotullimit falas. Distinktivet janë simbole virtuale pa vlerë monetare.'),legend(badges));
  layout.append(wheelBox,details);const history=personalHistory(data.history||[]);wrap.append(heading,layout,history);scheduleExpiry();
  spin.addEventListener('click',()=>play(false));
  paid.addEventListener('click',()=>play(true));
  async function play(withPoint){
   if((withPoint?paid:spin).disabled||disposed||spinning||timer||state!==data||state?.verified!==true||state?.verification_required===true)return;
   paid.disabled=true;
   spinning=true;epoch++;clearTimeout(expiryTimer);spin.disabled=true;notice.textContent='Duke rrotulluar Merkurin…';notice.classList.remove('merkur-error');
   try{
    const requestId=withPoint?(pendingPointRequest??=crypto.randomUUID()):(pendingSpinRequest??=crypto.randomUUID());
    const response=await api('player',withPoint?'spin_point':'spin',{request_id:requestId});if(disposed)return;
    if(withPoint)pendingPointRequest=null;else pendingSpinRequest=null;
    spinning=false;state=response;syncClock();
    if(response.already_spun){notice.textContent='Ky rrotullim është regjistruar tashmë.';renderPlayer();return;}
    const responseBadges=wheelSectors(response.badges),index=responseBadges.findIndex(b=>b.id===spinSegment(response.today));
    if(index<0)throw Error('Rifresko për të parë distinktivin e ruajtur.');
    const next=drawWheel(responseBadges,doc);svg.replaceWith(next);svg=next;svg.style.transform='rotate('+rotation+'deg)';
    const duration=reducedMotion()?0:3900;
    // Establish the initial transform before the transition. No local draw is used.
    void svg.getBoundingClientRect();svg.style.transition=duration?'transform 3.9s cubic-bezier(.12,.72,.12,1)':'none';
    rotation=wheelRotation(index,responseBadges.length,rotation);svg.style.transform='rotate('+rotation+'deg)';
    timer=setTimeout(()=>{timer=null;if(disposed)return;notice.textContent=partial(response.today)?'Dalja u regjistrua.':isFreeSpin(response.today)?'Fitove 2 rrotullime falas!':response.today.won===false?'Rrotullimi u regjistrua.':'Distinktivi u ruajt në profilin tënd.';renderPlayer();},duration+30);
   }catch(error){
    if(disposed)return;
    spinning=false;fail(error);
    // A lost response may already have committed the draw: read it back.
    const requestId=withPoint?pendingPointRequest:pendingSpinRequest;
    spinning=true;
    try{
     const recovered=await api('player','state');if(disposed)return;
     const saved=requestId&&[recovered.today,...(recovered.history||[])].some(item=>item?.request_id===requestId);
     if(saved){if(withPoint)pendingPointRequest=null;else pendingSpinRequest=null;}
     state=recovered;syncClock();renderPlayer();
     notice.textContent=saved?'Rrotullimi u ruajt.':error.message;
     if(saved)notice.classList.remove('merkur-error');
    }catch{if(!disposed)renderPlayer();}
    finally{spinning=false;}
   }
  }
 }
 let reportVersion=0;
 const reportDate=new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Europe/Tirane'});
 function updateReport(passive=false){
  const panel=wrap.querySelector('.mk-report'),r=state?.kavo_report;
  if(!panel)return;
  if(passive&&r&&!panel.hidden&&panel.dataset.revision===[r.points,r.won,r.used,r.expired,r.waiting,r.counted].join('-')&&panel.querySelector('details[open]')&&panel.querySelectorAll('.mk-winner').length>5)return;
  const version=++reportVersion;
  if(!r){panel.hidden=true;panel.replaceChildren();return;}
  panel.hidden=false;
  panel.dataset.revision=[r.points,r.won,r.used,r.expired,r.waiting,r.counted].join('-');
  const opened=panel.querySelector('details')?.open===true;
  const refreshButton=node('button',{type:'button',class:'merkur-text'},'Rifresko');
  const header=node('div',{class:'mk-head'},node('div',{},node('span',{class:'merkur-eyebrow'},'ADMINISTRATOR'),node('h2',{},'Raporti i rrotës')),refreshButton);
  const metric=(value,label)=>node('div',{},node('strong',{},String(value)),node('span',{},label));
  const metrics=node('div',{class:'mk-totals'},metric(r.points,'Pikë të mbledhura'),metric(r.won,'Kavo të fituara'));
  const line=node('p',{class:'mk-info'},'Që nga aktivizimi i çmimit «1 Kavo»');
  const summary=node('div',{class:'mk-states'},metric(r.won-r.used-r.expired,'Aktive'),metric(r.used,'Të përdorura'),metric(r.expired,'Të skaduara'));
  const pending=node('p',{class:'mk-info'},'Grupi aktual · '+(r.counted%120)+' / 120 pikë',node('br'),'Kavo të hapura pa fitues · '+r.waiting);
  const status=node('p',{class:'mk-message',role:'status'});
  const list=node('div',{class:'mk-list'}),more=node('button',{type:'button',class:'merkur-primary'},'Shfaq më shumë');
  const details=node('details',{},node('summary',{},'Fituesit e «1 Kavo»'),list,more);
  details.open=opened;
  const fill=items=>{
   for(const item of items){
    const type={point:'Me 1 pikë',free:'Falas',bonus:'Bonus'}[item.spin_type];
    const label={available:'Aktive',used:'E përdorur',expired:'E skaduar'}[item.status];
    const info=node('div',{},node('strong',{},item.alias||item.full_name||'Lojtar'));
    if(item.alias&&item.full_name&&item.alias!==item.full_name)info.append(node('small',{},item.full_name));
    info.append(node('small',{},reportDate.format(new Date(item.spun_at)).replaceAll('/','.')+' · '+type));
    list.append(node('div',{class:'mk-winner'},info,node('span',{},label)));
   }
  };
  let cursor=r.next;
  fill(r.winners);
  if(!r.winners.length)list.append(node('p',{class:'mk-info'},'Ende nuk ka fitues.'));
  more.hidden=!cursor;
  async function loadReport(append){
   if(disposed||version!==reportVersion||refreshButton.disabled)return;
   refreshButton.disabled=more.disabled=true;status.textContent='Duke ngarkuar…';
   try{
    const page=await api('staff','kavo_report',append?{before:cursor}:{});
    if(disposed||version!==reportVersion)return;
    if(!append||page.won!==r.won||page.used!==r.used||page.expired!==r.expired){
     const latest=append?await api('staff','kavo_report',{}):page;
     if(!disposed&&version===reportVersion){state.kavo_report=latest;updateReport();}
     return;
    }
    fill(page.winners);cursor=page.next;more.hidden=!cursor;status.textContent='';
   }catch(error){
    if(!disposed&&version===reportVersion){panel.replaceChildren(node('p',{role:'alert'},error.message),refreshButton);}
   }finally{refreshButton.disabled=more.disabled=false;}
  }
  refreshButton.addEventListener('click',()=>loadReport(false));
  more.addEventListener('click',()=>loadReport(true));
  panel.replaceChildren(header,line,metrics,summary,pending);
  if(r.points!==r.counted)panel.append(node('p',{role:'alert'},'Numëruesi nuk përputhet me pikët e shpenzuara. Kërkohet kontroll.'));
  panel.append(details,status);
 }
 function renderStaff(){
  frame();const data=state;
  wrap.append(node('section',{class:'mk-report','aria-label':'Raporti i rrotës',hidden:''}),staffAwards());updateReport();
  if(state.rules?.turbo)wrap.append(turboPanel({node,api,badges:data.badges,data:state.rules.turbo,formatExpiry,now:()=>now()+serverOffset,onChange:value=>{state.rules.turbo=value;}}));
  wrap.append(createRulesPanel({document:doc,data:state.rules,badges:data.badges,api,onChange:next=>{state.rules=next;}}));
  wrap.append(node('div',{class:'merkur-intro'},node('span',{class:'merkur-eyebrow'},'MENAXHIMI NGA STAFI'),node('h2',{},'Distinktivet e Merkurit'),node('p',{},'Vendos emrat dhe simbolet virtuale që administratori mund të përdorë në periudhat e fitimit. Deri në 8 aktive.')));
  const stat=node('div',{class:'merkur-staff-stat'},node('strong',{},String(data.today_count)),node('span',{},'rrotullime sot'));
  const form=node('form',{class:'merkur-form'}),title=node('input',{name:'title',required:'',maxlength:48,minlength:2,placeholder:'P.sh. Ylli i ditës',autocomplete:'off'}),symbol=node('select',{name:'symbol'}),enabled=node('input',{type:'checkbox',name:'enabled',checked:true}),save=node('button',{type:'submit',class:'merkur-primary'},'Shto distinktiv'),cancel=node('button',{type:'button',class:'merkur-text'},'Anulo ndryshimin');let editing=null;
  for(const [key,icon]of Object.entries(SYMBOLS))symbol.append(node('option',{value:key},icon+' '+({star:'Yll',crown:'Kurorë',heart:'Zemër',sparkles:'Shkëlqim',sun:'Diell',moon:'Hënë',diamond:'Diamant',clap:'Duartrokitje'}[key])));
  cancel.hidden=true;
  form.append(node('label',{},'Emri i distinktivit',title),node('label',{},'Simboli',symbol),node('label',{class:'merkur-check'},enabled,'Aktiv në rrotë'),node('div',{class:'merkur-form-actions'},save,cancel));
  const reset=()=>{editing=null;form.reset();enabled.checked=true;save.textContent='Shto distinktiv';cancel.hidden=true;};cancel.addEventListener('click',reset);
  const cards=node('div',{class:'merkur-badge-grid'});
  for(const badge of data.badges){
   const edit=node('button',{type:'button',class:'merkur-text'},'Ndrysho');
   edit.addEventListener('click',()=>{editing=badge;title.value=badge.title;symbol.value=badge.symbol;enabled.checked=badge.enabled;save.textContent='Ruaj ndryshimin';cancel.hidden=false;title.focus();});
   cards.append(node('article',{class:'merkur-badge-card'+(badge.enabled?'':' merkur-disabled')},node('span',{class:'merkur-badge-icon','aria-hidden':'true'},SYMBOLS[badge.symbol]||'✨'),node('strong',{},badge.title),node('small',{},badge.enabled?'Aktiv':'Joaktiv'),edit));
  }
  if(!data.badges.length)cards.append(node('p',{class:'merkur-muted'},'Shto distinktivin e parë që lojtarët të mund të rrotullojnë.'));
  form.addEventListener('submit',async event=>{
   event.preventDefault();save.disabled=true;notice.textContent='Duke ruajtur…';notice.classList.remove('merkur-error');
   try{const response=await api('staff','save',{id:editing?.id||null,expected_updated_at:editing?.updated_at||null,title:title.value.trim(),symbol:symbol.value,enabled:enabled.checked});if(disposed)return;state={...response,rules:state.rules};renderStaff();notice.textContent='Distinktivi u ruajt.';}catch(e){if(!disposed){fail(e);save.disabled=false;}}
  });
  wrap.append(stat,form,cards,node('p',{class:'merkur-fineprint'},'Vetëm distinktive virtuale pa vlerë monetare. Ndryshimet nuk ndryshojnë periudhat dhe rezultatet e ruajtura.'));
  wrap.append(staffHistory());
 }
 wrap.append(notice);void load();
 return {element:wrap,reload:load,refresh,dispose(){disposed=true;clearInterval(liveTick);clearInterval(turboTick);clearTimeout(timer);clearTimeout(expiryTimer);},get state(){return state;}};
}

if(typeof window!=='undefined'&&['/stafi/','/regjister/'].some(path=>location.pathname.startsWith(path))){
 const staff=location.pathname.startsWith('/stafi/'),config=window.APC_CONFIG,storageKey=staff?'apc.staff.auth.v1':'apc.portal.auth.v1';
 let dialog=null,view=null,owner='';
 const session=()=>{try{const s=JSON.parse(localStorage.getItem(storageKey)||'null');return s?.user?.id&&s.access_token&&s.expires_at>Date.now()/1000+15?s:null;}catch{return null;}};
 function close(){view?.dispose();view=null;dialog?.close();dialog?.remove();dialog=null;}
 async function api(kind,action,data){
  const s=session(),actor=owner;if(!s||s.user.id!==actor)throw Error('Hyr përsëri në llogarinë tënde.');
  const response=await fetch(config.supabaseUrl+'/rest/v1/rpc/'+({turbo:'apc_turbo_20261227',staff:'apc_merkur_staff',rules:'apc_merkur_rules',player:'apc_merkur_player_v2'}[kind]),{method:'POST',cache:'no-store',headers:{apikey:config.supabasePublicKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify(kind==='turbo'?{p_join:action==='join'}:kind==='player'?{p_action:action,p_request_id:data?.request_id||null}:{p_action:action,p_data:data||{}})});
  const result=await response.json().catch(()=>null);if(!response.ok)throw Error(result?.message||'Nuk u përfundua. Provo përsëri.');
  if(session()?.user.id!==actor||owner!==actor)throw Error('Llogaria ka ndryshuar.');return result;
 }
 function open(){
  if(!session())return;
  close();owner=session().user.id;
  dialog=document.createElement('dialog');dialog.className='merkur-dialog';dialog.setAttribute('aria-labelledby','merkur-dialog-title');
  const header=document.createElement('header');header.className='merkur-dialog-header';
  const brand=document.createElement('div');const mark=document.createElement('span');mark.className='merkur-brand-mark';mark.textContent='✦';mark.setAttribute('aria-hidden','true');const title=document.createElement('h1');title.id='merkur-dialog-title';title.textContent='Rrotullo Merkurin';brand.append(mark,title);
  const exit=document.createElement('button');exit.type='button';exit.className='merkur-close';exit.setAttribute('aria-label','Mbyll Rrotullo Merkurin');exit.textContent='×';exit.addEventListener('click',close);
  header.append(backToPromotions('wheel',close),brand,exit);dialog.append(header);view=createMerkurView({staff,api,onVerify:()=>{const profile=[...document.querySelectorAll('.bottom-nav button,.sidebar nav button')].find(button=>button.textContent.trim()==='Profili');if(profile){close();profile.click();}}});dialog.append(view.element);document.body.append(dialog);
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();});dialog.showModal();
 }
 let windowSlot=null,slotOffset=0,slotPending=false,slotTimer=null;
 async function syncSlot(){
  if(staff||!session()||slotPending||document.visibilityState==='hidden')return;
  slotPending=true;
  try{
   const data=await api('player','turbo_window');windowSlot=data.window;slotOffset=Date.parse(data.server_time)-Date.now();
   clearTimeout(slotTimer);
   const now=Date.now()+slotOffset;
   const next=windowSlot&&[Date.parse(windowSlot.starts_at),Date.parse(windowSlot.ends_at)].find(t=>t>now);
   if(next&&next-now<=2147483000)slotTimer=setTimeout(()=>{updateTurbo();void syncSlot();if(dialog?.open)void view?.refresh();},next-now+25);
   updateTurbo();
  }catch{}finally{slotPending=false;}
 }
 function updateTurbo(){
  const stamp=Date.now()+slotOffset;
  setTurbo(!staff&&windowSlot&&stamp>=Date.parse(windowSlot.starts_at)&&stamp<Date.parse(windowSlot.ends_at));
 }
 registerPromotion('wheel',{
  order:1,icon:'mp-wheel',symbol:'✦',name:'Rrotullo Merkurin',
  player:'Rrota dhe distinktivët e mi',staff:'Rrota, çmimet dhe Turbo Night',open,
  onAccount(id){
   close();owner=id;windowSlot=null;clearTimeout(slotTimer);updateTurbo();
   if(id)void syncSlot();
  }
 });
 function syncWheel(){
  if(document.hidden||!owner)return;
  updateTurbo();void syncSlot();if(dialog?.open)void view?.refresh();
 }
 window.addEventListener('focus',syncWheel);
 window.addEventListener('pagehide',close);
 document.addEventListener('visibilitychange',syncWheel);
 setInterval(syncWheel,30000);
}
