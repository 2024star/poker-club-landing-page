import {createClient} from 'npm:@supabase/supabase-js@2.120.0';
import {validMember,diditDocumentMedia,boundedDocument} from './media.ts';
import {avatarThumbnail} from './thumbnail.ts';
const origins=new Set(['https://albpoker.club','https://www.albpoker.club']);
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get('Origin')||'';
 const h=new Headers({'Cache-Control':'no-store, private','Pragma':'no-cache','Vary':'Origin','X-Content-Type-Options':'nosniff','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type'});
 if(origins.has(origin))h.set('Access-Control-Allow-Origin',origin);
 const json=(status:number,error:string)=>{const headers=new Headers(h);headers.set('Content-Type','application/json');return new Response(JSON.stringify({error}),{status,headers});};
 if(req.method==='OPTIONS')return new Response(null,{status:origins.has(origin)?204:403,headers:h});
 if(req.method!=='POST'||!origins.has(origin))return json(403,'Veprim i palejuar.');
 const token=req.headers.get('Authorization')?.replace(/^Bearer\s+/i,'');if(!token)return json(401,'Identifikohu si staf.');
 const url=Deno.env.get('SUPABASE_URL')!;
 const auth=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:identity,error}=await auth.auth.getUser(token);if(error||!identity.user)return json(401,'Identifikimi ka skaduar.');
 const db=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
 try{
  const body=await req.json();if(!validMember(body.member_id))return json(400,'Lojtar i pavlefshëm.');
  const variant=body.variant??'original';if(variant!=='original'&&variant!=='thumbnail')return json(400,'Format i pavlefshëm.');
  const actor=identity.user.id;
  const {data:context,error:denied}=await db.rpc('apc_staff_avatar_context',{p_actor:actor,p_member:body.member_id});
  if(denied)return json(403,'Vetëm stafi ka akses te fotografia.');
  if(!context)return json(404,'Selfieja e verifikuar nuk është e disponueshme.');
  const key=Deno.env.get('DIDIT_API_KEY'),workflow=Deno.env.get('DIDIT_WORKFLOW_ID');
  if(!key||!workflow)return json(503,'Fotografia nuk është e disponueshme.');
  const decision=await fetch('https://verification.didit.me/v3/session/'+context.session_id+'/decision/',{headers:{'x-api-key':key,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!decision.ok)return json(502,'Fotografia nuk u hap.');
  const selfie=diditDocumentMedia(await decision.json(),context,workflow).selfie;
  if(!selfie)return json(404,'Selfieja nuk është e disponueshme.');
  const image=await boundedDocument(await fetch(selfie,{redirect:'error',signal:AbortSignal.timeout(20000)}));
  if(!['image/jpeg','image/png','image/webp'].includes(image.mime))return json(404,'Selfieja nuk është e disponueshme.');
  const [staff,member]=await Promise.all([db.from('apc_staff').select('role').eq('user_id',actor).maybeSingle(),db.from('apc_members').select('verified,archived_at').eq('id',body.member_id).maybeSingle()]);
  if(!['floor','admin'].includes(staff.data?.role||'')||!member.data?.verified||member.data.archived_at)return json(403,'Fotografia nuk është e disponueshme.');
  const bytes=variant==='thumbnail'?avatarThumbnail(image.bytes,image.mime):image.bytes;
  if(!bytes)return json(422,'Miniatura nuk është e disponueshme.');
  h.set('Content-Type',variant==='thumbnail'?'image/jpeg':image.mime);h.set('Content-Disposition','inline');h.set('Content-Security-Policy',"sandbox; default-src 'none'");
  return new Response(bytes,{headers:h});
 }catch{return json(400,'Fotografia nuk është e disponueshme.');}
});
