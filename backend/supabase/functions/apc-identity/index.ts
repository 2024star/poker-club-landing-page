import {createClient} from 'npm:@supabase/supabase-js@2.120.0';
import {diditConsentVersion,safeDiditURL,diditDecision,diditPhoneVerification} from '../_shared/didit.ts';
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
  if(Number(req.headers.get('content-length')||0)>4096)return reply(413,{error:'Kërkesë shumë e madhe.'});
  const body=await req.json();if(body.action==='config')return reply(200,{ready:ready&&mode==='test',provider:'didit',mode,onboardingOnly:mode==='live',consentVersion:diditConsentVersion});
  if(!ready)return reply(503,{error:'Lidhja me Didit po aktivizohet. Për momentin verifikimin e kryen floormani.'});
  if(String(body.action).startsWith('onboarding_')){
   if(mode!=='live')return reply(503,{error:'Verifikimi real i regjistrimit po aktivizohet. Provo përsëri pas pak.'});
   const onboarding=(action:string,data:any={})=>rpc('apc_onboarding_action',{p_actor:actor,p_action:action,p_data:data});
   async function checkRegistration(){
    let r=await onboarding('read');if(!r)return null;
    if(r.session_id&&r.status!=='completed'){
     const result=await provider('session/'+r.session_id+'/decision/');const decision=diditDecision(result,r.session_id,r.id,r.workflow,actor);
     if(decision){
      const phoneProof=diditPhoneVerification(result,r.phone,r.created_at);
      const d=result.id_verifications?.[0];const at=decision.p_decided_at?Date.parse(decision.p_decided_at):NaN;
      const validTime=Number.isFinite(at)&&at>=Date.parse(r.created_at)-300000&&at<=Date.now()+300000;
      await onboarding('decision',{id:r.id,session_id:r.session_id,status:decision.p_status==='approved'?(!validTime?'review':!phoneProof?'resubmission_requested':'approved'):decision.p_status,...phoneProof,first_name:d?.first_name||null,last_name:d?.last_name||null,dob:decision.p_dob,document_type:decision.p_document_type,expiry:decision.p_expiry,document_hash:await documentHash(decision.document,Deno.env.get('APC_IDENTITY_HASH_SECRET')||'')});
     }else if(r.status==='approved')throw Error('Didit ende nuk ka një vendim përfundimtar.');
     r=await onboarding('read');
    }
    return r;
   }
   if(body.action==='onboarding_start'){
    if(body.consent!==diditConsentVersion)return reply(400,{error:'Konfirmo pëlqimin për dokumentin dhe selfie.'});
    const r=await onboarding('reserve',{mode,workflow,consent:diditConsentVersion});
    if(r.status==='capture'&&safeDiditURL(r.url))return reply(200,{url:r.url});
    if(r.status!=='creating')return reply(200,{status:r.status});
    try{
     const result=await provider('session/',{workflow_id:workflow,vendor_data:actor,callback:'https://albpoker.club/regjister/?identity=onboarding',callback_method:'initiator',language:'sq',...(r.phone?{contact_details:{phone:r.phone}}:{}),expected_details:{expected_document_types:['P','ID']},session_expiration_time:86400});
     if(!/^[a-f0-9-]{36}$/i.test(result.session_id||'')||!safeDiditURL(result.url)||result.workflow_id!==workflow||result.vendor_data!==actor)throw Error('Sesioni nuk përputhet.');
     await onboarding('attach',{id:r.id,session_id:result.session_id,url:result.url});return reply(200,{url:result.url});
    }catch(e){await onboarding('failed',{id:r.id});throw e;}
   }
   if(body.action==='onboarding_status'){
    const r=await checkRegistration();return reply(200,r?{status:r.status,phone:r.phone,reason:r.reason,phoneVerified:!!r.phone_verified_at,...(r.status==='approved'?{firstName:r.first_name,lastName:r.last_name,dob:r.dob}:{})}:{status:'not_started'});
   }
   if(body.action==='onboarding_complete'){
    const r=await checkRegistration();if(!r)return reply(400,{error:'Përfundo fillimisht verifikimin.'});
    return reply(200,await onboarding('complete',{id:r.id,alias:String(body.alias||''),email:String(body.email||''),ranking_consent:body.ranking_consent===true}));
   }
   return reply(400,{error:'Veprim i pavlefshëm.'});
  }
  if(mode==='live')return reply(410,{error:'Verifikimi automatik kryhet gjatë regjistrimit. Për llogarinë ekzistuese kontakto stafin.'});
  if(body.action==='start'){
   if(body.consent!==diditConsentVersion)return reply(400,{error:'Konfirmo pëlqimin për dokumentin dhe selfie te Didit.'});
   const r=await rpc('apc_didit_reserve',{p_actor:actor,p_mode:mode,p_consent:diditConsentVersion});
   if(r.existing&&safeDiditURL(r.url))return reply(200,{url:r.url,mode});
   try{
    const result=await provider('session/',{workflow_id:workflow,vendor_data:actor,callback:'https://albpoker.club/regjister/?identity=return',callback_method:'initiator',language:'en'});
    if(!/^[a-f0-9-]{36}$/i.test(result.session_id||'')||!safeDiditURL(result.url)||result.workflow_id!==workflow||result.vendor_data!==actor)throw Error('Sesioni Didit nuk përputhet.');
    await rpc('apc_didit_attach',{p_id:r.id,p_session:result.session_id,p_url:result.url});return reply(200,{url:result.url,mode});
   }catch(e){await rpc('apc_identity_failed',{p_id:r.id});throw e;}
  }
  if(body.action==='status'){
   const r=await rpc('apc_didit_session',{p_actor:actor,p_mode:mode});if(!r)return reply(200,{status:'not_started',mode});
   if(r.session_id&&!['approved','declined','expired','abandoned','revoked','manual_approved','manual_declined'].includes(r.status)){
    const result=await provider('session/'+r.session_id+'/decision/');const decision=diditDecision(result,r.session_id,r.id,workflow!,actor);
    if(decision){const {document,...input}=decision;await rpc('apc_didit_decision',{...input,p_hash:await sha256(new TextEncoder().encode(JSON.stringify(result))),p_document_hash:await documentHash(document,Deno.env.get('APC_IDENTITY_HASH_SECRET')||''),p_live_auto:mode==='live'&&Deno.env.get('DIDIT_AUTO_VERIFY')==='true'});}
   }
   const updated=await rpc('apc_didit_session',{p_actor:actor,p_mode:mode});return reply(200,{status:updated.status,mode,review_reason:updated.review_reason,canResume:updated.status==='capture'&&safeDiditURL(updated.url)});
  }
  return reply(400,{error:'Veprim i panjohur.'});
 }catch(e){return reply(400,{error:e instanceof Error?e.message:'Verifikimi nuk u krye.'});}
});
