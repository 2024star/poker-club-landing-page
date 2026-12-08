import {readFile,readdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {PGlite} from '../portal-src/node_modules/@electric-sql/pglite/dist/index.js';
import {randomUUID} from 'node:crypto';
const db=new PGlite();
await db.exec(`create role anon;create role authenticated;create role service_role;create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);create schema auth;create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.jwt() returns jsonb language sql as $$select jsonb_build_object('email','qa@example.invalid')$$;grant usage on schema auth to authenticated;grant execute on function auth.uid(),auth.jwt() to authenticated;`);
for(const f of (await readdir('backend/supabase/migrations')).sort())await db.exec(await readFile('backend/supabase/migrations/'+f,'utf8'));
const a=randomUUID(),b=randomUUID(),c=randomUUID(),floor=randomUUID(),admin=randomUUID();
for(const [id,name] of [[a,'Alpha'],[b,'Beta'],[c,'Gamma']])await db.query("insert into public.apc_members(id,full_name,alias,phone,dob,doc_type,verified) values($1,$2,$2,'+355690000000','1990-01-01','id',true)",[id,name]);
await db.query("insert into public.apc_staff values($1,'floor'),($2,'admin')",[floor,admin]);
await db.exec('update public.apc_members set phone_verified=true');
async function as(id){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role authenticated')}
async function rpc(sql,args=[]){return (await db.query(sql,args)).rows[0].r}
const manage=(action,data)=>rpc('select public.apc_staff_table($1,$2::jsonb) r',[action,JSON.stringify(data)]);
const enqueue=(player,table)=>rpc("select public.apc_staff_queue('enqueue',$1::jsonb) r",[JSON.stringify({member_id:player,table_id:table,present:true})]);
const seat=id=>rpc('select public.apc_staff_seat($1,true) r',[id]);
const act=(action,id)=>rpc('select public.apc_portal_action($1,$2::jsonb) r',[action,JSON.stringify({entry_id:id})]);
const transfer=(id,t,p=true)=>rpc('select public.apc_transfer_player($1,$2,$3) r',[id,t,p]);
await as(floor);const t1=(await manage('create',{name:'Transfer A',game:'Test',capacity:2})).table_id,t2=(await manage('create',{name:'Transfer B',game:'Test',capacity:2})).table_id;
const e=(await enqueue(a,t1)).entry_id;await seat(e);
await as(a);await assert.rejects(()=>transfer(e,t2));await assert.rejects(()=>rpc("select public.apc_activity('2026-01-01','2026-12-07') r"));
await as(floor);await assert.rejects(()=>transfer(e,t2,false));await assert.rejects(()=>transfer(e,t1));
const peer=(await enqueue(b,t2)).entry_id;await assert.rejects(()=>transfer(e,t2));await seat(peer);
const reserved=(await enqueue(c,t2)).entry_id;await act('call',reserved);await assert.rejects(()=>transfer(e,t2));await act('remove',reserved);
await transfer(e,t2);await assert.rejects(()=>transfer(e,t2));
await db.exec('reset role');let entry=(await db.query('select * from public.apc_entries where id=$1',[e])).rows[0];let segments=(await db.query('select * from public.apc_session_segments where entry_id=$1 order by started_at',[e])).rows;
assert.equal(entry.table_id,t2);assert.equal(segments.length,2);assert.equal(segments[0].started_at.toISOString(),entry.seated_at.toISOString());assert.equal(segments[0].ended_at.toISOString(),segments[1].started_at.toISOString());assert.equal(segments[1].ended_at,null);
await as(floor);await act('finish',e);await manage('close',{table_id:t2,confirm:true});
await db.exec('reset role');assert.equal((await db.query('select count(*)::int n from public.apc_session_segments where entry_id in ($1,$2) and ended_at is null',[e,peer])).rows[0].n,0);
const diff=(await db.query('select abs(extract(epoch from(e.ended_at-e.seated_at))-(select sum(extract(epoch from(s.ended_at-s.started_at))) from public.apc_session_segments s where s.entry_id=e.id))::float as d from public.apc_entries e where e.id=$1',[e])).rows[0].d;assert.ok(diff<0.000001);
await as(a);const own=await rpc('select public.apc_portal_snapshot() r');assert.equal(own.sessions.find(s=>s.id===e).segments.length,2);
await as(floor);const today=(await db.query("select (clock_timestamp() at time zone 'Europe/Tirane')::date::text d")).rows[0].d;
const history=await rpc('select public.apc_activity($1,$1,null,$2,50) r',[today,'Alpha']);assert.ok(history.rows.some(x=>x.action==='player_transferred'&&x.actor===floor&&x.details.from_table_id===t1));assert.equal(history.rows.filter(x=>x.action==='player_transferred').length,1);
await rpc('select public.apc_operations_report($1,$1) r',[today]);await assert.rejects(()=>rpc("select public.apc_activity($1,$1,null,'',null) r",[today]));
await db.exec('reset role');
// Analytic fixture: 2 visits, one new and one returning player, 60 player-minutes / 120 seat-minutes.
const ra=randomUUID(),rb=randomUUID(),rt=randomUUID();
for(const [id,name] of [[ra,'Report A'],[rb,'Report B']])await db.query("insert into public.apc_members(id,full_name,alias,phone,dob,doc_type,verified,created_at) values($1,$2,$2,'+355690000000','1990-01-01','id',true,'2026-11-01')",[id,name]);
await db.query("insert into public.apc_tables(id,name,game,capacity,active) values($1,'Report room','Test',2,false)",[rt]);
await db.query("insert into public.apc_table_windows(table_id,opened_at,closed_at,capacity) values($1,'2026-12-01T10:00:00Z','2026-12-01T11:00:00Z',2)",[rt]);
for(const [player,created,start,end] of [[ra,'2026-11-30T09:50Z','2026-11-30T10:00Z','2026-11-30T11:00Z'],[ra,'2026-12-01T09:50Z','2026-12-01T10:00Z','2026-12-01T10:30Z'],[rb,'2026-12-01T10:10Z','2026-12-01T10:30Z','2026-12-01T11:00Z']]){
 const id=randomUUID();await db.query("insert into public.apc_entries(id,player_id,table_id,status,created_at,seated_at,ended_at) values($1,$2,$3,'finished',$4,$5,$6)",[id,player,rt,created,start,end]);await db.query('insert into public.apc_session_segments(entry_id,table_id,started_at,ended_at) values($1,$2,$3,$4)',[id,rt,start,end]);
}
await as(admin);const report=await rpc("select public.apc_operations_report('2026-12-01','2026-12-01') r");assert.equal(report.summary.visits,2);assert.equal(report.summary.unique_players,2);assert.equal(report.summary.new_players,1);assert.equal(report.summary.returning_players,1);assert.equal(Number(report.summary.player_minutes),60);assert.equal(Number(report.summary.average_wait_minutes),15);assert.equal(Number(report.summary.occupancy_pct),50);assert.equal(report.daily[0].visits,2);assert.equal(Number(report.daily[0].minutes),60);
const tableReport=report.tables.find(t=>t.id===rt);assert.equal(Number(tableReport.open_minutes),60);assert.equal(tableReport.unique_players,2);assert.equal(tableReport.sessions,2);assert.equal(report.players.length,2);assert.equal(Number(report.players[0].minutes),30);
await db.exec('reset role');await db.query("insert into public.apc_table_windows(table_id,opened_at,closed_at,capacity) values($1,'2026-11-30T22:00:00Z','2026-12-01T00:00:00Z',3)",[rt]);
await as(floor);const floorReport=await rpc("select public.apc_operations_report('2026-12-01','2026-12-01') r");const clippedTable=floorReport.tables.find(t=>t.id===rt);assert.equal(Number(clippedTable.open_minutes),120);assert.equal(Number(clippedTable.available_seat_minutes),300);assert.equal(Number(clippedTable.occupancy_pct),20);assert.equal(floorReport.summary.unique_players,2);
await as(ra);await assert.rejects(()=>rpc("select public.apc_operations_report('2026-12-01','2026-12-01') r"));await as(admin);
await assert.rejects(()=>rpc("select public.apc_operations_report('2027-12-01','2027-12-01') r"));
await db.exec('reset role');await db.exec('set role anon');await assert.rejects(()=>rpc("select public.apc_operations_report('2026-12-01','2026-12-01') r"));await db.exec('reset role');await db.exec('set role authenticated');await assert.rejects(()=>db.query('select * from public.apc_session_segments'));await assert.rejects(()=>db.query('select * from public.apc_table_windows'));
console.log('PASS: atomic transfer preserves visit, timestamps and segment totals; queue/reservations/capacity enforced; closure ends segments; actor history private; staff report reconciles unique players, sessions, hours and occupancy; reopening windows clipped to Tirana dates with variable capacities; player access denied.');await db.close();
