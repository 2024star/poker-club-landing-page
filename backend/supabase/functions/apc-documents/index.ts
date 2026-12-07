import {createClient} from 'npm:@supabase/supabase-js@2.120.0';
const allowedOrigins=new Set(['https://albpoker.club','https://www.albpoker.club']);
const json=(data:unknown,status:number,headers:Headers)=>{headers.set('Content-Type','application/json');return new Response(JSON.stringify(data),{status,headers})};
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get('Origin')||'';const h=new Headers({'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Vary':'Origin'});
 if(allowedOrigins.has(origin))h.set('Access-Control-Allow-Origin',origin);
 if(req.method==='OPTIONS')return new Response(null,{status:allowedOrigins.has(origin)?204:403,headers:h});
 if(req.method!=='POST')return json({error:'Metodë e pavlefshme.'},405,h);
 if(!allowedOrigins.has(origin))return json({error:'Origjinë e pavlefshme.'},403,h);
 const url=Deno.env.get('SUPABASE_URL')!,anon=Deno.env.get('SUPABASE_ANON_KEY')!,service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
 const token=req.headers.get('Authorization')?.replace(/^Bearer\s+/i,'');if(!token)return json({error:'Identifikohu për të vazhduar.'},401,h);
 const authClient=createClient(url,anon,{global:{headers:{Authorization:'Bearer '+token}},auth:{persistSession:false,autoRefreshToken:false}});
 const {data:identity,error:authError}=await authClient.auth.getUser(token);if(authError||!identity.user)return json({error:'Identifikimi ka skaduar. Hyr përsëri.'},401,h);
 const actor=identity.user.id;const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 try{
  if(req.headers.get('Content-Type')?.includes('multipart/form-data')){
   const length=Number(req.headers.get('Content-Length')||0);if(length>5500000)return json({error:'Dokumenti duhet të jetë deri në 5 MB.'},413,h);
   const f=await req.formData(),file=f.get('file');if(!(file instanceof File)||file.size>5242880||file.size<12)return json({error:'Zgjidh JPG, PNG ose PDF deri në 5 MB.'},400,h);
   const buffer=await file.arrayBuffer(),bytes=new Uint8Array(buffer);
   const jpeg=file.type==='image/jpeg'&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
   const png=file.type==='image/png'&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v);
   const pdf=file.type==='application/pdf'&&new TextDecoder().decode(bytes.slice(0,5))==='%PDF-';
   if(!jpeg&&!png&&!pdf)return json({error:'Formati nuk pranohet. Përdor JPG, PNG ose PDF.'},400,h);
   const {data:profile,error:profileError}=await db.from('apc_members').select('id,verified,doc_key').eq('id',actor).maybeSingle();
   if(profileError||!profile)return json({error:'Ruaj profilin përpara dokumentit.'},400,h);
   if(profile.verified)return json({error:'Për zëvendësimin e dokumentit kontakto administratorin.'},403,h);
   const key=actor+'/'+crypto.randomUUID()+(jpeg?'.jpg':png?'.png':'.pdf');
   const {error:uploadError}=await db.storage.from('apc-identities').upload(key,buffer,{contentType:file.type,upsert:false,cacheControl:'0'});
   if(uploadError)return json({error:'Dokumenti nuk u ruajt. Provo përsëri.'},500,h);
   const {error:recordError}=await db.rpc('apc_action',{p_actor:actor,p_action:'document',p_data:{key}});
   if(recordError){await db.storage.from('apc-identities').remove([key]);return json({error:'Lidhja me profilin nuk u ruajt. Provo përsëri.'},400,h);}
   // Prior versions stay private pending the operator's retention policy; never overwrite a verified original.
   return json({ok:true},200,h);
  }
  const body=await req.json();if(body.action!=='download')return json({error:'Veprim i panjohur.'},400,h);
  const member=body.member_id||actor;if(!/^[0-9a-f-]{36}$/i.test(member))return json({error:'ID e pavlefshme.'},400,h);
  const {data:key,error:keyError}=member!==actor?await db.rpc('apc_redeem_document_ticket',{p_actor:actor,p_member:member,p_ticket:body.ticket||null}):await db.rpc('apc_document_key',{p_actor:actor,p_member:member});
  if(keyError)return json({error:'Nuk ke akses te ky dokument.'},403,h);if(!key)return json({error:'Dokumenti mungon.'},404,h);
  const {data:file,error:downloadError}=await db.storage.from('apc-identities').download(key);
  if(downloadError||!file)return json({error:'Dokumenti nuk u hap.'},404,h);
  h.set('Content-Type',file.type);h.set('Content-Disposition','attachment; filename="APC-dokument'+(file.type==='application/pdf'?'.pdf':file.type==='image/png'?'.png':'.jpg')+'"');h.set('Content-Security-Policy',"sandbox; default-src 'none'");
  return new Response(file,{headers:h});
 }catch{return json({error:'Veprimi nuk u përfundua. Provo përsëri.'},400,h)}
});
