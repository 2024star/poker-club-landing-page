// Restore consenting player devices on any Internet connection. No traffic,
// table, Wi-Fi or identity-verification gate belongs to device registration.
export async function recoverPlayerPush(d) {
  const actor=d.actor();
  if(!actor||d.permission()!=='granted'||d.prefs(actor).enabled===false)return 'inactive';
  const current=()=>d.actor()===actor&&d.permission()==='granted'&&d.prefs(actor).enabled!==false;
  const reg=await d.registration();
  if(!current())return 'changed';
  let subscription=await reg.pushManager.getSubscription();
  if(subscription){
    const state=await d.rpc(actor,'apc_push_device_status',{p_endpoint:subscription.endpoint});
    if(!current())return 'changed';
    if(state.expired){await subscription.unsubscribe();subscription=null;}
  }
  if(!subscription){
    const key=await d.rpc(actor,'apc_push_key',{});
    if(!current())return 'changed';
    subscription=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:d.key(key)});
  }
  if(!current())return 'changed';
  const prefs=d.prefs(actor),ready=await d.bind(reg,actor,prefs);
  if(!current())return 'changed';
  await d.rpc(actor,'apc_push_register',{p_subscription:subscription.toJSON(),p_enabled:true,p_sound:prefs.sound,p_vibration:prefs.vibration});
  if(!current())return 'changed';
  await d.rpc(actor,'apc_push_notice_ready',{p_endpoint:subscription.endpoint,p_ready:ready});
  return ready?'ready':'upgrade';
}

// Native permission still requires a direct gesture. No app activation button
// is required: the first normal interaction starts the one-time phone prompt.
export function installDefaultPushPermission(d){
 let pending=false,stopped=false;
 function gesture(event){
  const actor=d.actor();
  if(stopped||pending||!event.isTrusted||!actor||d.prefs(actor).enabled===false||d.permission()!=='default'||d.asked(actor))return;
  // The existing settings control handles its own explicit user action.
  if(event.target?.closest?.('.call-alert-settings button'))return;
  let request;
  try{request=d.requestPermission();}catch{return;}
  pending=true;
  Promise.resolve(request).then(permission=>{
   d.markAsked(actor);
   if(!stopped&&d.actor()===actor&&d.prefs(actor).enabled!==false&&permission==='granted')return d.recover();
  }).catch(()=>{}).finally(()=>{pending=false;});
 }
 d.document.addEventListener('click',gesture,true);d.document.addEventListener('keydown',gesture,true);
 return ()=>{stopped=true;d.document.removeEventListener('click',gesture,true);d.document.removeEventListener('keydown',gesture,true);};
}

if(typeof window!=='undefined'&&location.pathname.startsWith('/regjister/')&&window.isSecureContext&&'PushManager' in window&&'Notification' in window&&'serviceWorker' in navigator){
  const config=window.APC_CONFIG;
  function session(){try{const s=JSON.parse(localStorage.getItem('apc.portal.auth.v1')||'null');return s?.user?.id&&s.access_token&&s.expires_at>Date.now()/1000+15?s:null;}catch{return null;}}
  function prefs(actor){try{const p=JSON.parse(localStorage.getItem('merkur.call-alerts.v1.'+actor)||'null');return {enabled:p?.enabled!==false,sound:p?.sound!==false,vibration:p?.vibration!==false};}catch{return {enabled:true,sound:true,vibration:true};}}
  async function rpc(actor,name,data){
    const s=session();if(s?.user.id!==actor)throw Error('Account changed');
    const response=await fetch(config.supabaseUrl+'/rest/v1/rpc/'+name,{method:'POST',cache:'no-store',headers:{apikey:config.supabasePublicKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:JSON.stringify(data)});
    if(!response.ok)throw Error('Push registration unavailable');
    return response.status===204?null:response.json();
  }
  function bind(reg,owner,prefs){return new Promise((resolve,reject)=>{
    if(!reg.active){reject(Error('Push worker not active'));return;}
    const channel=new MessageChannel(),timer=setTimeout(()=>{channel.port1.close();reject(Error('Push worker timeout'));},4000);
    channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();e.data?.ok?resolve(e.data.noticeReady===true):reject(Error('Push device not bound'));};
    reg.active.postMessage({type:'MERKUR_PUSH_BIND',owner,prefs},[channel.port2]);
  });}
  const deps={actor:()=>session()?.user.id,permission:()=>Notification.permission,prefs,rpc,bind,
    registration:async()=>{const reg=await navigator.serviceWorker.getRegistration('/regjister/')||await navigator.serviceWorker.register('/regjister/sw.js',{updateViaCache:'none'});await reg.update().catch(()=>{});return reg.active?reg:await navigator.serviceWorker.ready;},
    key:value=>Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-value.length%4)%4)),c=>c.charCodeAt(0))};
  let busy=false,lastActor='',lastReady=0;
  async function recover(){
    if(busy||document.visibilityState!=='visible'||!deps.actor()||Notification.permission!=='granted')return;
    if(lastActor===deps.actor()&&Date.now()-lastReady<60000)return;
    busy=true;
    try{const actor=deps.actor();if(await recoverPlayerPush(deps)==='ready'){// The existing portal re-reads the real subscription on this event.
      // Notify it after recovery so its opt-out control reflects the device.
      navigator.serviceWorker.dispatchEvent(new Event('controllerchange'));lastActor=actor;lastReady=Date.now();}}
    catch{/* Retry on focus/connection/interaction; never change consent or log tokens. */}
    finally{busy=false;}
  }
  installDefaultPushPermission({actor:deps.actor,prefs,permission:()=>Notification.permission,
    requestPermission:()=>Notification.requestPermission(),document,recover,
    asked:actor=>{try{return sessionStorage.getItem('merkur.player.push.permission.v1.'+actor)==='1';}catch{return false;}},
    markAsked:actor=>{try{sessionStorage.setItem('merkur.player.push.permission.v1.'+actor,'1');}catch{}}
  });
  window.addEventListener('focus',recover);window.addEventListener('online',recover);
  document.addEventListener('visibilitychange',recover);document.addEventListener('click',recover,true);
  navigator.serviceWorker.addEventListener('controllerchange',()=>{lastReady=0;void recover();});
  setInterval(recover,60000);void recover();
}
