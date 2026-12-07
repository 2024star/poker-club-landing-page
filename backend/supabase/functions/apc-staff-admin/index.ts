import {createClient} from 'npm:@supabase/supabase-js@2';
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||'',allowed=['https://albpoker.club','https://www.albpoker.club'];const headers={'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':allowed.includes(origin)?origin:allowed[0],'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin'};const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers});
 if(origin&&!allowed.includes(origin))return reply(403,{error:'Origjinë e palejuar.'});if(req.method==='OPTIONS')return new Response(null,{headers});if(req.method!=='POST')return reply(405,{error:'Metodë e palejuar.'});
 try{
 const authorization=req.headers.get('authorization')||'';const url=Deno.env.get('SUPABASE_URL')!,user=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
 const identity=await user.auth.getUser();if(identity.error||!identity.data.user)return reply(401,{error:'Identifikohu përsëri.'});const profile=await user.rpc('apc_staff_snapshot');if(profile.error||profile.data?.role!=='admin')return reply(403,{error:'Kërkohet administrator.'});
 const raw=await req.text();if(raw.length>2048)return reply(400,{error:'Kërkesë e pavlefshme.'});const body=JSON.parse(raw),username=String(body.username||'').trim().toLowerCase(),name=String(body.name||'').trim(),password=String(body.password||'');
 if(!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)||['admin','administrator','system','sistemi','support','apc'].includes(username)||name.length<2||name.length>100||password.length<6||password.length>12)return reply(400,{error:'Përdoruesi: 3–32 karaktere; emri: 2–100; fjalëkalimi: 6–12.'});
 const service=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}}),existing=await service.rpc('apc_staff_login_identity',{p_username:username});if(existing.error)throw Error();if(existing.data)return reply(409,{error:'Ky përdorues ekziston.'});
 const created=await service.auth.admin.createUser({email:'staff-'+crypto.randomUUID()+'@staff.albpoker.club',password,email_confirm:true});if(created.error||!created.data.user)throw Error();
 const result=await service.rpc('apc_provision_floor',{p_admin:identity.data.user.id,p_user_id:created.data.user.id,p_username:username,p_name:name});if(result.error){await service.auth.admin.deleteUser(created.data.user.id);return reply(400,{error:'Llogaria nuk u krijua. Kontrollo përdoruesin dhe provo përsëri.'});}
 return reply(200,{ok:true,username,name});
 }catch{return reply(500,{error:'Llogaria nuk u krijua. Provo përsëri.'});}
});
