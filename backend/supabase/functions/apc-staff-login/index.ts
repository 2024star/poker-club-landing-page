import {createClient} from 'npm:@supabase/supabase-js@2';
const origins=new Set(['https://albpoker.club','https://www.albpoker.club']);
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||'';const headers={'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':origins.has(origin)?origin:'https://albpoker.club','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin'};
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers});
 if(origin&&!origins.has(origin))return reply(403,{error:'Origjinë e palejuar.'});if(req.method==='OPTIONS')return new Response(null,{headers});if(req.method!=='POST')return reply(405,{error:'Metodë e palejuar.'});
 try{
 const raw=await req.text();if(raw.length>2048)return reply(400,{error:'Kërkesë e pavlefshme.'});const body=JSON.parse(raw),username=String(body.username||'').trim().toLowerCase(),password=String(body.password||'');
 if(!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)||!password||password.length>128)return reply(401,{error:'Përdoruesi ose fjalëkalimi nuk është i saktë.'});
 const url=Deno.env.get('SUPABASE_URL')!,service=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
 const gate=await service.rpc('apc_staff_login_gate',{p_username:username});if(gate.error)throw Error();if(!gate.data)return reply(429,{error:'Shumë tentativa. Provo përsëri pas 15 minutash.'});
 const identity=await service.rpc('apc_staff_login_identity',{p_username:username});if(identity.error)throw Error();
 if(!identity.data)return reply(401,{error:'Përdoruesi ose fjalëkalimi nuk është i saktë.'});
 const auth=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}}),result=await auth.auth.signInWithPassword({email:identity.data.email,password});
 if(result.error||!result.data.session)return reply(401,{error:'Përdoruesi ose fjalëkalimi nuk është i saktë.'});
 const fresh=await service.rpc('apc_staff_login_identity',{p_username:username});if(fresh.error||fresh.data?.id!==result.data.user.id){await auth.auth.signOut({scope:'local'});return reply(401,{error:'Aksesi i stafit nuk është aktiv.'});}
 await service.rpc('apc_staff_login_gate',{p_username:username,p_success:true});
 return reply(200,{access_token:result.data.session.access_token,refresh_token:result.data.session.refresh_token});
 }catch{return reply(500,{error:'Hyrja nuk u krye. Provo përsëri.'});}
});
