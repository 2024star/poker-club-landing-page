import {readFile,readdir} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {PGlite} from '../portal-src/node_modules/@electric-sql/pglite/dist/index.js';
import ts from '../portal-src/node_modules/typescript/lib/typescript.js';
const didit=ts.transpile(await readFile('backend/supabase/functions/_shared/didit.ts','utf8'),{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022});
const url='data:text/javascript;base64,'+Buffer.from(didit).toString('base64');
const source=(await readFile('backend/supabase/functions/_shared/phone-login.ts','utf8')).replace("'./didit.ts'",JSON.stringify(url));
const {loginPhone,loginProof}=await import('data:text/javascript;base64,'+Buffer.from(ts.transpile(source,{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022})).toString('base64'));
assert.equal(loginPhone('+355 69 (000) 0003'),'+355690000003');for(const p of ['0690000003','bad','+123',null])assert.equal(loginPhone(p),null);
const now=new Date().toISOString(),row={id:randomUUID(),provider_request:randomUUID(),phone:'+355690000003',created_at:now};
const proof={request_id:row.provider_request,vendor_data:row.id,status:'Approved',phone:{full_number:row.phone,status:'Approved',verification_method:'whatsapp',verified_at:now}};
assert(loginProof(proof,row));for(const patch of [{status:'Failed'},{request_id:randomUUID()},{vendor_data:randomUUID()},{phone:null},{phone:{...proof.phone,verification_method:'sms'}},{phone:{...proof.phone,full_number:'+355690000004'}},{phone:{...proof.phone,verified_at:'2000-01-01'}}])assert(!loginProof({...proof,...patch},row));
const db=new PGlite();try{
await db.exec(`create role anon;create role authenticated;create role service_role;create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);create schema auth;create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.jwt() returns jsonb language sql as $$select '{}'::jsonb$$;grant usage on schema auth to authenticated;grant execute on function auth.uid(),auth.jwt() to authenticated;`);
for(const f of (await readdir('backend/supabase/migrations')).sort())await db.exec(await readFile('backend/supabase/migrations/'+f,'utf8'));
const actor=randomUUID(),peer=randomUUID(),floor=randomUUID();
for(const [id,phone,verified] of [[actor,'+355690000003',true],[peer,'+355690000004',false],[floor,'+355690000005',true]])await db.query("insert into public.apc_members(id,full_name,alias,phone,dob,doc_type,verified,phone_verified) values($1::uuid,'Synthetic',$1::text,$2,'1990-01-01','id',true,$3)",[id,phone,verified]);
await db.query("insert into public.apc_staff values($1,'floor')",[floor]);
const hash=()=>createHash('sha256').update(randomUUID()).digest('hex'),rpc=async(action,data)=>(await db.query('select public.apc_phone_login_action($1,$2) d',[action,JSON.stringify(data)])).rows[0].d;
async function reserve(phone){const secret_hash=hash();return {secret_hash,...await rpc('reserve',{phone,secret_hash,ip_hash:hash()})};}
let a=await reserve('+355690000003');assert.equal(a.member_id,actor);assert.equal((await reserve('+355690000003')).limited,true);
for(const phone of ['+355690000004','+355690000005','+355690000009']){const r=await reserve(phone);assert.equal(r.member_id,null);assert.equal(await rpc('attempt',{secret_hash:r.secret_hash}),null);}
const sid=randomUUID(),vid=randomUUID();assert.equal(await rpc('consume',{secret_hash:a.secret_hash}),null);
await rpc('attach',{secret_hash:a.secret_hash,request_id:sid,verification_id:vid});const claimed=await rpc('attempt',{secret_hash:a.secret_hash});assert.equal(claimed.member_id,actor);assert.equal(claimed.provider_request,sid);assert.equal(await rpc('attempt',{secret_hash:a.secret_hash}),null);
await rpc('retry',{secret_hash:a.secret_hash});await rpc('attempt',{secret_hash:a.secret_hash});let consumed=await rpc('consume',{secret_hash:a.secret_hash});assert.equal(consumed.member_id,actor);assert.equal(await rpc('consume',{secret_hash:a.secret_hash}),null);assert.equal(await rpc('attempt',{secret_hash:a.secret_hash}),null);
await db.query("update apc_private.apc_phone_logins set created_at=clock_timestamp()-interval '2 minutes' where phone=$1",[a.phone]);
a=await reserve(a.phone);await rpc('attach',{secret_hash:a.secret_hash,request_id:sid,verification_id:vid});for(let i=0;i<3;i++){assert(await rpc('attempt',{secret_hash:a.secret_hash}));await rpc('retry',{secret_hash:a.secret_hash})}assert.equal(await rpc('attempt',{secret_hash:a.secret_hash}),null);
await db.query("update apc_private.apc_phone_logins set created_at=clock_timestamp()-interval '2 minutes' where phone=$1",[a.phone]);a=await reserve(a.phone);await rpc('attach',{secret_hash:a.secret_hash,request_id:sid,verification_id:vid});await rpc('attempt',{secret_hash:a.secret_hash});await db.query('update public.apc_members set phone_verified=false where id=$1',[actor]);assert.equal(await rpc('consume',{secret_hash:a.secret_hash}),null);
await db.exec('set role authenticated');await assert.rejects(()=>rpc('reserve',{phone:'+355690000003',secret_hash:hash(),ip_hash:hash()}));await assert.rejects(()=>db.query('select * from apc_private.apc_phone_logins'));await db.exec('reset role;set role anon');await assert.rejects(()=>rpc('consume',{secret_hash:a.secret_hash}));await db.exec('reset role');
assert.equal((await db.query('select count(*) n from public.apc_members')).rows[0].n,3);
console.log('PASS WhatsApp login: strict provider proof; same member; no new profiles; staff/unverified/unknown excluded; cooldown; attempt limit; atomic claim and consume; replay rejected; fresh ownership checked; private table/RPC denied to browsers.');
}catch(e){console.error(e.message);process.exitCode=1}finally{await db.close()}
