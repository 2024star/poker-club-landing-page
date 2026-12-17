export const diditConsentVersion='apc-didit-v1';
export const diditDecisionVersion='driving-license-v4';
export function safeDiditURL(value:string){try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='verify.didit.me'&&!u.username&&!u.password&&!u.port&&u.pathname.includes('/session/')}catch{return false}}
const status=(v:unknown)=>typeof v==='string'?v.toLowerCase().replace(/[ _-]+/g,''):'';
export function diditDecision(payload:any,session:string,reference:string,workflow:string,actor=reference){
 if(payload?.session_id!==session||payload?.vendor_data!==actor||payload?.workflow_id!==workflow||payload?.session_kind==='business')throw Error('Session mismatch');
 const s=status(payload.status);const statuses:Record<string,string>={approved:'approved',declined:'declined',inreview:'review',resubmissionrequested:'resubmission_requested',expired:'expired',abandoned:'abandoned'};
 if(!statuses[s])return null;
 const docs=payload.id_verifications,liveness=payload.liveness_checks,faces=payload.face_matches;
 const passed=(a:any)=>Array.isArray(a)&&a.length>0&&a.every(x=>status(x.status)==='approved'&&!(x.warnings||[]).some((w:any)=>['warning','error'].includes(w.log_type)));
 const d=Array.isArray(docs)&&docs.length===1?docs[0]:null;
 const type:Record<string,string>={id:'ID_CARD',idcard:'ID_CARD',identitycard:'ID_CARD',p:'PASSPORT',passport:'PASSPORT',dl:'DRIVING_LICENSE',driverslicense:'DRIVING_LICENSE',drivinglicense:'DRIVING_LICENSE',driverslicence:'DRIVING_LICENSE',drivinglicence:'DRIVING_LICENSE'};
 const complete=!!d&&passed(docs)&&passed(liveness)&&passed(faces)&&!payload.status_override&&payload.decision_trace?.decided_by==='automatic';
 const stamp=payload.decision_trace?.decided_at;
 return {p_session:session,p_reference:reference,p_status:s==='approved'&&!complete?'review':statuses[s],p_name:String(d?.full_name||[d?.first_name,d?.last_name].filter(Boolean).join(' ')).slice(0,200),p_first_name:typeof d?.first_name==='string'?d.first_name.trim():null,p_last_name:typeof d?.last_name==='string'?d.last_name.trim():null,p_dob:dateOnly(d?.date_of_birth),p_document_type:type[status(d?.document_type).replace(/[^a-z]/g,'')]||null,p_expiry:dateOnly(d?.expiration_date),p_decided_at:typeof stamp==='string'&&Number.isFinite(Date.parse(stamp))?stamp:null,document:d?{number:d.document_number,country:d.issuing_state,type:type[status(d.document_type).replace(/[^a-z]/g,'')]}:null};
}
function dateOnly(v:any){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return null;const d=new Date(v+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v?v:null}

// Only call with a decision fetched by the server and bound to its session above.
export function diditPhoneVerification(payload:any,expected:string|null,createdAt:string,now=Date.now()){
 const rows=payload?.phone_verifications;
 if(!Array.isArray(rows)||rows.length!==1)return null;
 const p=rows[0],normalize=(v:any)=>typeof v==='string'?v.replace(/[\s()-]/g,''):'';
 const number=normalize(p.full_number||String(p.phone_number_prefix||'')+String(p.phone_number||''));
 const at=typeof p.verified_at==='string'?Date.parse(p.verified_at):NaN;
 if(status(p.status)!=='approved'||status(p.verification_method)!=='whatsapp'||(expected!==null&&number!==expected)||!/^\+[1-9][0-9]{7,14}$/.test(number)||!Number.isFinite(at)||at<Date.parse(createdAt)-300000||at>now+300000||(p.warnings||[]).some((w:any)=>['warning','error'].includes(w.log_type)))return null;
 return {phone:number,phone_method:'whatsapp',phone_verified_at:new Date(at).toISOString()};
}
