import {useEffect,useRef,useState} from 'react';
import {Bell} from 'lucide-react';
import {callKey} from '../lib/operations';
export function useCallAlerts(own:any,now:number,active:boolean){const [alerts,setAlerts]=useState(false),[notice,setNotice]=useState(''),audio=useRef<AudioContext|null>(null),lastCall=useRef<string|null>(null);
 async function enable(){try{const AC=window.AudioContext||(window as any).webkitAudioContext;if(AC){audio.current??=new AC();void audio.current!.resume()}const permission='Notification'in window?Notification.requestPermission():Promise.resolve('unsupported');setAlerts(true);const status=await permission;setNotice(status==='granted'?'Zëri dhe njoftimet e pajisjes u aktivizuan për përdorimin e aplikacionit.':'Sinjali në aplikacion dhe zëri u aktivizuan. Njoftimet e pajisjes varen nga leja e shfletuesit.')}catch{setAlerts(true);setNotice('Sinjali në aplikacion është aktiv. Kjo pajisje mund të mos lejojë zërin ose njoftimet.')}}
 useEffect(()=>{const key=callKey(own,now);if(!key||key===lastCall.current)return;lastCall.current=key;if(!alerts)return;
  try{const ctx=audio.current;if(ctx?.state==='running')for(let i=0;i<3;i++){const oscillator=ctx.createOscillator(),gain=ctx.createGain(),start=ctx.currentTime+i*.3;oscillator.frequency.value=740;gain.gain.setValueAtTime(.08,start);gain.gain.exponentialRampToValueAtTime(.001,start+.18);oscillator.connect(gain);gain.connect(ctx.destination);oscillator.start(start);oscillator.stop(start+.2)}navigator.vibrate?.([180,80,180]);}catch{}
  if('Notification'in window&&Notification.permission==='granted'&&'serviceWorker'in navigator)void navigator.serviceWorker.getRegistration('/regjister/').then(reg=>reg?.showNotification('MERKUR · Është radha jote',{body:'Stafi të ka thirrur. Hape aplikacionin për të parë tavolinën.',tag:'apc-call-'+own.id,icon:'/regjister/icons/merkur-192.png'})).catch(()=>{});
 },[own?.id,own?.status,own?.called_at,alerts,now]);
 useEffect(()=>()=>{void audio.current?.close().catch(()=>{})},[]);
 useEffect(()=>{if(!active){void audio.current?.close().catch(()=>{});audio.current=null;lastCall.current=null;setAlerts(false);setNotice('')}},[active]);
 return {alerts,notice,enable};
}
export function CallAlertSettings({callAlerts}:any){const {alerts,notice,enable}=callAlerts;
 return <div className="call-alert-settings"><h3>Njoftimi i thirrjes</h3><button className="button outline" onClick={()=>void enable()} disabled={alerts}><Bell size={17}/>{alerts?'Sinjali i thirrjes është aktiv':'Aktivizo sinjalin kur të thirrem'}</button>{notice&&<p className="form-note" role="status">{notice}</p>}</div>
}
