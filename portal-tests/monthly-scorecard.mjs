import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
const {PGlite}=await import(process.env.APC_PGLITE_MODULE||new URL('../portal-src/node_modules/@electric-sql/pglite/dist/index.js',import.meta.url).href);
const db=new PGlite(),migration=await readFile(new URL('../backend/supabase/patches/monthly-player-scorecard.sql',import.meta.url),'utf8');
await db.exec(`
create role anon;create role authenticated;create schema auth;create schema apc_private;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;
create table public.apc_members(id uuid primary key,alias text,gl_id text,verified boolean,ranking_consent boolean,archived_at timestamptz);
create table public.apc_staff(user_id uuid,role text);
create table apc_private.apc_staff_point_adjustments(id bigserial primary key,player_id uuid,delta integer,created_at timestamptz);
create function apc_private.apc_snapshot(p_actor uuid) returns jsonb language sql as $$
 select jsonb_build_object('role',(select role from public.apc_staff where user_id=p_actor),'me',(select to_jsonb(m) from public.apc_members m where id=p_actor),'balance',99999,'phone','')
$$;
grant usage on schema auth,apc_private to authenticated;grant execute on function auth.uid(),auth.jwt() to authenticated;
`);
const ids=Object.fromEntries(['A','B','C','D','E','F','Z','Staff'].map(x=>[x,randomUUID()]));
for(const [name,id] of Object.entries(ids))await db.query("insert into public.apc_members values($1,$2,$3,$4,true,$5)",[id,name,'GL_'+name,name!=='D',name==='E'?'2026-12-01T12:00Z':null]);
await db.query("insert into public.apc_staff values($1,'floor')",[ids.Staff]);
const install=async clock=>db.exec(migration.replaceAll('statement_timestamp()',"'"+clock+"'::timestamptz"));
await install('2026-12-20T12:00:00Z');
await db.exec(`
revoke all on function apc_private.apc_portal_snapshot() from public,anon;
grant execute on function apc_private.apc_portal_snapshot() to authenticated;
create function public.apc_portal_snapshot() returns jsonb language sql security invoker as $$select apc_private.apc_portal_snapshot()$$;
revoke all on function public.apc_portal_snapshot() from public,anon;grant execute on function public.apc_portal_snapshot() to authenticated;
`);
for(const [name,points] of [['A',10],['B',20],['F',-100]])await db.query("insert into apc_private.apc_scorecard_gl_month_points(month_start,gl_id,points,earned_points,source_through,source_version) values('2026-12-01',$1,$2,$3,'2026-12-18','2026-12-19T12:00Z')",['GL_'+name,points,name==='F'?9:points]);
for(const [name,delta,at] of [
 ['A',500,'2026-11-30T23:59:59+01:00'],['A',7,'2026-12-01T00:00:00+01:00'],['A',-2,'2026-12-19T20:00:00+01:00'],
 ['A',20,'2026-12-21T00:00:00+01:00'],['B',1,'2026-12-19T12:00Z'],['C',4,'2026-12-02T12:00Z'],
 ['D',50,'2026-12-03T12:00Z'],['E',30,'2026-12-03T12:00Z'],['F',-1,'2026-12-03T12:00Z'],['Staff',99,'2026-12-03T12:00Z'],
 ['Z',-200,'2026-12-10T12:00Z'],['A',-50,'2027-01-01T01:00:00+01:00'],['A',3,'2027-01-01T00:00:00+01:00'],['B',2,'2027-01-01T00:00:01+01:00'],['A',100,'2027-01-02T12:00Z']
])await db.query('insert into apc_private.apc_staff_point_adjustments(player_id,delta,created_at) values($1,$2,$3)',[ids[name],delta,at]);
async function as(name){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[ids[name]||'']);await db.exec('set role authenticated');}
const snapshot=async()=>(await db.query('select public.apc_portal_snapshot() r')).rows[0].r;
await as('A');let result=await snapshot(),s=result.scorecard;
assert.equal(result.balance,99999);assert.equal(s.balance,17);assert.equal(s.rank,2);assert.equal(s.basis,'gl_plus_app');assert.equal(s.month_start,'2026-12-01');assert.equal(s.gl_through,'2026-12-18');assert.equal(s.calculation,'positive_additions');assert.ok(s.history.every(x=>Number(x.amount)>0));
assert.deepEqual(s.board.map(x=>[x.alias,Number(x.score)]),[['B',21],['A',17],['F',9],['C',4],['Z',0]]);
assert.equal(s.history.length,2);assert.equal(s.history.reduce((n,x)=>n+Number(x.amount),0),17);
assert.ok(s.history.some(x=>x.id.startsWith('gl-month:')));
await assert.rejects(()=>db.query("select apc_private.apc_month_scorecard($1)",[ids.B]));
await assert.rejects(()=>db.query('select * from apc_private.apc_scorecard_gl_month_points'));
await as('D');assert.equal((await snapshot()).scorecard,null);
await as('E');assert.equal((await snapshot()).scorecard,null);
await as('Staff');assert.equal((await snapshot()).scorecard,null);
await as('F');s=(await snapshot()).scorecard;assert.equal(s.balance,9);assert.equal(s.rank,3);assert.ok(s.history.every(x=>Number(x.amount)>0));
await as('Z');s=(await snapshot()).scorecard;assert.equal(s.balance,0);assert.equal(s.history.length,0);
// A user-confirmed monthly total replaces all earlier GL/app contributions for that GL identity.
await db.exec('reset role');
const last=(await db.query('select max(id) id from apc_private.apc_staff_point_adjustments')).rows[0].id;
await db.query("insert into apc_private.apc_scorecard_month_baselines(month_start,gl_id,points,app_after_id,effective_at,source_ref,request_key,reason) values('2026-12-01','GL_A',12,$1,'2026-12-20T12:00Z','private-source','request-1','confirmed monthly total')",[last]);
await as('A');result=await snapshot();s=result.scorecard;assert.equal(s.balance,12);assert.equal(result.balance,99999);assert.equal(s.history.length,2);assert.ok(s.history.every(x=>!x.id.startsWith('month-baseline:')));
await assert.rejects(()=>db.query('select * from apc_private.apc_scorecard_month_baselines'));
await as('B');assert.equal((await snapshot()).scorecard.balance,21);
await db.exec('reset role');
await db.query("insert into apc_private.apc_staff_point_adjustments(player_id,delta,created_at) values($1,3,'2026-12-20T12:00:01Z'),($1,-200,'2026-12-20T12:00:02Z')",[ids.A]);
await install('2026-12-20T12:00:03Z');await as('A');s=(await snapshot()).scorecard;assert.equal(s.balance,15);assert.equal(s.history.length,3);assert.equal(s.history.reduce((n,x)=>n+Number(x.amount),0),20);
// No app account is required to record a GL baseline; a later linked, verified profile receives it.
await db.exec('reset role');await db.query("insert into apc_private.apc_scorecard_month_baselines(month_start,gl_id,points,app_after_id,effective_at,source_ref,request_key,reason) values('2026-12-01','GL_Later',8,$1,'2026-12-20T12:00Z','private-source','request-2','confirmed monthly total')",[last]);
ids.Later=randomUUID();await db.query("insert into public.apc_members values($1,'Later','GL_Later',true,true,null)",[ids.Later]);
await as('Later');assert.equal((await snapshot()).scorecard.balance,8);
await db.exec('reset role');await install('2027-01-01T11:00:00Z');
await as('A');s=(await snapshot()).scorecard;assert.equal(s.balance,3);assert.equal(s.rank,1);assert.equal(s.basis,'app_only');assert.equal(s.gl_through,null);assert.equal(s.history.length,1);assert.ok(s.history.every(x=>x.id.startsWith('app:')));
await as('B');assert.equal((await snapshot()).scorecard.balance,2);
await as('F');assert.equal((await snapshot()).scorecard.balance,0);
await db.exec('reset role');await install('2027-02-01T00:00:00+01:00');
await as('A');s=(await snapshot()).scorecard;assert.equal(s.balance,0);assert.equal(s.history.length,0);assert.ok(s.board.every(x=>Number(x.score)===0));
await db.exec('reset role');await db.exec('set role anon');await assert.rejects(()=>snapshot());await db.exec('reset role');await db.close();
const source=await readFile(new URL('../portal-src/src/lib/scorecard.ts',import.meta.url),'utf8');
const plain=source.replaceAll('export function ','function ').replaceAll('value:any','value').replaceAll('(s:string)','(s)');
const {currentMonthScorecard,scorecardPeriodNote}=Function(plain+';return {currentMonthScorecard,scorecardPeriodNote};')();
const dec={calculation:'positive_additions',month_start:'2026-12-01',as_of:'2026-12-20T12:00Z',basis:'gl_plus_app',gl_through:'2026-12-18',board:[],history:[]};
assert.equal(currentMonthScorecard({...dec,calculation:undefined},Date.parse('2026-12-20T12:00Z')),null);
assert.ok(currentMonthScorecard(dec,Date.parse('2026-12-31T23:59:59+01:00')));
assert.equal(currentMonthScorecard(dec,Date.parse('2027-01-01T00:00:00+01:00')),null);
assert.match(scorecardPeriodNote(dec),/18.*12.*2026/);
assert.match(scorecardPeriodNote({...dec,basis:'app_only'}),/Vetëm pikët nga stafi/);
const bundle=await readFile(new URL('../regjister/assets/index-monthly-earned-scorecard-v2.js',import.meta.url),'utf8');
const part=bundle.slice(bundle.indexOf('f===`score`&&(Xe?'),bundle.indexOf('f===`profile`&&',bundle.indexOf('f===`score`&&(Xe?')));
assert.ok(part.includes('merkurMtd?.balance'));assert.ok(!part.includes('A.balance'));assert.ok(!part.includes('A.history'));assert.ok(part.includes('Scorecard i muajit'));
console.log('Passed: reconciled December GL + app; January app only; timezone/month boundary; automatic zero reset; positive additions only; redemptions and negative adjustments excluded; ranks; own monthly history; lifetime balances unchanged; confirmed monthly baselines; future positive increments; later-linked accounts; identity/role/private-table access; stale previous-month UI rejected.');
