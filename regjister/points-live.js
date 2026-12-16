// Reuse the app's authenticated client. Signals never carry player or point data.
export function createPointsLive({getActor,onPoints,onActivity,isStaff=false,isVisible=()=>true,setTimer=setTimeout,clearTimer=clearTimeout}){
 let client=null,owner='',channels=[],auth=null,generation=0,starting=false,timer=null,pointsDirty=false,activityDirty=false;
 function signal(activity=false){pointsDirty=true;activityDirty=activityDirty||activity;if(timer!==null||!isVisible())return;timer=setTimer(()=>{timer=null;if(!isVisible())return;const p=pointsDirty,a=activityDirty;pointsDirty=false;activityDirty=false;if(p)onPoints();if(a)onActivity();},120);}
 function pause(){generation++;starting=false;for(const channel of channels){try{Promise.resolve(client?.removeChannel(channel)).catch(()=>{});}catch{}}channels=[];owner='';clearTimer(timer);timer=null;pointsDirty=false;activityDirty=false;}
 function connect(next){
  try{
   if(!next||!isVisible())return;const actor=getActor();
   if(client!==next){pause();auth?.unsubscribe?.();auth=null;client=next;const result=client.auth?.onAuthStateChange?.((event)=>{if(event==='SIGNED_OUT')pause();else queueMicrotask(()=>connect(next));});auth=result?.data?.subscription;}
   if(!actor){pause();return;}
   if(owner===actor&&(starting||channels.length))return;
   pause();owner=actor;starting=true;const stamp=generation;
   void (async()=>{
    await client.realtime.setAuth();if(generation!==stamp||getActor()!==actor)return;
    const point=client.channel('apc:points',{config:{private:true}}).on('broadcast',{event:'points_changed'},()=>{if(generation===stamp&&getActor()===actor)signal();});channels.push(point);point.subscribe(status=>{if(status==='SUBSCRIBED'&&generation===stamp&&getActor()===actor)signal();});
    if(isStaff){const activity=client.channel('apc:activity',{config:{private:true}}).on('broadcast',{event:'activity_changed'},()=>{if(generation===stamp&&getActor()===actor)signal(true);});channels.push(activity);activity.subscribe();}
   })().catch(()=>{if(generation===stamp)pause();}).finally(()=>{if(generation===stamp)starting=false;});
  }catch{}
 }
 return {connect,pause,resume(){if(client)connect(client);signal(isStaff);},dispose(){pause();auth?.unsubscribe?.();auth=null;client=null;}};
}
if(typeof window!=='undefined'&&['/regjister/','/stafi/'].some(path=>location.pathname.startsWith(path))){
 const staff=location.pathname.startsWith('/stafi/'),key=staff?'apc.staff.auth.v1':'apc.portal.auth.v1';
 const actor=()=>{try{const s=JSON.parse(localStorage.getItem(key)||'null');return s?.user?.id&&s.access_token&&s.expires_at>Date.now()/1000+15?s.user.id:'';}catch{return '';}};
 const live=createPointsLive({getActor:actor,isStaff:staff,isVisible:()=>document.visibilityState!=='hidden',onPoints:()=>window.dispatchEvent(new Event('apc-points-changed')),onActivity:()=>window.dispatchEvent(new Event('apc-activity-changed'))});
 window.APC_POINTS_LIVE_CONNECT=client=>live.connect(client);
 window.addEventListener('pagehide',()=>live.pause());window.addEventListener('pageshow',()=>live.resume());window.addEventListener('focus',()=>live.resume());
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState!=='hidden')live.resume();});window.addEventListener('storage',()=>live.resume());
 if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',event=>{if(!staff&&event.source?.scriptURL===location.origin+'/regjister/sw.js'&&event.data?.type==='MERKUR_CLUB_NOTICE'&&event.data.player_id===actor())live.resume();});
}
