import {createClient} from 'npm:@supabase/supabase-js@2.120.0';
import {consentVersion,safeVerificationURL,hmacValid} from '../_shared/identity.ts';
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||'',allowed=['https://albpoker.club','https://www.albpoker.club'];const h={'Content-Type':'application/json','Cache-Control':'no-store, private','Access-Control-Allow-Origin':allowed.includes(origin)?origin:allowed[0],'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin'};const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:h});
 if(!allowed.includes(origin))return reply(403,{error:'Origjinë e palejuar.'});if(req.method==='OPTIONS')return new Response(null,{headers:h});if(req.method!=='POST')return reply(405,{error:'Metodë e palejuar.'});
 const url=Deno.env.get('SUPABASE_URL')!,anon=Deno.env.get('SUPABASE_ANON_KEY')!,token=req.headers.get('authorization')?.replace(/^Bearer\s+/i,'')||'';
 const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}}),identity=await auth.auth.getUser(token);if(identity.error||!identity.data.user)return reply(401,{error:'Identifikohu përsëri.'});
 const key=Deno.env.get('VERIFF_API_KEY'),secret=Deno.env.get('VERIFF_SHARED_SECRET'),base=Deno.env.get('VERIFF_BASE_URL'),mode=Deno.env.get('VERIFF_MODE');
 const ready=Deno.env.get('VERIFF_ENABLED')==='true'&&Deno.env.get('VERIFF_DOCUMENT_SELFIE_CONFIRMED')==='true'&&!!key&&!!secret&&(Deno.env.get('APC_IDENTITY_HASH_SECRET')||'').length>=32&&!!base&&['test','live'].includes(mode||'');
 let reservation:string|undefined;const service=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
 try{
 const raw=await req.text();if(raw.length>2048)return reply(400,{error:'Kërkesë e pavlefshme.'});const body=JSON.parse(raw);
 if(body.action==='config')return reply(200,{ready,provider:'Veriff',mode:ready?mode:null,consentVersion});
 if(body.action!=='start')return reply(400,{error:'Veprim i panjohur.'});if(!ready)return reply(503,{error:'Verifikimi me dokument dhe selfie nuk është aktivizuar ende. Kontakto administratorin.'});
 if(body.consent!==true||body.consentVersion!==consentVersion)return reply(400,{error:'Lexo dhe konfirmo informacionin për verifikimin.'});
 const endpoint=new URL(base!);if(endpoint.protocol!=='https:'||!endpoint.hostname.endsWith('.veriff.com')||endpoint.username||endpoint.password||endpoint.port)throw Error();
 const r=await service.rpc('apc_identity_reserve',{p_actor:identity.data.user.id,p_mode:mode,p_consent:consentVersion});if(r.error)return reply(400,{error:r.error.message});reservation=r.data.id;
 if(r.data.existing){if(!safeVerificationURL(r.data.url))throw Error();return reply(200,{url:r.data.url})}
 const payload=JSON.stringify({verification:{vendorData:reservation,callback:'https://albpoker.club/regjister/?identity=return'}});
 const response=await fetch(endpoint.origin+'/v1/sessions',{method:'POST',headers:{'Content-Type':'application/json','X-AUTH-CLIENT':key!},body:payload,signal:AbortSignal.timeout(20000)});const bytes=new Uint8Array(await response.arrayBuffer());
 if(!response.ok||bytes.length>65536||response.headers.get('x-auth-client')!==key||!await hmacValid(bytes,response.headers.get('x-hmac-signature')||'',secret!))throw Error();
 const data=JSON.parse(new TextDecoder().decode(bytes)),v=data.verification;if(!v?.id||!safeVerificationURL(v.url))throw Error();
 const saved=await service.rpc('apc_identity_attach',{p_id:reservation,p_session:v.id,p_url:v.url});if(saved.error)throw Error();return reply(200,{url:v.url});
 }catch{if(reservation)await service.rpc('apc_identity_failed',{p_id:reservation});return reply(502,{error:'Verifikimi nuk u hap. Provo përsëri ose kontakto administratorin.'});}
});
