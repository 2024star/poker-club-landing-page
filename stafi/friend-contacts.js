// Fetch only on an explicit administrator request. Keep numbers out of history and browser storage.
let dispose;
export function showContacts(host,owner,session){
 if(!location.pathname.startsWith('/stafi/')||!host.open||!owner||session()?.user.id!==owner)return;
 dispose?.();
 const dialog=document.createElement('dialog');
 dialog.className='ph-dialog';
 dialog.setAttribute('aria-label','Kontaktet e Merkuri Friends');
 dialog.innerHTML=`
  <header class="ph-head">
   <button type="button" aria-label="Kthehu te Merkuri Friends">‹</button>
   <div><strong>Kontaktet</strong><small>Merkuri Friends</small></div>
   <button type="button">Rifresko</button>
  </header>
  <section class="ph-body">
   <strong role="status" aria-live="polite"></strong>
   <small>Numrat unikë nga të gjitha promocionet, përfshirë ftesat e skaduara. Çdo numër ka 9 shifra.</small>
   <textarea class="mf-input" rows="10" readonly autocomplete="off" spellcheck="false" aria-label="Numrat e ftuar" style="width:100%;font:16px/1.55 system-ui;font-variant-numeric:tabular-nums;resize:vertical;padding:10px 14px;color:#132f42;background:white;border:1px solid #afc3cf;border-radius:10px"></textarea>
   <div class="ph-row">
    <button type="button" style="background:#135744;color:white;flex:1">Kopjo listën</button>
    <button type="button">Shkarko CSV</button>
   </div>
   <small>Vetëm për administratorin. Pëlqimi për ftesën nuk përfshin mesazhe marketingu.</small>
  </section>`;
 const [back,refresh,copy,csv]=dialog.querySelectorAll('button');
 const list=dialog.querySelector('textarea'),status=dialog.querySelector('[role=status]');
 let controller,closed=false;
 function valid(){
  if(!closed&&host.open&&session()?.user.id===owner)return true;
  close();return false;
 }
 function close(){
  if(closed)return;
  closed=true;controller?.abort();clearInterval(timer);
  list.value='';dialog.close();dialog.remove();dispose=null;
  window.removeEventListener('storage',valid);window.removeEventListener('pagehide',close);
  host.removeEventListener('close',close);document.removeEventListener('visibilitychange',onVisibility);
 }
 function onVisibility(){if(document.hidden)close()}
 const timer=setInterval(valid,1000);
 dispose=close;back.onclick=close;refresh.onclick=load;
 window.addEventListener('storage',valid);window.addEventListener('pagehide',close);
 document.addEventListener('visibilitychange',onVisibility);
 host.addEventListener('close',close);
 dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
 copy.onclick=async()=>{
  if(!valid()||!list.value)return;
  list.focus();list.select();
  try{
   await navigator.clipboard.writeText(list.value);
   if(valid())status.textContent='Lista u kopjua.';
  }catch{
   if(valid())status.textContent='Lista u përzgjodh. Përdor komandën Kopjo.';
  }
 };
 csv.onclick=()=>{
  if(!valid()||!list.value)return;
  const file=new Blob(['\uFEFFTelefoni\r\n',list.value.replaceAll('\n','\r\n'),'\r\n'],{type:'text/csv;charset=utf-8'});
  const link=document.createElement('a'),url=URL.createObjectURL(file);
  link.href=url;link.download='Merkuri-Friends.csv';
  dialog.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
 };
 async function load(){
  if(!valid())return;
  const cfg=window.APC_CONFIG,s=session();
  refresh.disabled=copy.disabled=csv.disabled=true;
  list.value='';status.textContent='Po ngarkohen kontaktet…';
  controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),30000);
  try{
   const response=await fetch(cfg.supabaseUrl+'/rest/v1/rpc/apc_merkuri_friends',{
    method:'POST',cache:'no-store',signal:controller.signal,
    headers:{apikey:cfg.supabasePublicKey,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},
    body:JSON.stringify({p_action:'contacts',p_data:{}})
   });
   if(response.status===403||response.status===401){close();return}
   if(!response.ok)throw Error();
   const data=await response.json();
   if(!valid())return;
   if(data?.admin!==true||!Array.isArray(data.phones)||!data.phones.every(p=>typeof p==='string'&&/^[0-9]{9}$/.test(p)))throw Error();
   list.value=data.phones.join('\n');
   copy.disabled=csv.disabled=!list.value;
   status.textContent=list.value?'Numra të ruajtur · '+data.phones.length:'Nuk ka ende numra të ruajtur.';
  }catch{
   if(valid())status.textContent='Kontaktet nuk u ngarkuan. Provo përsëri.';
  }finally{clearTimeout(timeout);refresh.disabled=false}
 }
 document.body.append(dialog);dialog.showModal();load();
}
