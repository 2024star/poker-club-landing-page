import {normalizeOtpPhone,otpPhoneError} from './otp-phone';
import {createClient,type SupabaseClient} from '@supabase/supabase-js';
import {loginEmail,validateNewPassword,isStaffPortal,authStorageKey} from './auth-rules';
import {normalizePhone} from '../server/rules';
declare global{interface Window{APC_CONFIG?:{supabaseUrl:string;supabasePublicKey:string;registrationEnabled:boolean;documentsEnabled:boolean;emailRecoveryEnabled?:boolean}}}
const config=()=>window.APC_CONFIG;
function validPublicKey(key:string){if(key.startsWith('sb_publishable_'))return true;if(key.startsWith('sb_secret_'))return false;try{const payload=JSON.parse(atob(key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));return payload.role==='anon'}catch{return false}}
export function configured(){const c=config();return !!c?.registrationEnabled&&/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(c.supabaseUrl)&&validPublicKey(c.supabasePublicKey)}
let db:SupabaseClient|null=null;
function client(){if(!configured())throw Error('Regjistrimi real po aktivizohet. Të dhënat personale nuk dërgohen ende.');return db??=createClient(config()!.supabaseUrl,config()!.supabasePublicKey,{auth:{storageKey:authStorageKey(location.pathname),persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}})}
function check(error:any){if(error){if(error.code==='23505')throw Error('Kjo llogari ose ID është e regjistruar tashmë.');if(error.code==='P0001')throw Error(error.message);if(error.status===429)throw Error('Shumë tentativa. Prit pak përpara se të provosh përsëri.');if(error.message?.includes('Invalid login'))throw Error('Emaili ose fjalëkalimi nuk është i saktë.');if(error.message?.includes('Email not confirmed'))throw Error('Konfirmo fillimisht emailin nga linku i dërguar.');throw Error('Veprimi nuk u krye. Provo sërish ose kontakto stafin.')}}
async function authenticated(){const c=client();const {data,error}=await c.auth.getUser();if(error||!data.user)throw Error('Identifikohu me email dhe fjalëkalim për të vazhduar.');return data.user;}
export async function portalRequest(path:string,body?:any):Promise<any>{
 if(path==='/api/config')return {liveReady:configured(),authMode:'password',emailRecoveryReady:!!config()?.emailRecoveryEnabled,documentsReady:!!config()?.documentsEnabled,networkConfigured:false,ocrReady:true,pushReady:false,inAppAlertsReady:true,version:'1.3.0'};
 const c=client();
 if(path==='/api/player-login'){
  if(body?.action==='send'){const phone=normalizeOtpPhone(body.phone);if(!phone)throw Error(otpPhoneError);body={...body,phone};}
  if(isStaffPortal(location.pathname))throw Error('Përdor hyrjen e stafit.');
  const session=await c.auth.getSession();
  const response=await fetch(config()!.supabaseUrl+'/functions/v1/apc-player-login',{method:'POST',headers:{'Content-Type':'application/json',apikey:config()!.supabasePublicKey,...(session.data.session?{Authorization:'Bearer '+session.data.session.access_token}:{})},body:JSON.stringify(body)});
  const result=await response.json();if(!response.ok)throw Error(result.error||'Hyrja nuk u krye.');
  if(body.action==='verify'&&result.access_token){const {error}=await c.auth.setSession(result);check(error);return {ok:true};}return result;
 }
 if(path==='/api/auth'){
  if(body.action==='logout'){const {error}=await c.auth.signOut({scope:'local'});check(error);return {ok:true}}
  if(body.action==='register_device'){
   if(isStaffPortal(location.pathname))throw Error('Regjistrimi i lojtarëve nuk hapet te stafi.');
   const current=await c.auth.getSession();
   if(current.data.session){
    const status=await c.rpc('apc_portal_snapshot');
    if(status.error?.code==='P0001'&&status.error.message.includes('Llogaria është hequr nga aplikacioni')){const {error}=await c.auth.signOut({scope:'local'});check(error);}
    else{await authenticated();return {ok:true};}
   }
   const {error}=await c.auth.signInAnonymously();
   if(error?.code==='anonymous_provider_disabled')throw Error('Regjistrimi pa SMS po aktivizohet. Provo sërish pas pak.');
   check(error);return {ok:true};
  }
  if(body.action==='register'){if(isStaffPortal(location.pathname))throw Error('Llogaritë e stafit caktohen nga administratori.');
   validateNewPassword(String(body.password||''));
   const {data,error}=await c.auth.signUp({email:body.email.trim(),password:body.password,options:{emailRedirectTo:location.origin+'/regjister/'}});check(error);
   return {ok:true,needsConfirmation:!data.session};
  }
  if(body.action==='login'&&isStaffPortal(location.pathname)){const response=await fetch(config()!.supabaseUrl+'/functions/v1/apc-staff-login',{method:'POST',headers:{'Content-Type':'application/json',apikey:config()!.supabasePublicKey},body:JSON.stringify({username:body.email,password:body.password})});const result=await response.json();if(!response.ok)throw Error(result.error||'Hyrja nuk u krye.');const {error}=await c.auth.setSession(result);check(error);return {ok:true}}
  if(body.action==='login'){const {error}=await c.auth.signInWithPassword({email:loginEmail(body.email),password:body.password});check(error);return {ok:true}}
  if(body.action==='reset'){if(!config()?.emailRecoveryEnabled)throw Error('Rikthimi me email aktivizohet në fazën e verifikimit. Për momentin kontakto stafin.');const {error}=await c.auth.resetPasswordForEmail(body.email.trim(),{redirectTo:location.origin+'/regjister/?recovery=1'});check(error);return {ok:true}}
  if(body.action==='password'){if(isStaffPortal(location.pathname)){if(String(body.password||'').length<12||String(body.password||'').length>128)throw Error('Fjalëkalimi i stafit duhet të ketë 12–128 karaktere.');}else validateNewPassword(String(body.password||''));await authenticated();const {error}=await c.auth.updateUser({password:body.password});check(error);await c.auth.signOut({scope:'others'});return {ok:true}}
  throw Error('Veprim i panjohur.');
 }
 await authenticated();
 if(path==='/api/verification-profile'){const {data,error}=await c.rpc('apc_staff_verification_access',{p_member:body.member_id});check(error);return data;}
 if(path==='/api/identity'){const {data,error}=await c.functions.invoke('apc-identity',{body});if(error){const result=await error.context?.json().catch(()=>({}));throw Error(result?.error||'Verifikimi nuk u hap.')}return data;}
 if(path==='/api/identity-status'){const {data,error}=await c.rpc('apc_identity_status');check(error);return data;}
 if(path==='/api/identity-reviews'){const {data,error}=await c.rpc('apc_identity_reviews');check(error);return data;}
 if(path==='/api/identity-review'){const {data,error}=await c.rpc('apc_identity_review',{p_id:body.id,p_approve:body.approve,p_reason:body.reason,p_checked:body.checked});check(error);return data;}
 if(path==='/api/admin-player'){const {data,error}=await c.rpc('apc_admin_player',{p_action:body.action,p_member:body.member_id??null,p_data:body.data??{}});check(error);return data;}
 if(path==='/api/floor-shift'){const {data,error}=await c.rpc('apc_floor_shift_action',{p_action:body.action,p_session_id:body.session_id??null,p_operator_code:body.operator_code??null,p_membership_id:body.membership_id??null});check(error);return data;}
 if(path==='/api/shift'){const {data,error}=await c.rpc('apc_shift_action',{p_action:body.action,p_shift_id:body.shift_id??null});check(error);return data;}
 if(path==='/api/shifts'){const {data,error}=await c.rpc('apc_shift_history',{p_from:body.from,p_to:body.to});check(error);return data;}
 if(path==='/api/staff-account'){const {data,error}=await c.functions.invoke('apc-staff-admin',{body});if(error){const result=await error.context?.json().catch(()=>({}));throw Error(result?.error||'Llogaria nuk u krijua.')}return data;}
 if(path==='/api/activity'){const {data,error}=await c.rpc('apc_activity',{p_from:body.from,p_to:body.to,p_before:body.before??null,p_search:body.search||'',p_limit:50});check(error);return data;}
 if(path==='/api/report'){const {data,error}=await c.rpc('apc_operations_report',{p_from:body.from,p_to:body.to});check(error);return data;}
 if(path==='/api/club'){
  if(!body){const {data,error}=await c.rpc(isStaffPortal(location.pathname)?'apc_staff_snapshot':'apc_portal_snapshot');check(error);return data}

  const {action,...payload}=body;if(action==='queue_move'){const {data,error}=await c.rpc('apc_queue_move',{p_entry_id:payload.entry_id,p_direction:payload.direction,p_neighbor_id:payload.neighbor_id});check(error);return data;}if(action==='manual_verify'){const {data,error}=await c.rpc('apc_manual_verify',{p_member:payload.member_id,p_verified:payload.verified,p_checked:payload.checked===true,p_reason:payload.reason});check(error);return data;}if(action==='transfer'){const {data,error}=await c.rpc('apc_transfer_player',{p_entry_id:payload.entry_id,p_target_id:payload.target_id,p_present:payload.present===true});check(error);return data;}if(['table','table_close','table_open'].includes(action)){const {data,error}=await c.rpc('apc_staff_table',{p_action:action==='table'?'create':action==='table_close'?'close':'open',p_data:payload});check(error);return data;}if(action==='seat_player'){const {data,error}=await c.rpc('apc_staff_seat',{p_entry_id:payload.entry_id,p_present:payload.present===true});check(error);return data;}if(['enqueue','confirm_presence'].includes(action)){const {data,error}=await c.rpc('apc_staff_queue',{p_action:action,p_data:payload});check(error);return data;}if(action==='profile')payload.phone=normalizePhone(payload.phone);
  const {data,error}=await c.rpc('apc_portal_action',{p_action:action,p_data:payload});check(error);return data;
 }
 if(path==='/api/document'){
  if(!config()?.documentsEnabled)throw Error('Ngarkimi privat i dokumenteve po aktivizohet.');
  const {data,error}=await c.functions.invoke('apc-documents',{body});if(error){try{const result=await error.context?.json();if(result?.error)throw Error(result.error)}catch(e:any){if(e?.message&&!e.message.includes('JSON'))throw e}throw Error('Dokumenti nuk u ngarkua. Provo përsëri.')}if(data?.error)throw Error(data.error);return data;
 }
 if(path==='/api/network'){const {data,error}=await c.rpc('apc_network_status');check(error);return data;}
 throw Error('Veprim i panjohur.');
}
export async function documentBlob(memberId?:string){
 const c=client();const actor=await authenticated();let ticket:string|undefined;if(memberId&&memberId!==actor.id){const result=await c.rpc('apc_staff_document_ticket',{p_member:memberId});check(result.error);ticket=result.data;}const {data}=await c.auth.getSession();
 const response=await fetch(config()!.supabaseUrl+'/functions/v1/apc-documents',{method:'POST',headers:{Authorization:'Bearer '+data.session!.access_token,apikey:config()!.supabasePublicKey,'Content-Type':'application/json'},body:JSON.stringify({action:'download',member_id:memberId,ticket})});
 if(!response.ok){const result=await response.json().catch(()=>({}));throw Error(result.error||'Dokumenti nuk u hap.');}
 const file=await response.blob();if(!['image/jpeg','image/png','application/pdf'].includes(file.type))throw Error('Formati i dokumentit nuk pranohet.');return file;
}
export function watchAuth(callback:()=>void){if(!configured())return()=>{};const {data}=client().auth.onAuthStateChange(event=>{if(event==='PASSWORD_RECOVERY')window.dispatchEvent(new Event('apc-password-recovery'));setTimeout(callback,0)});return()=>data.subscription.unsubscribe()}

async function adminDocumentResponse(memberId:string,side?:string){
 const c=client();await authenticated();if(!isStaffPortal(location.pathname))throw Error('Dokumentet hapen nga paneli i administratorit.');
 const {data}=await c.auth.getSession();
 const response=await fetch(config()!.supabaseUrl+'/functions/v1/apc-documents',{method:'POST',headers:{Authorization:'Bearer '+data.session!.access_token,apikey:config()!.supabasePublicKey,'Content-Type':'application/json'},body:JSON.stringify({action:side?'admin_download':'admin_list',member_id:memberId,...(side?{side}:{})})});
 if(!response.ok){const result=await response.json().catch(()=>({}));throw Error(result.error||'Dokumenti nuk u hap.');}return response;
}
export async function adminDocumentSides(memberId:string):Promise<string[]>{const data=await(await adminDocumentResponse(memberId)).json();if(!Array.isArray(data.sides)||!data.sides.length||data.sides.some((side:string)=>!['front','back','selfie','stored'].includes(side)))throw Error('Dokumenti nuk është i disponueshëm.');return data.sides;}
export async function adminDocumentBlob(memberId:string,side:string):Promise<Blob>{const file=await(await adminDocumentResponse(memberId,side)).blob();if(file.size>10*1024*1024||!['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type))throw Error('Formati i dokumentit nuk pranohet.');return file;}
