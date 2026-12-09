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

const actor=randomUUID(),other=randomUUID(),phone='+355690000020',secret_hash=createHash('sha256').update(randomUUID()).digest('hex');
const rpc=async(action,data)=>(await db.query('select public.apc_phone_login_action($1,$2) d',[action,JSON.stringify(data)])).rows[0].d;
let reg=await rpc('reserve',{purpose:'register',actor,phone,secret_hash,ip_hash:'1'.repeat(64)});assert.equal(reg.member_id,null);assert.equal(reg.actor_id,actor);
assert.equal(await rpc('complete',{actor,secret_hash,first_name:'Ardi',last_name:'Test',alias:'ArdiNew'}),null);
const session=randomUUID(),vid=randomUUID();await rpc('attach',{actor,secret_hash,request_id:session,verification_id:vid});
assert.equal(await rpc('attempt',{actor:other,secret_hash}),null);assert(await rpc('attempt',{actor,secret_hash}));assert.equal(await rpc('verified_registration',{actor:other,secret_hash}),null);assert((await rpc('verified_registration',{actor,secret_hash})).ok);
assert.equal(await rpc('complete',{actor:other,secret_hash,first_name:'Wrong',last_name:'Player',alias:'Wrong'}),null);
await assert.rejects(()=>rpc('complete',{actor,secret_hash,first_name:'Ardi',last_name:'Test',alias:'ArdiNew',email:'bad email'}));
await rpc('complete',{actor,secret_hash,first_name:'Ardi',last_name:'Test',alias:'ArdiNew',email:'',phone:'+123456789',verified:true,dob:'1990-01-01'});
let member=(await db.query('select * from public.apc_members where id=$1',[actor])).rows[0];assert.equal(member.phone,phone);assert.equal(member.verified,false);assert.equal(member.phone_verified,true);assert.equal(member.dob,null);assert.equal(member.doc_type,null);assert.equal(member.contact_email,null);assert.equal(member.full_name,'Ardi Test');
assert((await rpc('complete',{actor,secret_hash})).ok);
// Existing basic members log in without ID. Their own phone proof remains the only login factor.
await db.query("update apc_private.apc_phone_logins set created_at=clock_timestamp()-interval '2 minutes' where phone=$1",[phone]);const loginHash=createHash('sha256').update(randomUUID()).digest('hex');const login=await rpc('reserve',{phone,secret_hash:loginHash,ip_hash:'2'.repeat(64)});assert.equal(login.member_id,actor);
// Give the synthetic member a known balance; assert ALL score data stays server-side until ID approval.
await db.query("insert into public.apc_gl_players values('TEST-PHONE-FIRST','Synthetic',321,clock_timestamp())");await db.query("update public.apc_members set gl_id='TEST-PHONE-FIRST',ranking_consent=true where id=$1",[actor]);await db.exec("insert into public.apc_point_history(gl_id,amount,note,batch_id,created_at) values('TEST-PHONE-FIRST',321,'Synthetic','test',clock_timestamp())");
await db.exec("update apc_private.apc_hall_network set enabled=true,allowed_ip='203.0.113.42'");await db.query("select set_config('request.headers',$1,false)",[JSON.stringify({'cf-connecting-ip':'203.0.113.42'})]);await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor]);
const snapshot=async()=>(await db.query('select public.apc_portal_snapshot() d')).rows[0].d;
await db.exec('set role authenticated');let snap=await snapshot();assert.equal(snap.scorecard_locked,true);assert.equal(snap.balance,null);assert.equal(snap.points_as_of,null);assert.deepEqual(snap.board,[]);assert.deepEqual(snap.history,[]);
await assert.rejects(()=>db.query('select public.apc_phone_login_action($1,$2)',['consume',JSON.stringify({secret_hash:loginHash})]));await assert.rejects(()=>db.query('select * from public.apc_gl_players'));await db.exec('reset role');
const table=randomUUID();await db.query("insert into public.apc_tables(id,name,game,capacity) values($1,'Synthetic','Test',2)",[table]);await db.exec('set role authenticated');await db.query("select public.apc_portal_action('join',$1)",[JSON.stringify({table_id:table})]);snap=await snapshot();assert.equal(snap.queue.length,1);assert.equal(snap.tables.length,1);assert.equal(snap.scorecard_locked,true);
await assert.rejects(()=>db.query("select public.apc_portal_action('join',$1)",[JSON.stringify({table_id:table})]));await db.exec('reset role');
// Staff can call and seat a phone-verified basic member; keep normal hall/FIFO checks.
const floor=randomUUID();await db.query("insert into public.apc_staff(user_id,role) values($1,'floor')",[floor]);await db.query("select set_config('request.jwt.claim.sub',$1,false)",[floor]);await db.exec('set role authenticated');await db.query('select public.apc_staff_seat($1,true)',[snap.queue[0].id]);await db.exec('reset role');assert.equal((await db.query('select status from public.apc_entries where player_id=$1',[actor])).rows[0].status,'seated');
// Profile ID verification requires no new phone code and fills the previously unknown DOB/type.
await db.query("select set_config('request.jwt.claim.sub','',false)");const pending=(await db.query("select public.apc_didit_reserve($1,'live','apc-didit-v1') d",[actor])).rows[0].d;const idSession=randomUUID();await db.query('select public.apc_didit_attach($1,$2,$3)',[pending.id,idSession,'https://verify.didit.me/sq/session/synthetic']);
const decision={p_session:idSession,p_reference:pending.id,p_status:'approved',p_name:'Ardi Test',p_dob:'1990-01-01',p_document_type:'ID_CARD',p_expiry:'2099-01-01',p_decided_at:new Date().toISOString(),p_hash:'3'.repeat(64),p_live_auto:true,p_document_hash:'4'.repeat(64)};
const apply=async(d)=>(await db.query('select public.apc_didit_decision($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) d',[d.p_session,d.p_reference,d.p_status,d.p_name,d.p_dob,d.p_document_type,d.p_expiry,d.p_decided_at,d.p_hash,d.p_live_auto,d.p_document_hash])).rows[0].d;
let rejected=await apply({...decision,p_dob:'2020-01-01',p_hash:'5'.repeat(64)});assert.equal(rejected.status,'review');assert.equal((await db.query('select verified from public.apc_members where id=$1',[actor])).rows[0].verified,false);
assert.equal((await apply(decision)).status,'approved');member=(await db.query('select * from public.apc_members where id=$1',[actor])).rows[0];assert.equal(member.phone_verified,true);assert.equal(member.phone,phone);assert.equal(member.verified,true);assert.equal(member.dob.toISOString().slice(0,10),'1990-01-01');assert.equal(member.doc_type,'id');
await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor]);await db.exec('set role authenticated');snap=await snapshot();assert.equal(snap.scorecard_locked,false);assert.equal(Number(snap.balance),321);assert.equal(snap.board.length,1);assert.equal(snap.history.length,1);await db.exec('reset role');
assert.equal((await db.query('select count(*) n from public.apc_members')).rows[0].n,1);
console.log('PASS phone-first registration: actor-bound OTP; no profile before phone proof; manual names and optional email; no invented DOB; phone-only login and hall queue; no duplicate queue; scores, balance and history hidden by server until ID; underage ID refused; valid ID fills DOB/type without repeating phone proof.');
}catch(e){console.error(e.message);process.exitCode=1}finally{await db.close()}
