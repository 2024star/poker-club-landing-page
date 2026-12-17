import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import ts from '../portal-src/node_modules/typescript/lib/typescript.js';
import {PGlite} from '../portal-src/node_modules/@electric-sql/pglite/dist/index.js';
const source=readFileSync(new URL('../backend/supabase/functions/_shared/didit.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {diditDecision}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const now=new Date().toISOString(),session='00000000-0000-4000-8000-000000000001',reference='00000000-0000-4000-8000-000000000002',actor='00000000-0000-4000-8000-000000000003',workflow='workflow';
const payload={session_id:session,vendor_data:actor,workflow_id:workflow,status:'Approved',id_verifications:[{status:'Approved',document_type:"Driver’s License",full_name:'Test Player',first_name:'Test',last_name:'Player',date_of_birth:'1990-01-01',expiration_date:'2030-01-01',document_number:'TEST-ONLY',issuing_state:'ALB',warnings:[]}],liveness_checks:[{status:'Approved',warnings:[]}],face_matches:[{status:'Approved',warnings:[]}],decision_trace:{decided_by:'automatic',decided_at:now}};
const parse=p=>diditDecision(p,session,reference,workflow,actor);
for(const variant of ["Driver's License",'Driving Licence','DRIVING_LICENSE','DL','Drivers License','Driver’s License']){payload.id_verifications[0].document_type=variant;assert.equal(parse(payload).p_document_type,'DRIVING_LICENSE');assert.equal(parse(payload).document.type,'DRIVING_LICENSE');}
for(const [variant,expected] of [['Identity Card','ID_CARD'],['Passport','PASSPORT'],['Residence Permit',null]]){payload.id_verifications[0].document_type=variant;assert.equal(parse(payload).p_document_type,expected);}
payload.id_verifications[0].document_type="Driver's License";
payload.face_matches[0].warnings=[{log_type:'warning'}];assert.equal(parse(payload).p_status,'review');payload.face_matches[0].warnings=[];
assert.throws(()=>parse({...payload,vendor_data:'wrong'}));
const db=new PGlite();
await db.exec(`create schema apc_private; create schema auth;
create table public.apc_members(id uuid primary key,full_name text,first_name text,last_name text,dob date,doc_type text constraint apc_members_doc_type_check check(doc_type in ('id','passport')),verified boolean default false,verification_method text,verified_at timestamptz,verified_by uuid,archived_at timestamptz);
create table apc_private.apc_identity_sessions(id uuid primary key,player_id uuid,session_id uuid,provider text,mode text,status text,created_at timestamptz,expected_name text,expected_dob date,provider_status text,document_name text,document_dob date,document_type text,document_expiry date,document_hash text,decision_at timestamptz,last_hash text,review_reason text,reviewed_at timestamptz,reviewed_by uuid);
create table apc_private.apc_identity_receipts(hash text primary key,session_id uuid);
create table apc_private.apc_identity_documents(hash text unique,player_id uuid primary key);
create table public.apc_audit(actor uuid,action text,entity_id text,details jsonb);
`);
await db.exec(readFileSync(new URL('../backend/supabase/migrations/20261217184813_accept_didit_driving_licenses.sql',import.meta.url),'utf8'));
let iteration=0;
async function scenario(overrides={}){await db.exec('truncate apc_members,apc_private.apc_identity_sessions,apc_private.apc_identity_receipts,apc_private.apc_identity_documents,apc_audit');await db.query('insert into apc_members(id,full_name,dob) values($1,$2,$3)',[actor,'Test Player','1990-01-01']);await db.query(`insert into apc_private.apc_identity_sessions(id,player_id,session_id,provider,mode,status,created_at,expected_name,expected_dob) values($1,$2,$3,'didit','live','review',clock_timestamp(),'Test Player','1990-01-01')`,[reference,actor,session]);const d={...parse(payload),...overrides};delete d.document;const input=[d.p_session,d.p_reference,d.p_status,d.p_name,d.p_dob,d.p_document_type,d.p_expiry,d.p_decided_at,(++iteration).toString(16).padStart(64,'0'),true,'a'.repeat(64),d.p_first_name,d.p_last_name];return (await db.query(`select apc_private.apc_didit_decision($1::uuid,$2::uuid,$3::text,$4::text,$5::date,$6::text,$7::date,$8::timestamptz,$9::text,$10::boolean,$11::text,$12::text,$13::text) as data`,input)).rows[0].data;}
assert.equal((await scenario()).status,'approved');let profile=(await db.query('select verified,doc_type from apc_members')).rows[0];assert.equal(profile.verified,true);assert.equal(profile.doc_type,'driving_license');
assert.equal((await scenario({p_expiry:'2020-01-01'})).status,'review');
assert.equal((await scenario({p_dob:'2020-01-01'})).status,'review');
assert.equal((await scenario({p_document_type:'RESIDENCE_PERMIT'})).status,'review');
assert.equal((await scenario({p_status:'review'})).status,'review');
assert.equal((await scenario({p_document_type:'PASSPORT'})).status,'approved');
assert.equal((await scenario({p_document_type:'ID_CARD'})).status,'approved');
console.log('PASS: licence aliases and apostrophes; ID/passport preserved; warnings and session mismatch guarded; SQL approves valid licence, rejects expired/underage/unsupported/manual review; stored document type correct.');
await db.close();
