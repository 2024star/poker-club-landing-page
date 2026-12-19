import {createClient} from 'npm:@supabase/supabase-js@2.120.0';
import {diditConsentVersion,safeDiditURL,diditDecision,diditDecisionVersion} from '../_shared/didit.ts';
import {emailApproved,publicIdentityMessage,safeVerificationError} from '../_shared/verification-feedback.ts';
import {documentHash,sha256} from '../_shared/identity.ts';
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||'',origins=['https://albpoker.club','https://www.albpoker.club'];
 const headers={'Content-Type':'application/json','Cache-Control':'no-store, private','Access-Control-Allow-Origin':origins.includes(origin)?origin:origins[0],'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin'};
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers});
 if(!origins.includes(origin))return reply(403,{error:'Origjinë e palejuar.'});if(req.method==='OPTIONS')return new Response(null,{headers});if(req.method!=='POST')return reply(405,{error:'Metodë e palejuar.'});
 const token=req.headers.get('authorization')?.replace(/^Bearer\s+/i,'')||'',options={auth:{persistSession:false,autoRefreshToken:false}},client=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!,options);
 const identity=await client.auth.getUser(token);if(identity.error||!identity.data.user)return reply(401,{error:'Identifikohu përsëri.'});
 const actor=identity.data.user.id,key=Deno.env.get('DIDIT_API_KEY'),mode=Deno.env.get('DIDIT_MODE')==='live'?'live':'test',workflow=Deno.env.get('DIDIT_WORKFLOW_ID');
 const ready=!!key&&!!workflow&&Deno.env.get('DIDIT_ENABLED')==='true';
 const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,options);
 async function rpc(name:string,args:any){const result=await db.rpc(name,args);if(result.error)throw Error(result.error.code==='P0001'?result.error.message:'Shërbimi nuk u përgjigj. Provo përsëri.');return result.data;}
 async function provider(path:string,body?:any){const res=await fetch('https://verification.didit.me/v3/'+path,{method:body?'POST':'GET',headers:{'x-api-key':key!,'Content-Type':'application/json','Accept':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});if(!res.ok){console.warn('DIDIT_PROVIDER_ERROR',res.status);throw Error('Didit nuk e hapi verifikimin. Provo përsëri ose kontakto stafin.');}return res.json();}
 try{
  const raw=await req.text();if(raw.length>4096)return reply(413,{error:'Kërkesë shumë e madhe.'});const body=JSON.parse(raw);
  if(body.action==='config')return reply(200,{ready,provider:'didit',mode,onboardingOnly:false,consentVersion:diditConsentVersion});
  if(['email_status','email_send','email_check'].includes(body.action)){
   if(!key||Deno.env.get('DIDIT_ENABLED')!=='true')return reply(503,{error:'Shërbimi i emailit nuk është i disponueshëm. Provo përsëri pas pak.'});
   const emailRpc=(p_action:string,args:any={})=>rpc('apc_email_check',{p_actor:actor,p_action,...args});
   if(body.action==='email_status')return reply(200,await emailRpc('status'));
   async function emailProvider(path:string,data:any,idempotency?:string){
    const response=await fetch('https://verification.didit.me/v3/email/'+path+'/',{method:'POST',headers:{'x-api-key':key!,'Content-Type':'application/json',...(idempotency?{'Idempotency-Key':idempotency}:{})},body:JSON.stringify(data),signal:AbortSignal.timeout(20000)});
    if(!response.ok){if(path==='check'&&[400,404,422].includes(response.status))throw Error('Kodi është i pasaktë ose ka skaduar. Provo përsëri.');if(response.status===429)throw Error('Prit një minutë përpara kodit të ri.');throw Error('Shërbimi i emailit nuk është i disponueshëm. Provo përsëri pas pak.');}
    return response.json();
   }
   if(body.action==='email_send'){
    if(body.consent!==true)throw Error('Konfirmo dërgimin e kodit me email.');
    const r=await emailRpc('reserve',{p_email:String(body.email||'')});
    try{
     const sent=await emailProvider('send',{email:r.email,options:{code_size:6,locale:'en'},vendor_data:actor},r.id);
     if(!['Success','Retry'].includes(sent.status))throw Error('Emaili nuk mund të marrë kodin. Kontrollo adresën ose kontakto stafin.');
     if(sent.vendor_data!==actor||!/^[a-f0-9-]{36}$/i.test(sent.request_id||''))throw Error('Emaili nuk u konfirmua. Provo përsëri ose kontakto stafin.');
     await emailRpc('attach',{p_id:r.id,p_reference:sent.request_id});
     return reply(200,{id:r.id,email:r.email,expires_at:r.expires_at,message:'Kodi u dërgua në email. Kontrollo edhe dosjen Spam.'});
    }catch(e){await emailRpc('fail',{p_id:r.id}).catch(()=>{});throw e;}
   }
   if(!/^[a-f0-9-]{36}$/i.test(String(body.id||''))||!/^[0-9]{6}$/.test(String(body.code||'')))throw Error('Kodi është i pasaktë ose ka skaduar. Provo përsëri.');
   const r=await emailRpc('check',{p_id:body.id});
   const checked=await emailProvider('check',{email:r.email,code:body.code,disposable_email_action:'DECLINE'});
   const approved=emailApproved(checked,r,actor);
   await emailRpc('complete',{p_id:r.id,p_reference:r.reference,p_approved:approved});
   if(!approved)throw Error('Kodi është i pasaktë ose ka skaduar. Provo përsëri.');
   return reply(200,{verified:true,message:'Emaili u verifikua me sukses.'});
  }
  if(!ready)return reply(503,{error:'Lidhja me Didit po aktivizohet. Provo përsëri pas pak.'});
  if(String(body.action).startsWith('onboarding_'))return reply(410,{error:'Regjistrimi tani bëhet me telefon dhe kod WhatsApp. Rifresko aplikacionin.'});
  if(body.action==='start'||body.action==='retry'){
   if(body.action==='retry'){
    const previous=await rpc('apc_didit_session',{p_actor:actor,p_mode:mode});
    if(previous?.session_id&&!['approved','declined','manual_approved','manual_declined','revoked'].includes(previous.status)){
     const rawDecision=await provider('session/'+previous.session_id+'/decision/');const decision=diditDecision(rawDecision,previous.session_id,previous.id,workflow!,actor);
     if(decision){const {document,...input}=decision;await rpc('apc_didit_decision',{...input,p_hash:await sha256(new TextEncoder().encode(diditDecisionVersion+':'+JSON.stringify(rawDecision))),p_document_hash:await documentHash(document,Deno.env.get('APC_IDENTITY_HASH_SECRET')||''),p_live_auto:mode==='live'&&Deno.env.get('DIDIT_AUTO_VERIFY')==='true'});}
    }
    const current=await rpc('apc_didit_session',{p_actor:actor,p_mode:mode});if(['approved','manual_approved'].includes(current?.status))return reply(200,{verified:true});
   }
   if(body.consent!==diditConsentVersion)return reply(400,{error:'Konfirmo pëlqimin për dokumentin dhe selfie te Didit.'});
   const r=await rpc(body.action==='retry'?'apc_didit_retry_reserve':'apc_didit_reserve',{p_actor:actor,p_mode:mode,p_consent:diditConsentVersion});
   if(r.existing&&safeDiditURL(r.url))return reply(200,{url:r.url,mode});
   try{
    const result=await provider('session/',{workflow_id:workflow,vendor_data:actor,callback:'https://albpoker.club/regjister/?identity=return',callback_method:'initiator',language:'sq',expected_details:{expected_document_types:['P','ID','DL']},session_expiration_time:86400});
    if(!/^[a-f0-9-]{36}$/i.test(result.session_id||'')||!safeDiditURL(result.url)||result.workflow_id!==workflow||result.vendor_data!==actor)throw Error('Sesioni Didit nuk përputhet.');
    await rpc('apc_didit_attach',{p_id:r.id,p_session:result.session_id,p_url:result.url});return reply(200,{url:result.url,mode});
   }catch(e){await rpc('apc_identity_failed',{p_id:r.id});throw e;}
  }
  if(body.action==='status'){
   const r=await rpc('apc_didit_session',{p_actor:actor,p_mode:mode});if(!r)return reply(200,{status:'not_started',mode});
   let decisionPayload:any=null;
   if(r.session_id&&!['approved','declined','expired','abandoned','revoked','manual_approved','manual_declined'].includes(r.status)){
    const result=await provider('session/'+r.session_id+'/decision/');decisionPayload=result;const decision=diditDecision(result,r.session_id,r.id,workflow!,actor);
    if(decision){const {document,...input}=decision;await rpc('apc_didit_decision',{...input,p_hash:await sha256(new TextEncoder().encode(diditDecisionVersion+':'+JSON.stringify(result))),p_document_hash:await documentHash(document,Deno.env.get('APC_IDENTITY_HASH_SECRET')||''),p_live_auto:mode==='live'&&Deno.env.get('DIDIT_AUTO_VERIFY')==='true'});}
   }
   const updated=await rpc('apc_didit_session',{p_actor:actor,p_mode:mode});return reply(200,{status:updated.status,mode,review_reason:publicIdentityMessage(updated,decisionPayload),message:publicIdentityMessage(updated,decisionPayload),canRetry:!['approved','manual_approved','creating'].includes(updated.status),canResume:updated.status==='capture'&&safeDiditURL(updated.url)});
  }
  return reply(400,{error:'Veprim i panjohur.'});
 }catch(e){return reply(400,{error:safeVerificationError(e)});}
});
