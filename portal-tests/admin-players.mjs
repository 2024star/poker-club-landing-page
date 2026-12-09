import {readFile,readdir} from 'node:fs/promises';import assert from 'node:assert/strict';import {randomUUID,createHash} from 'node:crypto';import {PGlite} from '../portal-src/node_modules/@electric-sql/pglite/dist/index.js';
const db=new PGlite();try{
await db.exec(`create role anon;create role authenticated;create role service_role;create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);create schema auth;create table auth.users(id uuid primary key,email text);create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.jwt() returns jsonb language sql as $$select '{}'::jsonb$$;grant usage on schema auth to authenticated;grant execute on function auth.uid(),auth.jwt() to authenticated;`);
for(const f of (await readdir('backend/supabase/migrations')).sort())await db.exec(await readFile('backend/supabase/migrations/'+f,'utf8'));
const admin=randomUUID(),floor=randomUUID(),player=randomUUID(),other=randomUUID();
await db.query("insert into public.apc_staff(user_id,role,username,display_name) values($1,'admin','admin','Admin'),($2,'floor','floorman','Floor')",[admin,floor]);
for(const [id,alias,phone] of [[player,'Player One','+355690000001'],[other,'Player Two','+355690000002']])await db.query("insert into public.apc_members(id,full_name,first_name,last_name,alias,phone,dob,doc_type,verified,phone_verified) values($1,'Test Player','Test','Player',$2,$3,'1990-01-01','id',true,true)",[id,alias,phone]);
async function as(id,role='authenticated'){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id||'']);await db.exec('set role '+role)}
const rpc=async(q,args=[])=>(await db.query(q,args)).rows[0].d;
const act=(action,id=player,data={})=>rpc('select public.apc_admin_player($1,$2,$3) d',[action,id,data]);
await as(player);await assert.rejects(()=>act('detail'));await as(floor);await assert.rejects(()=>act('archive',player,{reason:'Not allowed'}));await assert.rejects(()=>act('archived'));
await as(admin);await rpc("select public.apc_shift_action('start') d");
let detail=await act('detail');assert.ok(!('doc_key' in detail));
const values={first_name:'Test',last_name:'Player',alias:'Changed Alias',phone:'+355690000001',contact_email:'',dob:'1990-01-01',reason:'Correct player alias'};
await act('edit',player,values);detail=await act('detail');assert.equal(detail.alias,'Changed Alias');assert.equal(detail.verified,true);
await act('edit',player,{...values,first_name:'Corrected'});detail=await act('detail');assert.equal(detail.verified,false);assert.equal(detail.phone_verified,true);
await assert.rejects(()=>act('edit',player,{...values,dob:'2020-01-01'}));await assert.rejects(()=>act('edit',player,{...values,phone:'+355690000002'}));
await assert.rejects(()=>act('edit',player,{...values,phone:'+355690000003'}));detail=await act('detail');assert.equal(detail.phone_verified,true);
const table=(await rpc("select public.apc_staff_table('create','{\"name\":\"Test\",\"game\":\"NLH\",\"capacity\":8}') d")).table_id;
await db.exec('reset role');await db.query("insert into public.apc_entries(player_id,table_id) values($1,$2)",[player,table]);await as(admin);await assert.rejects(()=>act('archive',player,{reason:'Test removal'}));
await db.exec('reset role');await db.query("update public.apc_entries set status='cancelled',ended_at=clock_timestamp() where player_id=$1",[player]);await db.query('update public.apc_members set phone_verified=true where id=$1',[player]);
await as(admin);await act('archive',player,{reason:'Disposable test account'});assert.equal((await act('archived')).length,1);
let snap=await rpc('select public.apc_staff_snapshot() d');assert.equal(snap.players.length,1);assert.equal(snap.archived_count,1);
await as(player);for(const q of ['select public.apc_portal_snapshot() d',"select public.apc_portal_action('consent','{}') d",'select public.apc_identity_status() d'])await assert.rejects(()=>rpc(q));
await as(null,'service_role');const secret=createHash('sha256').update(randomUUID()).digest('hex');const reserved=await rpc("select public.apc_phone_login_action('reserve',$1) d",[{phone:'+355690000001',secret_hash:secret,ip_hash:secret}]);assert.equal(reserved.member_id,null);
await as(admin);await assert.rejects(()=>act('edit',player,values));await act('restore',player,{reason:'Restore disposable test'});snap=await rpc('select public.apc_staff_snapshot() d');assert.equal(snap.players.length,2);assert.equal((await act('archived')).length,0);
await as(player);await rpc('select public.apc_portal_snapshot() d');await as(null,'anon');await assert.rejects(()=>act('archived'));
await db.exec('reset role');assert.equal((await db.query('select count(*) n from public.apc_members')).rows[0].n,2);assert.equal((await db.query('select count(*) n from public.apc_entries')).rows[0].n,1);assert.equal((await db.query("select count(*) n from public.apc_audit where action='admin_player_archive'")).rows[0].n,1);
console.log('PASS admin player management: admin-only edit/archive/restore; no destructive deletion; active visits protected; ID/phone reverification after sensitive edits; token-held RPCs blocked; archived phone login denied; contacts hidden; full recovery and audit.');
}catch(e){console.error(e);process.exitCode=1}finally{await db.close()}
