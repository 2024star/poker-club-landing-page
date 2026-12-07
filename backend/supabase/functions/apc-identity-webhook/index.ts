import {createClient} from 'npm:@supabase/supabase-js@2.120.0';
import {hmacValid,sha256,parseDecision,documentHash} from '../_shared/identity.ts';
Deno.serve(async req=>{
 const reply=(status:number)=>new Response(JSON.stringify({ok:status===200}),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 if(req.method!=='POST')return reply(405);const key=Deno.env.get('VERIFF_API_KEY'),secret=Deno.env.get('VERIFF_SHARED_SECRET');if(!key||!secret||Deno.env.get('VERIFF_ENABLED')!=='true')return reply(503);
 if(req.headers.get('x-auth-client')!==key)return reply(401);if(Number(req.headers.get('content-length')||0)>262144)return reply(413);
 try{const bytes=new Uint8Array(await req.arrayBuffer());if(bytes.length>262144)return reply(413);if(!await hmacValid(bytes,req.headers.get('x-hmac-signature')||'',secret))return reply(401);
 const payload=JSON.parse(new TextDecoder().decode(bytes)),input=parseDecision(payload),db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
 const result=await db.rpc('apc_identity_decision',{...input,p_hash:await sha256(bytes),p_document_hash:await documentHash(payload.verification?.document,Deno.env.get('APC_IDENTITY_HASH_SECRET')||''),p_live_auto:Deno.env.get('VERIFF_MODE')==='live'&&Deno.env.get('VERIFF_DOCUMENT_SELFIE_CONFIRMED')==='true'&&Deno.env.get('APC_AUTO_VERIFY')==='true'});return reply(result.error?503:200);
 }catch{return reply(400)}
});
