import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
const {PGlite}=await import(process.env.APC_PGLITE_MODULE||new URL('../portal-src/node_modules/@electric-sql/pglite/dist/index.js',import.meta.url).href);
const sql=await readFile(new URL('../backend/supabase/patches/operations-gaming-day.sql',import.meta.url),'utf8');
const db=new PGlite();
await db.exec(`
create role anon;create role authenticated;create schema auth;create schema apc_private;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function apc_private.apc_require_hall() returns void language sql as $$select$$;
create table public.apc_staff(user_id uuid,role text);
create table public.apc_members(id uuid primary key,full_name text,alias text,created_at timestamptz);
create table public.apc_tables(id uuid primary key,name text,game text,capacity integer,active boolean);
create table public.apc_table_windows(table_id uuid,opened_at timestamptz,closed_at timestamptz,capacity integer);
create table public.apc_entries(id uuid primary key,player_id uuid,table_id uuid,status text,created_at timestamptz,seated_at timestamptz,ended_at timestamptz);
create table public.apc_session_segments(entry_id uuid,table_id uuid,started_at timestamptz,ended_at timestamptz);
create table public.apc_audit(action text,created_at timestamptz);
grant usage on schema auth,apc_private to authenticated;grant execute on function auth.uid() to authenticated;
`);
await db.exec(sql.replace('now_at timestamptz:=clock_timestamp()',"now_at timestamptz:='2026-12-20T00:00:00Z'::timestamptz"));
await db.exec('revoke all on function apc_private.apc_operations_report(date,date) from public,anon;grant execute on function apc_private.apc_operations_report(date,date) to authenticated;');
const floor=randomUUID(),playerA=randomUUID(),playerB=randomUUID(),playerC=randomUUID(),table1=randomUUID(),table2=randomUUID();
await db.query("insert into public.apc_staff values($1,'floor')",[floor]);
for(const [id,name] of [[playerA,'A'],[playerB,'B'],[playerC,'C']])await db.query("insert into public.apc_members values($1,$2,$2,'2026-12-01')",[id,name]);
for(const [id,name,capacity] of [[table1,'T1',2],[table2,'T2',4]])await db.query("insert into public.apc_tables values($1,$2,'Poker',$3,false)",[id,name,capacity]);
for(const [table,open,close,capacity] of [
 [table1,'2026-12-16T16:10+01:00','2026-12-17T08:00+01:00',2],
 [table1,'2026-12-17T16:20+01:00','2026-12-18T08:00+01:00',2],
 [table2,'2026-12-17T19:00+01:00','2026-12-18T05:00+01:00',4],
 [table1,'2026-12-18T16:05+01:00','2026-12-19T08:00+01:00',2]
])await db.query('insert into public.apc_table_windows values($1,$2,$3,$4)',[table,open,close,capacity]);
async function visit(player,start,end,segments){
 const id=randomUUID(),created=new Date(new Date(start).getTime()-600000).toISOString();
 await db.query("insert into public.apc_entries values($1,$2,$3,'finished',$4,$5,$6)",[id,player,segments[0][0],created,start,end]);
 for(const [table,a,b] of segments)await db.query('insert into public.apc_session_segments values($1,$2,$3,$4)',[id,table,a,b]);
}
await visit(playerA,'2026-12-17T01:00+01:00','2026-12-17T08:00+01:00',[[table1,'2026-12-17T01:00+01:00','2026-12-17T08:00+01:00']]);
await visit(playerB,'2026-12-17T17:00+01:00','2026-12-18T03:00+01:00',[[table1,'2026-12-17T17:00+01:00','2026-12-18T03:00+01:00']]);
await visit(playerC,'2026-12-17T18:00+01:00','2026-12-18T02:00+01:00',[[table1,'2026-12-17T18:00+01:00','2026-12-17T20:00+01:00'],[table2,'2026-12-17T20:00+01:00','2026-12-18T02:00+01:00']]);
await visit(playerA,'2026-12-17T18:30+01:00','2026-12-18T04:00+01:00',[[table1,'2026-12-17T18:30+01:00','2026-12-18T04:00+01:00']]);
async function as(id){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role authenticated');}
const report=async(a,b=a)=>(await db.query('select apc_private.apc_operations_report($1,$2) r',[a,b])).rows[0].r;
await as(floor);
const old=await report('2026-12-16'),current=await report('2026-12-17'),range=await report('2026-12-16','2026-12-17');
assert.equal(old.summary.visits,1);assert.equal(Number(old.summary.player_minutes),420);
assert.equal(current.summary.visits,3);assert.equal(current.summary.unique_players,3);assert.equal(current.summary.new_players,2);assert.equal(current.summary.returning_players,1);
assert.equal(Number(current.summary.player_minutes),1650);assert.equal(Number(current.summary.table_open_minutes),1540);
assert.equal(Number(current.tables.find(t=>t.id===table1).open_minutes),940);
assert.equal(Number(current.tables.find(t=>t.id===table2).player_minutes),360);
assert.equal(Date.parse(current.period_start),Date.parse('2026-12-17T15:20:00Z'));
assert.equal(current.daily[0].visits,3);assert.equal(Number(current.daily[0].minutes),1650);
assert.equal(range.summary.visits,4);assert.equal(Number(range.summary.player_minutes),2070);
assert.equal(range.daily.reduce((sum,d)=>sum+Number(d.minutes),0),Number(range.summary.player_minutes));
assert.equal(range.daily.reduce((sum,d)=>sum+d.visits,0),range.summary.visits);
const empty=await report('2026-12-19');assert.equal(empty.summary.visits,0);assert.equal(Number(empty.summary.player_minutes),0);assert.equal(Number(empty.summary.table_open_minutes),0);assert.equal(empty.period_start,null);
// DST: use local calendar boundaries, never fixed 24-hour arithmetic.
await db.exec('reset role');
for(const [open,close] of [['2026-03-28T16:00+01:00','2026-03-29T08:00+02:00'],['2026-10-24T16:00+02:00','2026-10-25T08:00+01:00']])await db.query('insert into public.apc_table_windows values($1,$2,$3,2)',[table1,open,close]);
await as(floor);
assert.equal(Number((await report('2026-03-28')).summary.table_open_minutes),900);
assert.equal(Number((await report('2026-10-24')).summary.table_open_minutes),1020);
await as(playerA);await assert.rejects(()=>report('2026-12-17'),/akses stafi/);
await as(floor);await assert.rejects(()=>report('2027-01-01'),/Zgjidh/);
await db.exec('reset role');await db.exec('set role anon');await assert.rejects(()=>report('2026-12-17'));
await db.close();
const source=await readFile(new URL('../portal-src/src/lib/operations.ts',import.meta.url),'utf8');
const helper=source.match(/export function clubReportDay[^\n]+/)[0].replace('export ','');
const daysBefore=(day,count)=>{const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-count);return d.toISOString().slice(0,10);};
const getDay=Function('daysBefore',helper+';return clubReportDay;')(daysBefore);
for(const [at,expected] of [
 ['2026-12-20T00:00:00+01:00','2026-12-19'],['2026-12-20T08:00:00+01:00','2026-12-19'],
 ['2026-12-20T15:59:59+01:00','2026-12-19'],['2026-12-20T16:00:00+01:00','2026-12-20'],
 ['2026-03-29T15:59:00+02:00','2026-03-28'],['2026-03-29T16:00:00+02:00','2026-03-29'],
 ['2026-10-25T15:59:00+01:00','2026-10-24'],['2026-10-25T16:00:00+01:00','2026-10-25']
])assert.equal(getDay(new Date(at)),expected,at);
assert.ok(!sql.includes('public.apc_shifts'));
const bundle=await readFile(new URL('../regjister/assets/index-gaming-day-v1.js',import.meta.url),'utf8');
const bundleFn=bundle.match(/function merkurReportDay[\s\S]+?(?=function jc\()/)[0];
const publishedDay=Function('vc',bundleFn+';return merkurReportDay;')(daysBefore);
assert.equal(publishedDay(new Date('2026-12-20T01:00:00+01:00')),'2026-12-19');
assert.ok(bundle.includes('function jc(){let e=merkurReportDay()'));
console.log('Passed: 01:00–08:00 stays with previous opening; actual 16:20 start; overnight visits/hours/transfers; totals equal daily rows; no-opening day empty; 15/17-hour DST nights; staff-only access; report date presets and published bundle.');
