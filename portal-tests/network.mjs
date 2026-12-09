import {readFile,readdir} from 'node:fs/promises';import assert from 'node:assert/strict';import {PGlite} from '../portal-src/node_modules/@electric-sql/pglite/dist/index.js';
const db=new PGlite();try{
await db.exec(`create role anon;create role authenticated;create role service_role;create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);create schema auth;create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.jwt() returns jsonb language sql as $$select '{}'::jsonb$$;grant usage on schema auth to authenticated;grant execute on function auth.uid(),auth.jwt() to authenticated;`);
for(const f of (await readdir('backend/supabase/migrations')).sort())await db.exec(await readFile('backend/supabase/migrations/'+f,'utf8'));
const floor='20000000-0000-4000-8000-000000000001',player='20000000-0000-4000-8000-000000000002',admin='20000000-0000-4000-8000-000000000003';
await db.query("insert into public.apc_staff(user_id,role) values($1,'floor'),($2,'admin')",[floor,admin]);await db.query("insert into public.apc_members(id,full_name,alias,phone,dob,doc_type,verified) values($1,'Network Player','PrivateAlias','+355690000000','1990-01-01','id',true)",[player]);
await db.exec('update public.apc_members set phone_verified=true');
async function as(id,headers={}){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.query("select set_config('request.headers',$1,false)",[JSON.stringify(headers)]);await db.exec('set role authenticated')}
const rpc=async(sql,args=[])=>(await db.query(sql,args)).rows[0].d;
await as(floor);const table=(await rpc("select public.apc_staff_table('create','{\"name\":\"Private table\",\"game\":\"NLH\",\"capacity\":8}') d")).table_id;
await rpc("select public.apc_staff_queue('enqueue',$1::jsonb) d",[JSON.stringify({member_id:player,table_id:table,present:true})]);
await db.exec("reset role;update apc_private.apc_hall_network set allowed_ip='192.0.2.10',enabled=true");
for(const id of [floor,player,admin]){
 await as(id,{'cf-connecting-ip':'198.51.100.7','x-forwarded-for':'192.0.2.10','x-real-ip':'192.0.2.10'});let snap=await rpc('select public.apc_portal_snapshot() d');
 if(id===player){assert.equal(snap.network.allowed,false);for(const k of ['tables','queue','players','closed_tables','gl_players'])assert.deepEqual(snap[k],[]);assert.ok(!JSON.stringify(snap).includes('Private table'));assert.equal(snap.me.full_name,'Network Player');await assert.rejects(()=>rpc("select public.apc_staff_table('create','{\"name\":\"Blocked\",\"game\":\"NLH\",\"capacity\":8}') d"));await assert.rejects(()=>rpc("select public.apc_activity(current_date,current_date) d"));}
 else {assert.equal(snap.network.allowed,true);assert.equal(snap.network.restricted,false);assert.equal(snap.network.staff_remote,true);assert.equal(snap.tables.length,1);assert.equal(snap.players.length,1);await rpc('select public.apc_activity(current_date,current_date) d');await rpc('select public.apc_operations_report(current_date,current_date) d');}
 await assert.rejects(()=>db.query('select * from apc_private.apc_hall_network'));
 await as(id,{'cf-connecting-ip':'192.0.2.10'});snap=await rpc('select public.apc_portal_snapshot() d');assert.equal(snap.network.allowed,true);assert.equal(snap.tables.length,1);assert.equal(snap.queue.length,1);
}
for(const headers of [{},{'cf-connecting-ip':'bad'},{'cf-connecting-ip':'192.0.2.10,198.51.100.1'},{'cf-connecting-ip':'192.0.2.10/24'},{'x-forwarded-for':'192.0.2.10'}]){await as(player,headers);assert.equal((await rpc('select public.apc_network_status() d')).allowed,false);await as(floor,headers);assert.equal((await rpc('select public.apc_network_status() d')).allowed,true)}
await as(floor,{'cf-connecting-ip':'198.51.100.7'});await rpc("select public.apc_floor_shift_action('start',null,'epfloor') d");await rpc("select public.apc_staff_table('create','{\"name\":\"Remote allowed\",\"game\":\"NLH\",\"capacity\":8}') d");
await db.exec('reset role');await db.query('delete from public.apc_staff where user_id=$1',[floor]);await as(floor,{'cf-connecting-ip':'198.51.100.7'});assert.equal((await rpc('select public.apc_network_status() d')).allowed,false);await assert.rejects(()=>rpc('select public.apc_activity(current_date,current_date) d'));
await db.exec('reset role;set role anon');await assert.rejects(()=>rpc('select public.apc_network_status() d'));
console.log('PASS: staff access and mutations from remote network; player hall restriction and spoof protection preserved; role revocation immediate; staff reports allowed and anonymous denial preserved.');await db.close();
}catch(e){console.error(e.message);await db.close();process.exitCode=1}
