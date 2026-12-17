import {createClient} from 'npm:@supabase/supabase-js@2.120.0';
import {loginPhone,loginProof,privateLoginEmail,otpPhoneError} from '../_shared/phone-login.ts';
import {sha256} from '../_shared/identity.ts';
let readyCache:{at:number;ready:boolean}|null=null;
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||'',allowed=['https://albpoker.club','https://www.albpoker.club'];
 const headers={'Content-Type':'application/json','Cache-Control':'no-store, private','Access-Control-Allow-Origin':allowed.includes(origin)?origin:allowed[0],'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin'};
 const reply=(s:number,data:unknown)=>new Response(JSON.stringify(data),{status:s,headers});
 if(!allowed.includes(origin))return reply(403,{error:'Origjinë e palejuar.'});
 if(req.method==='OPTIONS')return new Response(null,{headers});if(req.method!=='POST')return reply(405,{error:'Metodë e palejuar.'});
 const key=Deno.env.get('DIDIT_PHONE_API_KEY')||Deno.env.get('DIDIT_API_KEY'),secret=Deno.env.get('APC_IDENTITY_HASH_SECRET');
 const configured=!!key&&!!secret&&Deno.env.get('DIDIT_MODE')==='live';
 const options={auth:{persistSession:false,autoRefreshToken:false}},url=Deno.env.get('SUPABASE_URL')!;
 const service=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,options);
 async function rpc(action:string,data:any){const r=await service.rpc('apc_phone_login_action',{p_action:action,p_data:data});if(r.error)throw Error(r.error.code==='P0001'?r.error.message:'Hyrja nuk u krye. Provo përsëri.');return r.data;}
 async function caller(){const token=req.headers.get('authorization')?.replace(/^Bearer\s+/i,'');if(!token)return null;const r=await service.auth.getUser(token);return r.error?null:r.data.user?.id||null;}
 async function provider(path:string,body:any,id?:string){return fetch('https://verification.didit.me/v3/phone/'+path+'/',{method:'POST',headers:{'x-api-key':key!,'Content-Type':'application/json',...(id?{'Idempotency-Key':id}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});}
 async function ready(){
  if(!configured)return false;if(readyCache&&Date.now()-readyCache.at<60000)return readyCache.ready;
  // An empty body cannot send a code. It checks API scope without contacting any phone.
  const r=await provider('send',{});const ok=r.status===400||r.status===422;
  readyCache={at:Date.now(),ready:ok};return ok;
 }
 try{
  const raw=await req.text();if(raw.length>2048)return reply(413,{error:'Kërkesë shumë e madhe.'});const body=JSON.parse(raw);
  if(body.action==='config')return reply(200,{ready:await ready()});
  if(body.action==='send'&&!loginPhone(body.phone))return reply(400,{error:otpPhoneError});
  if(!await ready())return reply(503,{error:'Hyrja me WhatsApp po aktivizohet. Përdor hyrjen ekzistuese ose kontakto stafin.'});
  if(body.action==='send'){
   const phone=loginPhone(body.phone);if(!phone)return reply(400,{error:otpPhoneError});
   const challenge=crypto.randomUUID()+crypto.randomUUID(),hash=await sha256(new TextEncoder().encode(challenge));
   const ip=req.headers.get('cf-connecting-ip')||'unknown';
   const ipHash=await sha256(new TextEncoder().encode(secret+'|phone-login|'+ip));
   const purpose=body.purpose==='register'?'register':'login',actor=purpose==='register'?await caller():null;
   if(purpose==='register'&&!actor)return reply(401,{error:'Hap përsëri regjistrimin.'});
   const row=await rpc('reserve',{phone,secret_hash:hash,ip_hash:ipHash,purpose,actor});
   if(row?.existing_account)return reply(409,{code:'account_exists',error:'Ky numër ka llogari. Përdor «Kam llogari» për të hyrë; mos u regjistro përsëri.'});
   if(row?.limited){const wait=Math.max(1,Math.ceil(Number(row.retry_after)||30));return reply(429,{retryAfter:wait,error:wait<=60?'Prit '+wait+' sekonda përpara se të kërkosh kod tjetër.':'Ke kërkuar disa kode. Provo përsëri pas '+Math.ceil(wait/60)+' minutash.'});}
   // Unknown, unverified, duplicate and staff numbers get the same public response.
   if(row?.member_id||row?.purpose==='register'){
    try{
     const response=await provider('send',{phone_number:row.phone,vendor_data:row.id,options:{preferred_channel:'whatsapp',code_size:6,locale:'en-US'},on_conflict:'replace'},row.id);
     const result=await response.json();
     if(!response.ok||!['Success','Retry'].includes(result.status)||result.vendor_data!==row.id||!result.request_id||!result.verification_id||result.channel&&result.channel!=='whatsapp')throw Error();
     await rpc('attach',{secret_hash:hash,actor,request_id:result.request_id,verification_id:result.verification_id});
    }catch{await rpc('fail',{secret_hash:hash,actor});console.warn('PHONE_LOGIN_SEND_UNAVAILABLE');}
   }
   return reply(200,{challenge,expiresIn:300,retryAfter:30,message:purpose==='register'?'Vendos kodin që vjen në WhatsApp. Nëse numri ka llogari, përdor Kam llogari.':'Nëse numri lidhet me një llogari me telefon të verifikuar, do të marrësh kodin në WhatsApp.'});
  }
  if(body.action==='complete_registration'){
   const actor=await caller();if(!actor||!/^[a-f0-9-]{72}$/.test(body.challenge||''))return reply(401,{error:'Verifiko fillimisht numrin e telefonit.'});
   const hash=await sha256(new TextEncoder().encode(body.challenge));
   const result=await rpc('complete',{secret_hash:hash,actor,first_name:body.firstName,last_name:body.lastName,alias:body.alias,email:body.email,ranking_consent:body.rankingConsent===true});
   if(result?.existing_account)return reply(409,{code:'account_exists',error:'Ky numër ka llogari. Përdor «Kam llogari» për të hyrë; mos u regjistro përsëri.'});
   return result?.ok?reply(200,{ok:true}):reply(401,{error:'Verifikimi ka skaduar. Kërko kod të ri.'});
  }
  if(body.action==='verify'){
   if(!/^[a-f0-9-]{72}$/.test(body.challenge||'')||!/^\d{6}$/.test(body.code||''))return reply(400,{error:'Vendos kodin 6-shifror.'});
   const hash=await sha256(new TextEncoder().encode(body.challenge));
   const actor=await caller();const row=await rpc('attempt',{secret_hash:hash,actor});
   if(row?.existing_account)return reply(409,{code:'account_exists',error:'Ky numër ka llogari. Përdor «Kam llogari» për të hyrë; mos u regjistro përsëri.'});
   if(!row)return reply(401,{error:'Kodi nuk është i saktë ose ka skaduar. Kërko kod të ri.'});
   let result:any;
   try{const response=await provider('check',{phone_number:row.phone,verification_id:row.provider_verification,code:body.code});if(!response.ok)throw Error();result=await response.json();}
   catch{await rpc('retry',{secret_hash:hash,actor});return reply(503,{error:'WhatsApp nuk u kontrollua. Provo përsëri.'});}
   if(!loginProof(result,row)){
    await rpc(result.status==='Failed'?'retry':'fail',{secret_hash:hash,actor});
    // Log only outcome metadata, never the code, phone, challenge or provider payload.
    const warnings=Array.isArray(result?.phone?.warnings)?result.phone.warnings.map((w:any)=>String(w.code||w.warning_type||'unknown').replace(/[^a-zA-Z0-9_]/g,'').slice(0,80)).slice(0,10):[];
    const status=typeof result?.status==='string'?result.status.replace(/[^a-zA-Z ]/g,'').slice(0,40):'Unknown';
    console.warn('PHONE_LOGIN_VERIFY_REJECTED',JSON.stringify({status,warnings,proof_mismatch:result?.status==='Approved'}));
    const error=result?.status==='Failed'?'Kodi nuk është i saktë. Vendos kodin e fundit që ke marrë në WhatsApp.':result?.status==='Expired or Not Found'?'Kodi ka skaduar ose është zëvendësuar. Kërko kod të ri dhe përdor vetëm kodin e fundit.':'Kodi nuk u pranua nga shërbimi i verifikimit. Kërko një kod të ri; nëse përsëritet, kontakto stafin.';
    return reply(401,{error});
   }
   if(row.purpose==='register'){const result=await rpc('verified_registration',{secret_hash:hash,actor});if(result?.existing_account)return reply(409,{code:'account_exists',error:'Ky numër ka llogari. Përdor «Kam llogari» për të hyrë; mos u regjistro përsëri.'});return result?.ok?reply(200,{phoneVerified:true}):reply(401,{error:'Riprovo regjistrimin.'});}
   const consumed=await rpc('consume',{secret_hash:hash});if(consumed?.member_id!==row.member_id)return reply(401,{error:'Llogaria kërkon kontroll nga stafi.'});
   // Mint a normal Supabase session for the SAME Auth ID. Contact email is never an identity key.
   const target=await service.auth.admin.getUserById(row.member_id);if(target.error||!target.data.user)throw Error('Llogaria nuk u gjet.');
   let user=target.data.user;
   if(!user.email){const update=await service.auth.admin.updateUserById(user.id,{email:privateLoginEmail(user.id),email_confirm:true});if(update.error||update.data.user.id!==row.member_id)throw Error('Hyrja nuk u përfundua.');user=update.data.user;}
   const link=await service.auth.admin.generateLink({type:'magiclink',email:user.email!});
   if(link.error||link.data.user.id!==row.member_id||!link.data.properties.hashed_token)throw Error('Hyrja nuk u përfundua.');
   const auth=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,options);
   const verified=await auth.auth.verifyOtp({type:'email',token_hash:link.data.properties.hashed_token});
   if(verified.error||verified.data.user?.id!==row.member_id||!verified.data.session)throw Error('Hyrja nuk u përfundua.');
   return reply(200,{access_token:verified.data.session.access_token,refresh_token:verified.data.session.refresh_token});
  }
  return reply(400,{error:'Veprim i pavlefshëm.'});
 }catch(e){return reply(400,{error:e instanceof Error&&e.message.includes('Ky ')?e.message:'Veprimi nuk u krye. Kontrollo të dhënat ose kontakto stafin.'});}
});

