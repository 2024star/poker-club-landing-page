import {readFile,readdir} from 'node:fs/promises';import assert from 'node:assert/strict';import {PGlite} from '../portal-src/node_modules/@electric-sql/pglite/dist/index.js';
const db=new PGlite();try{
await db.exec(`create role anon;create role authenticated;create role service_role;create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);create schema auth;create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.jwt() returns jsonb language sql as $$select '{}'::jsonb$$;grant usage on schema auth to authenticated;grant execute on function auth.uid(),auth.jwt() to authenticated;`);
for(const f of (await readdir('backend/supabase/migrations')).sort())await db.exec(await readFile('backend/supabase/migrations/'+f,'utf8'));
const floor='20000000-0000-4000-8000-000000000001',player='20000000-0000-4000-8000-000000000002',other='20000000-0000-4000-8000-000000000003';
await db.query("insert into public.apc_staff(user_id,role) values($1,'floor')",[floor]);
for(const [id,alias] of [[player,'OwnAlias'],[other,'HiddenOtherAlias']])await db.query("insert into public.apc_members(id,full_name,alias,phone,dob,doc_type,verified) values($1,$2,$2,'+355690000000','1990-01-01','id',true)",[id,alias]);
async function as(id){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role authenticated')}
const rpc=async(sql,args=[])=>(await db.query(sql,args)).rows[0].d;
await as(floor);const table=(await rpc("select public.apc_staff_table('create','{\"name\":\"Privacy table\",\"game\":\"NLH\",\"capacity\":8}') d")).table_id;
for(const id of [other,player])await rpc("select public.apc_staff_queue('enqueue',$1::jsonb) d",[JSON.stringify({member_id:id,table_id:table,present:true})]);
for(const status of ['waiting','called','seated']){
 await db.exec('reset role');await db.query("update public.apc_entries set status=$1,seated_at=case when $1='seated' then clock_timestamp() else null end,expires_at=clock_timestamp()+interval '5 minutes' where player_id=$2",[status,other]);
 await as(player);const snap=await rpc('select public.apc_portal_snapshot() d');
 assert.equal(snap.queue.length,2);assert.deepEqual(Object.keys(snap.queue[0]).sort(),['status','table_id']);assert.equal(snap.queue[0].status,status);assert.equal(snap.queue[1].player_id,player);assert.equal(snap.queue[1].alias,'OwnAlias');assert.ok(!JSON.stringify(snap).includes('HiddenOtherAlias'));assert.ok(!JSON.stringify(snap).includes(other));
 if(status==='waiting')assert.equal(snap.queue.filter(q=>q.status==='waiting').findIndex(q=>q.player_id===player)+1,2);
 await as(floor);const staff=await rpc('select public.apc_portal_snapshot() d');assert.equal(staff.queue[0].alias,'HiddenOtherAlias');assert.equal(staff.queue[0].player_id,other);
}
await as(player);await assert.rejects(()=>db.query('select * from public.apc_entries'));await assert.rejects(()=>db.query('select apc_private.apc_snapshot($1)',[other]));
console.log('PASS: other waiting/called/seated identities absent server-side; counts, own position and staff identities preserved; direct access denied.');
}finally{await db.close()}
