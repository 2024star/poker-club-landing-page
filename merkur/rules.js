export function localInput(value=Date.now()){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Tirane',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value)).map(p=>[p.type,p.value]));
 return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}
export function weekEnd(value=Date.now()){
 const date=localInput(value).slice(0,10),d=new Date(date+'T12:00:00Z'),days=(8-d.getUTCDay())%7||7;d.setUTCDate(d.getUTCDate()+days);
 return d.toISOString().slice(0,10)+'T00:00';
}
export function createRulesPanel({document:doc=document,data,badges,api,onChange=()=>{}}){
 const symbols={star:'⭐',crown:'👑',heart:'💛',sparkles:'✨',sun:'☀️',moon:'🌙',diamond:'💎',clap:'👏'};
 const el=(tag,attrs={},...children)=>{const e=doc.createElement(tag);for(const [key,value]of Object.entries(attrs)){if(key==='class')e.className=value;else if(key==='value')e.value=value;else e.setAttribute(key,String(value));}for(const child of children.flat())if(child!==null&&child!==undefined)e.append(typeof child==='string'?doc.createTextNode(child):child);return e;};
 const root=el('section',{class:'merkur-rules'});let current={can_manage:false,verified_players:[],periods:[],...(data||{})},pending=false;
 const format=value=>new Intl.DateTimeFormat('sq-AL',{timeZone:'Europe/Tirane',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(value));
 async function mutate(action,payload,notice){
  if(pending)return;pending=true;notice.textContent='Duke ruajtur…';notice.classList.remove('merkur-error');
  try{const response=await api('rules',action,payload);current=response;onChange(response);render();root.querySelector('[role=status]').textContent=action==='delete'?'Promocioni u fshi nga lista. Fituesit dhe çmimet u ruajtën.':'Ndryshimet u ruajtën.';}
  catch(error){notice.textContent=error.message||'Nuk u ruajt. Provo përsëri.';notice.classList.add('merkur-error');}
  finally{pending=false;}
 }
 function render(){
  root.replaceChildren();const notice=el('p',{class:'merkur-status',role:'status','aria-live':'polite'});
  root.append(el('div',{class:'merkur-rules-heading'},el('span',{class:'merkur-eyebrow'},'KONTROLLI I FITUESVE'),el('h3',{},'Cili fiton, çfarë dhe kur'),el('p',{},'Një rrotullim falas çdo orë, plus bonuset. Lojtari fiton Biletën 10M kur i bie 3 herë dhe Kavo kur i bie 2 herë. Daljet duhet të jenë brenda të njëjtit promocion, edhe nëse nuk janë radhazi. Maksimumi një distinktiv për lojtar në të njëjtën periudhë.')),notice);
  if(current.can_manage){
   const form=el('form',{class:'merkur-form merkur-period-form'}),title=el('input',{name:'period_title',required:'',maxlength:80,placeholder:'P.sh. Distinktivet e kësaj jave'}),mode=el('select',{name:'period_mode'}),start=el('input',{name:'period_start',type:'datetime-local',required:'',value:localInput()}),end=el('input',{name:'period_end',type:'datetime-local',required:'',value:weekEnd()});
   mode.append(el('option',{value:'random',selected:''},'Rastësor gjatë periudhës'),el('option',{value:'manual'},'Fituesit i cakton administratori'));
   const preset=el('button',{type:'button',class:'merkur-text'},'Këtë javë');preset.addEventListener('click',()=>{start.value=localInput();end.value=weekEnd();});
   form.append(el('label',{class:'merkur-wide'},'Emri i periudhës',title),el('label',{class:'merkur-wide'},'Mënyra e përzgjedhjes',mode),el('label',{},'Fillon · ora e Shqipërisë',start),el('label',{},'Mbaron · ora e Shqipërisë',end),preset);
   const quantities=el('fieldset',{class:'merkur-prize-quantities'});quantities.append(el('legend',{},'Sa fitues për secilin distinktiv?'));
   const active=badges.filter(b=>b.enabled);
   for(const badge of active)quantities.append(el('label',{},el('span',{},(symbols[badge.symbol]||'✨')+' '+badge.title),el('input',{type:'number',min:0,max:current.verified_players.length,step:1,value:0,'data-prize-id':badge.id,'aria-label':'Numri i fituesve për '+badge.title})));
   if(!active.length)quantities.append(el('p',{class:'merkur-muted'},'Shto dhe aktivizo një distinktiv më poshtë.'));
   const save=el('button',{type:'submit',class:'merkur-primary'},'Krijo periudhën');save.disabled=!active.length||!current.verified_players.length;
   const count=el('p',{class:'merkur-fineprint'},'Kandidatët: të gjithë '+current.verified_players.length+' lojtarët e verifikuar. Shuma e sasive është kufiri maksimal i fituesve.');
   form.append(quantities,count,save);
   form.addEventListener('submit',event=>{event.preventDefault();if(pending)return;const prizes=[...form.querySelectorAll('[data-prize-id]')].map(input=>({badge_id:input.dataset.prizeId,quantity:Number(input.value)})).filter(p=>p.quantity>0);
    if(!prizes.length||prizes.some(p=>!Number.isInteger(p.quantity))){notice.textContent='Vendos të paktën një fitues dhe sasi të plota.';notice.classList.add('merkur-error');return;}
    void mutate('create',{title:title.value.trim(),mode:mode.value,starts_local:start.value,ends_local:end.value,prizes},notice);
   });
   root.append(form,el('p',{class:'merkur-fineprint'},'Rastësor: momentet e fitimit shpërndahen privatisht brenda afatit. Caktim manual: fiton lojtari i caktuar kur rrotullon. Kuotat e pashfrytëzuara skadojnë në fund.'));
  }else root.append(el('p',{class:'merkur-muted'},'Vetëm llogaria e administratorit përcakton fituesit dhe periudhat.'));
  const list=el('div',{class:'merkur-period-list'}),names=new Map(current.verified_players.map(p=>[p.id,p.alias||p.full_name]));
  for(const period of current.periods||[]){
   const live=period.status==='active'&&Date.parse(period.ends_at)>Date.now(),status=period.status==='cancelled'?'E mbyllur':Date.parse(period.ends_at)<=Date.now()?'E përfunduar':Date.parse(period.starts_at)>Date.now()?'E planifikuar':'Aktive';
   const card=el('article',{class:'merkur-period-card'});card.append(el('div',{class:'merkur-period-top'},el('strong',{},period.title),el('span',{},status)),el('p',{},period.mode==='manual'?'Caktim nga administratori':'Rastësor · të gjithë lojtarët e verifikuar'),el('p',{class:'merkur-muted'},format(period.starts_at)+' — '+format(period.ends_at)),el('p',{class:'merkur-period-count'},String(period.won_count)+' / '+period.winner_count+' fitues'));
   if(period.prizes?.length)card.append(el('div',{class:'merkur-prize-summary'},period.prizes.map(p=>el('span',{},(symbols[p.symbol]||'✨')+' '+p.title+' · '+p.claimed+'/'+p.quantity))));
   if(period.mode==='manual'&&current.can_manage){
    for(const slot of period.slots||[]){
     const row=el('div',{class:'merkur-manual-slot'});row.append(el('span',{},(symbols[slot.symbol]||'✨')+' '+slot.title));
     if(slot.claimed)row.append(el('strong',{},(names.get(slot.player_id)||'Lojtari')+' · E fitoi'));
     else if(live){
      const select=el('select',{'aria-label':'Cakto fituesin për '+slot.title});select.append(el('option',{value:'',...(!slot.player_id?{selected:''}:{})},'Zgjidh lojtarin'));
      for(const player of current.verified_players)select.append(el('option',{value:player.id,...(slot.player_id===player.id?{selected:''}:{})},(player.alias||player.full_name)+(player.full_name&&player.alias?' · '+player.full_name:'')));
      const assign=el('button',{type:'button',class:'merkur-text'},'Ruaj caktimin');assign.addEventListener('click',()=>void mutate('assign',{period_id:period.id,slot_id:slot.id,player_id:select.value||null,expected_updated_at:slot.updated_at},notice));row.append(select,assign);
     }else row.append(el('small',{},names.get(slot.player_id)||'Pa caktim'));
     card.append(row);
    }
   }
   if(live&&current.can_manage){const cancel=el('button',{type:'button',class:'merkur-text merkur-cancel-period'},'Mbyll periudhën');cancel.addEventListener('click',()=>void mutate('cancel',{period_id:period.id},notice));card.append(cancel);}
   if(current.can_manage && period.can_delete===true){
    const remove=el('button',{type:'button',class:'staff-delete merkur-delete-period','aria-label':'Fshi promocionin '+period.title},'Fshi promocionin');
    remove.addEventListener('click',()=>void mutate('delete',{period_id:period.id},notice));
    card.append(remove);
   }
   list.append(card);
  }
  if(!current.periods?.length)list.append(el('p',{class:'merkur-muted'},'Ende pa periudha. Administratori vendos mënyrën, datat dhe numrin e fituesve.'));
  root.append(list);
 }
 render();return root;
}

