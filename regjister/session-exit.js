// Explicit logout link: remove only the player authentication keys on this device.
// Staff sessions, installation state and notification preferences are preserved.
export function exitPlayerSession({localStorage,sessionStorage,location,now=()=>Date.now()}){
 for(const key of ['apc.portal.auth.v1','apc.portal.auth.v1-code-verifier','apc.portal.auth.v1-user']){
  localStorage.removeItem(key);sessionStorage?.removeItem(key);
 }
 if(localStorage.getItem('apc.portal.auth.v1'))throw Error('Hyrja e ruajtur nuk u pastrua. Provo përsëri.');
 location.replace('/regjister/?hyrje-e-re='+String(now()));
}
if(typeof window!=='undefined'){
 const status=document.getElementById('exit-status'),retry=document.getElementById('exit-retry');
 const leave=()=>{retry.hidden=true;try{exitPlayerSession(window);}catch{status.textContent='Nuk u pastrua hyrja e ruajtur. Provo përsëri në shfletuesin ku përdor aplikacionin.';retry.hidden=false;}};
 retry.addEventListener('click',leave);leave();
}
