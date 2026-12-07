import {createClient} from 'npm:@supabase/supabase-js@2.120.0';
// APC has returned to staff verification. Credentials cannot turn this route back on.
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||'',origins=['https://albpoker.club','https://www.albpoker.club'];const headers={'Content-Type':'application/json','Cache-Control':'no-store, private','Access-Control-Allow-Origin':origins.includes(origin)?origin:origins[0],'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin'};const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers});
 if(!origins.includes(origin))return reply(403,{error:'Origjinë e palejuar.'});if(req.method==='OPTIONS')return new Response(null,{headers});if(req.method!=='POST')return reply(405,{error:'Metodë e palejuar.'});
 const token=req.headers.get('authorization')?.replace(/^Bearer\s+/i,'')||'',client=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}}),identity=await client.auth.getUser(token);if(identity.error||!identity.data.user)return reply(401,{error:'Identifikohu përsëri.'});
 try{const body=await req.json();return body.action==='config'?reply(200,{ready:false,provider:null,verificationMode:'manual'}):reply(410,{error:'Verifikimi kryhet manualisht nga floormani.'})}catch{return reply(400,{error:'Kërkesë e pavlefshme.'})}
});
