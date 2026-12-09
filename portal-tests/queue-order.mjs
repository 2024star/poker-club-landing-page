import {readFile,readdir} from 'node:fs/promises';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {PGlite} from '../portal-src/node_modules/@electric-sql/pglite/dist/index.js';
const db=new PGlite();try{
await db.exec(`create role anon;create role authenticated;create role service_role;create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);create schema auth;create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.jwt() returns jsonb language sql as $$select '{}'::jsonb$$;grant usage on schema auth to authenticated;grant execute on function auth.uid(),auth.jwt() to authenticated;`);
for(const f of (await readdir('backend/supabase/migrations')).sort())await db.exec(await readFile('backend/supabase/migrations/'+f,'utf8'));

const floor=randomUUID(),noShift=randomUUID(),players=Array.from({length:4},()=>randomUUID());
await db.query("insert into public.apc_staff(user_id,role) values($1,'floor'),($2,'floor')",[floor,noShift]);
for(const [i,id] of players.entries())await db.query("insert into public.apc_members(id,full_name,alias,phone,dob,doc_type,verified) values($1,$2,$2,'+355690000001','1990-01-01','id',true)",[id,'Order '+i]);
await db.exec("update apc_private.apc_hall_network set enabled=true,allowed_ip='192.0.2.10'");
async function as(id){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.query("select set_config('request.headers',$1,false)",[JSON.stringify({'cf-connecting-ip':'198.51.100.7'})]);await db.exec('set role authenticated')}
const rpc=async(sql,args=[])=>(await db.query(sql,args)).rows[0].d;
await as(floor);await rpc("select public.apc_floor_shift_action('start',null,'epfloor') d");const table=(await rpc("select public.apc_staff_table('create','{\"name\":\"Order table\",\"game\":\"NLH\",\"capacity\":8}') d")).table_id;
const add=async(id)=>(await rpc("select public.apc_staff_queue('enqueue',$1::jsonb) d",[JSON.stringify({member_id:id,table_id:table,present:true})])).entry_id;
const ids=[];for(const p of players.slice(0,3))ids.push(await add(p));
const move=(id,direction,neighbor)=>rpc('select public.apc_queue_move($1,$2,$3) d',[id,direction,neighbor]);
const order=async()=>(await rpc('select public.apc_staff_snapshot() d')).queue.filter(x=>x.status==='waiting').map(x=>x.id);
await db.exec('reset role');const before=(await db.query('select id,created_at from public.apc_entries order by id')).rows;await as(floor);
assert.deepEqual(await order(),ids);await assert.rejects(()=>move(ids[0],'up',ids[1]),/skajin/);await assert.rejects(()=>move(ids[2],'down',ids[1]),/skajin/);await assert.rejects(()=>move(ids[2],'up',ids[0]),/Radha ka ndryshuar/);
await as(players[0]);await assert.rejects(()=>move(ids[2],'up',ids[1]),/stafi/);await as(noShift);await assert.rejects(()=>move(ids[2],'up',ids[1]),/turn/);await as(floor);
await move(ids[2],'up',ids[1]);assert.deepEqual(await order(),[ids[0],ids[2],ids[1]]);await move(ids[2],'up',ids[0]);assert.deepEqual(await order(),[ids[2],ids[0],ids[1]]);
await assert.rejects(()=>rpc('select public.apc_staff_seat($1,true) d',[ids[0]]),/përpara/);await assert.rejects(()=>rpc("select public.apc_portal_action('call',$1::jsonb) d",[JSON.stringify({entry_id:ids[0]})]),/përpara/);
await move(ids[2],'down',ids[0]);assert.deepEqual(await order(),[ids[0],ids[2],ids[1]]);await rpc("select public.apc_portal_action('call',$1::jsonb) d",[JSON.stringify({entry_id:ids[0]})]);await assert.rejects(()=>move(ids[0],'down',ids[2]),/pritje/);await rpc('select public.apc_staff_seat($1,true) d',[ids[0]]);await assert.rejects(()=>move(ids[0],'down',ids[2]),/pritje/);
const last=await add(players[3]);assert.deepEqual(await order(),[ids[2],ids[1],last]);await rpc('select public.apc_staff_seat($1,true) d',[ids[2]]);
await db.exec('reset role');assert.deepEqual((await db.query('select id,created_at from public.apc_entries where id=any($1::uuid[]) order by id',[ids])).rows,before);
const audits=(await db.query("select actor,shift_id,shift_member_id,details from public.apc_audit where action='queue_reordered'")).rows;assert.equal(audits.length,3);assert.ok(audits.every(x=>x.actor===floor&&x.shift_id&&x.shift_member_id));assert.equal(audits[1].details.to_position,1);assert.equal(audits[1].details.from_position,2);
await db.exec('set role anon');await assert.rejects(()=>move(ids[1],'up',last));await db.exec('reset role');
console.log('PASS: staff-only queue movement with active shift; boundaries/stale-neighbor checks; append at end; call/seat respect new order; called/seated entries protected; original timestamps preserved; actor+shift+positions audited.');await db.close();
}catch(e){console.error(e.message);process.exitCode=1;await db.close()}
