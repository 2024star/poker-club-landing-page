export function createDemo(){
 const now=new Date().toISOString();
 const tables=[{id:'t1',name:'Tavolina 01',game:'Texas Hold’em',capacity:9},{id:'t2',name:'Tavolina 02',game:'Texas Hold’em',capacity:9},{id:'t3',name:'Tavolina 03',game:'Omaha',capacity:8}];
 const queue:any[]=[];
 for(let i=0;i<5;i++)queue.push({id:'s'+i,player_id:'s'+i,table_id:'t1',alias:'Lojtari '+String(i+6).padStart(2,'0'),status:'seated',created_at:now,seated_at:now});
 for(let i=0;i<2;i++)queue.push({id:'w'+i,player_id:'w'+i,table_id:'t2',alias:'Lojtari '+String(i+2).padStart(2,'0'),status:'waiting',created_at:now});
 return {role:null,phone:'+355 · shembull',server_time:now,network:{configured:true,allowed:true},
  me:{id:'demo-me',full_name:'Lojtar demonstrimi',alias:'Lojtari 01',phone:'Numër shembull',phone_verified:true,dob:'1990-01-01',doc_type:'id',verified:true,has_document:true,ranking_consent:true,gl_id:'DEMO-001'},
  balance:12450,points_as_of:now,tables,queue,closed_tables:[],
  board:[{id:'other',alias:'Lojtari 02',score:15800},{id:'demo-me',alias:'Lojtari 01',score:12450},{id:'third',alias:'Lojtari 03',score:9800},{id:'fourth',alias:'Lojtari 04',score:7200}],
  history:[{id:1,amount:450,note:'Ndryshim saldos · shembull',created_at:now},{id:2,amount:12000,note:'Saldo fillestare · shembull',created_at:now}],sessions:[],
  players:[{id:'demo-me',full_name:'Lojtar demonstrimi',alias:'Lojtari 01',phone:'Numër shembull',phone_verified:true,verified:true,has_document:true,gl_id:'DEMO-001',points:12450,points_as_of:now}],gl_players:[{gl_id:'DEMO-001',nickname:'Lojtari 01',points:12450}],requests:[]};
}
export function demoAction(source:any,action:string,b:any,now=Date.now()){
 const d=structuredClone(source),stamp=new Date(now).toISOString();
 d.queue=d.queue.filter((x:any)=>x.status!=='called'||new Date(x.expires_at).getTime()>now);
 const staff=['admin','floor'].includes(d.role);
 const own=d.queue.find((x:any)=>x.player_id===d.me?.id);
 const id=()=>String(now)+'-'+Math.random().toString(36).slice(2);
 if(['join','reconfirm'].includes(action)&&!d.network.allowed)throw Error('Lidhu me Wi-Fi-n e sallës. Në demonstrim përdor çelësin “Wi-Fi”.');
 if(action==='join'){
  if(!d.me?.verified)throw Error('Profili duhet verifikuar.');if(own)throw Error('Je tashmë në listë.');if(!d.tables.find((t:any)=>t.id===b.table_id))throw Error('Tavolina mungon.');
  d.queue.push({id:id(),player_id:d.me.id,alias:d.me.alias,table_id:b.table_id,status:'waiting',created_at:stamp});
 }else if(action==='leave')d.queue=d.queue.filter((x:any)=>!(x.player_id===d.me.id&&['waiting','called'].includes(x.status)));
 else if(action==='reconfirm'){if(!own||own.status!=='called')throw Error('Nuk ka thirrje aktive.');own.confirmed_at=stamp;}
 else if(action==='consent'){
  d.me.ranking_consent=b.enabled;d.board=d.board.filter((x:any)=>x.id!==d.me.id);if(b.enabled)d.board.push({id:d.me.id,alias:d.me.alias,score:d.balance});d.board.sort((a:any,b:any)=>b.score-a.score);
 }else if(action==='profile')throw Error('Regjistrimi real aktivizohet pas konfigurimit. Mos përdor të dhëna personale në demonstrim.');
 else if(action==='delete_request'){if(!d.requests.length)d.requests.push({id:id(),player_id:d.me.id,kind:'delete_account',status:'open'});}
 else{
  if(!staff)throw Error('Veprim vetëm për stafin.');
  if(action==='enqueue'){
   const p=d.players.find((x:any)=>x.id===b.member_id);if(!b.present||!p?.verified)throw Error('Konfirmo praninë e lojtarit të verifikuar.');if(d.queue.some((q:any)=>q.player_id===p.id))throw Error('Lojtari është tashmë në radhë.');if(!d.tables.some((t:any)=>t.id===b.table_id))throw Error('Tavolina mungon.');d.queue.push({id:id(),player_id:p.id,table_id:b.table_id,alias:p.alias,status:'waiting',created_at:stamp,confirmed_at:stamp});
  }else if(action==='seat_player'){
   const e=d.queue.find((x:any)=>x.id===b.entry_id);if(!b.present||!e||!['waiting','called'].includes(e.status))throw Error('Konfirmo praninë e lojtarit në radhë.');
   const t=d.tables.find((x:any)=>x.id===e.table_id);if(!t)throw Error('Tavolina mungon.');
   if(e.status==='waiting'&&d.queue.find((x:any)=>x.table_id===t.id&&x.status==='waiting')?.id!==e.id)throw Error('Ka një lojtar përpara në radhë.');
   if(d.queue.filter((x:any)=>x.table_id===t.id&&x.id!==e.id&&['seated','called'].includes(x.status)).length>=t.capacity)throw Error('Tavolina është plot.');
   e.status='seated';e.confirmed_at=stamp;e.seated_at=stamp;e.expires_at=null;
   if(e.player_id===d.me.id)d.sessions.unshift({id:e.id,name:t.name,seated_at:stamp,ended_at:null,status:'seated'});
  }else if(action==='confirm_presence'){
   const e=d.queue.find((x:any)=>x.id===b.entry_id);if(!b.present||e?.status!=='called')throw Error('Konfirmo praninë për një thirrje aktive.');e.confirmed_at=stamp;
  }else if(action==='table'){
   if(!b.name?.trim()||!b.game?.trim()||!Number.isInteger(Number(b.capacity))||Number(b.capacity)<2||Number(b.capacity)>10)throw Error('Plotëso tavolinën me 2–10 vende.');d.tables.push({id:id(),name:b.name,game:b.game,capacity:Number(b.capacity)});
  }else if(action==='table_close'){
   const t=d.tables.find((x:any)=>x.id===b.table_id);if(!t||!b.confirm)throw Error('Konfirmo mbylljen.');
   for(const e of d.queue.filter((x:any)=>x.table_id===t.id&&x.status==='seated'))if(e.player_id===d.me.id){const session=d.sessions.find((x:any)=>x.id===e.id);if(session){session.ended_at=stamp;session.status='finished'}}
   d.queue=d.queue.filter((x:any)=>x.table_id!==t.id);d.tables=d.tables.filter((x:any)=>x.id!==t.id);d.closed_tables.push(t);
  }else if(action==='table_open'){
   const t=d.closed_tables.find((x:any)=>x.id===b.table_id);if(!t)throw Error('Tavolina mungon.');d.closed_tables=d.closed_tables.filter((x:any)=>x.id!==t.id);d.tables.push(t);
  }else if(action==='verify'){
   if(d.role!=='admin')throw Error('Vetëm administrator.');const p=d.players.find((x:any)=>x.id===b.member_id);if(!p?.has_document)throw Error('Dokumenti mungon.');p.verified=b.verified;if(p.id===d.me.id)d.me.verified=b.verified;
  }else if(action==='link_gl'){throw Error('Lidhja reale me GL aktivizohet pas konfigurimit.');}
  else{
   const e=d.queue.find((x:any)=>x.id===b.entry_id);if(!e)throw Error('Radha ka ndryshuar.');const t=d.tables.find((x:any)=>x.id===e.table_id);
   if(action==='call'){
    if(e.status!=='waiting'||d.queue.find((x:any)=>x.table_id===t.id&&x.status==='waiting')?.id!==e.id)throw Error('Respekto radhën e ardhjes.');
    if(d.queue.filter((x:any)=>x.table_id===t.id&&['seated','called'].includes(x.status)).length>=t.capacity)throw Error('Tavolina është plot.');
    e.status='called';e.called_at=stamp;e.expires_at=new Date(now+180000).toISOString();e.confirmed_at=null;
   }else if(action==='seat'){
    if(e.status!=='called'||!e.confirmed_at)throw Error('Lojtari duhet të rikonfirmojë përmes Wi-Fi.');
    if(d.queue.filter((x:any)=>x.table_id===t.id&&x.status==='seated').length>=t.capacity)throw Error('Tavolina është plot.');
    e.status='seated';e.seated_at=stamp;if(e.player_id===d.me.id)d.sessions.unshift({id:e.id,name:t.name,seated_at:stamp,ended_at:null,status:'seated'});
   }else if(action==='finish'){
    if(e.status!=='seated')throw Error('Seanca nuk është aktive.');
    if(e.player_id===d.me.id){const session=d.sessions.find((x:any)=>x.id===e.id);if(session){session.ended_at=stamp;session.status='finished'}}
    d.queue=d.queue.filter((x:any)=>x.id!==e.id);
   }else if(action==='remove'){
    if(e.status==='seated')throw Error('Për lojtarin e ulur përdor mbylljen e seancës.');d.queue=d.queue.filter((x:any)=>x.id!==e.id);
   }else throw Error('Veprim i panjohur.');
  }
 }
 d.server_time=stamp;return d;
}
