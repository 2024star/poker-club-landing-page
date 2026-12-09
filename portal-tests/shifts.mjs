import {readFile,readdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {PGlite} from '../portal-src/node_modules/@electric-sql/pglite/dist/index.js';
const db=new PGlite();
try{
 await db.exec(`create role anon;create role authenticated;create role service_role;create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);create schema auth;create table auth.users(id uuid primary key,email text);create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.jwt() returns jsonb language sql as $$select '{}'::jsonb$$;grant usage on schema auth to authenticated;grant execute on function auth.uid(),auth.jwt() to authenticated;`);
 const migration='20261209122811_apc_shared_floor_operators.sql';
 for(const f of (await readdir('backend/supabase/migrations')).sort())if(f!==migration)await db.exec(await readFile('backend/supabase/migrations/'+f,'utf8'));
 const floor='10000000-0000-4000-8000-000000000001',other='10000000-0000-4000-8000-000000000002',player='10000000-0000-4000-8000-000000000003',admin='10000000-0000-4000-8000-000000000004';
 await db.query("insert into public.apc_staff(user_id,role,username,display_name) values($1,'floor','floorman','Shared login'),($2,'floor','otherfloor','Other login'),($3,'admin','administrator','Admin')",[floor,other,admin]);
 await db.exec('update apc_private.apc_staff_options set require_shift=true');
 async function as(id){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role authenticated')}
 const rpc=async(sql,args=[])=>(await db.query(sql,args)).rows[0].d;
 const snap=()=>rpc('select public.apc_staff_snapshot() d');
 const act=(action,session=null,operator=null,member=null)=>rpc('select public.apc_floor_shift_action($1,$2,$3,$4) d',[action,session,operator,member]);
 const table=name=>rpc("select public.apc_staff_table('create',$1::jsonb) d",[JSON.stringify({name,game:'NLH',capacity:8})]);
 await as(floor);const legacy=await rpc("select public.apc_shift_action('start') d");await table('Legacy');
 await db.exec('reset role');await db.exec(await readFile('backend/supabase/migrations/'+migration,'utf8'));
 await as(floor);let s=await snap();assert.equal(s.my_membership.id,legacy.member_id);assert.equal(s.my_membership.operator_code,null);assert.equal(s.shift.id,legacy.shift_id);
 assert.deepEqual(s.floor_operators.map(o=>o.name),['Epfloor','Bhfloor','Gfloor','Eofloor']);
 await assert.rejects(()=>rpc("select public.apc_shift_action('start') d"));
 await assert.rejects(()=>act('start',legacy.shift_id,'epfloor'));
 await assert.rejects(()=>act('leave',legacy.shift_id,null,player));
 await act('leave',legacy.shift_id,null,legacy.member_id);await assert.rejects(()=>table('Blocked gap'));
 assert.equal((await snap()).can_close_shift,true);
 await assert.rejects(()=>act('start',legacy.shift_id,'made-up'));
 for(const [code,name] of [['epfloor','Epfloor'],['bhfloor','Bhfloor'],['gfloor','Gfloor'],['eofloor','Eofloor']]){
  const turn=await act('start',legacy.shift_id,code);
  assert.equal(turn.shift_id,legacy.shift_id);assert.equal((await snap()).my_membership.name_at_join,name);
  assert.equal((await act('start',legacy.shift_id,code)).member_id,turn.member_id);
  await assert.rejects(()=>act('start',legacy.shift_id,code==='epfloor'?'bhfloor':'epfloor'));
  await table(name+' table');
  await as(other);await assert.rejects(()=>act('start',legacy.shift_id,code));await assert.rejects(()=>act('close',legacy.shift_id));
  await as(floor);await assert.rejects(()=>act('leave',legacy.shift_id,null,legacy.member_id));
  await act('leave',legacy.shift_id,null,turn.member_id);
 }
 assert.equal((await snap()).my_membership,null);await act('close',legacy.shift_id);
 assert.equal((await snap()).shift,null);await assert.rejects(()=>table('Closed'));
 const fresh=await act('start',null,'epfloor');assert.notEqual(fresh.shift_id,legacy.shift_id);
 await assert.rejects(()=>act('close',legacy.shift_id,null,fresh.member_id));
 await act('close',fresh.shift_id,null,fresh.member_id);assert.equal((await snap()).my_membership,null);
 const history=await rpc('select public.apc_shift_history(current_date,current_date) d');const old=history.find(h=>h.id===legacy.shift_id);
 assert.equal(old.members.length,5);assert.ok(old.members.every(m=>m.left_at));assert.equal(old.members[0].name,'Shared login');
 const audit=(await rpc("select public.apc_activity(current_date,current_date,null,'',100) d")).rows;
 for(const name of ['Epfloor','Bhfloor','Gfloor','Eofloor']){const row=audit.find(a=>a.action==='staff_table_create'&&a.actor_name===name);assert.ok(row);assert.equal(row.details.actor_login,'floorman');assert.equal(row.shift_id,legacy.shift_id)}
 assert.ok(audit.some(a=>a.action==='staff_table_create'&&a.actor_name==='Shared login'));
 await as(admin);await rpc("select public.apc_shift_action('start') d");await table('Admin');await rpc("select public.apc_shift_action('close') d");
 await as(player);await assert.rejects(()=>act('start',null,'epfloor'));await assert.rejects(()=>snap());await assert.rejects(()=>db.query('select * from public.apc_shift_members'));await assert.rejects(()=>db.query('select * from apc_private.apc_floor_operators'));
 await db.exec('reset role;set role anon');await assert.rejects(()=>act('start',null,'epfloor'));
 console.log('PASS shared floor login: legacy history retained; four named turns in one session; one active operator; stale turn/session rejected; no-shift operations blocked; selected operator and login in audit; close/reopen; admin retained; players/anonymous denied.');
}catch(e){console.error(e);process.exitCode=1}finally{await db.close()}
