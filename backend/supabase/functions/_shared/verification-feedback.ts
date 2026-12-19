const normalized=(s:unknown)=>typeof s==='string'?s.toLowerCase().replace(/[ _-]+/g,''):'';
export function emailApproved(payload:any,check:any,actor:string,now=Date.now()){
 const e=payload?.email,at=Date.parse(e?.verified_at||'');
 return normalized(payload?.status)==='approved'&&normalized(e?.status)==='approved'
  &&payload?.request_id===check.reference&&payload?.vendor_data===actor
  &&typeof e?.email==='string'&&e.email.trim().toLowerCase()===check.email
  &&Number.isFinite(at)&&at>=Date.parse(check.created_at)-300000&&at<=now+300000
  &&!e.is_disposable&&!e.is_undeliverable
  &&!(e.warnings||[]).some((w:any)=>['warning','error'].includes(w.log_type));
}
export function publicIdentityMessage(record:any,payload?:any){
 if(['approved','manual_approved','not_started'].includes(record?.status))return '';
 const reason=String(record?.review_reason||'');
 const expiry=payload?.id_verifications?.[0]?.expiration_date;
 if(typeof expiry==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(expiry)&&expiry<new Date().toISOString().slice(0,10))return 'Dokumenti ka skaduar. Përdor një dokument të vlefshëm.';
 if(/Koha e vendimit|Profili ndryshoi|profil tjetër|identifikuesi privat|Mosha/.test(reason))return 'Nevojitet kontroll nga stafi. Kontakto floormanin.';
 if(/Dokumenti ose datëlindja/.test(reason))return 'Dokumenti nuk mund të pranohej. Provo kartë identiteti, pasaportë ose patentë.';
 const risks=(payload?.id_verifications||[]).flatMap((d:any)=>d.warnings||[]).map((w:any)=>String(w.risk||''));
 if(risks.some((r:string)=>/DOCUMENT_EXPIRED|EXPIRED_DOCUMENT/.test(r)))return 'Dokumenti ka skaduar. Përdor një dokument të vlefshëm.';
 if(risks.some((r:string)=>/BLUR|GLARE|IMAGE_QUALITY|NOT_FULLY_VISIBLE|DOCUMENT_NOT_VISIBLE/.test(r)))return 'Fotoja e dokumentit nuk është e qartë. Provo përsëri me ndriçim të mirë.';
 if(risks.some((r:string)=>/OCR|MRZ|SIDES_MISMATCH/.test(r)))return 'Dokumenti nuk u lexua qartë. Fotografo përsëri të dyja anët.';
 if(record?.status==='capture')return 'Përfundo dokumentin dhe selfie-n në Didit.';
 if(record?.status==='review'||record?.status==='submitted')return 'Verifikimi kërkon kontroll. Mund ta riprovosh ose të kontaktosh stafin.';
 if(record?.status==='expired')return 'Sesioni ka skaduar. Hape përsëri verifikimin.';
 if(record?.status==='abandoned')return 'Verifikimi u ndërpre. Mund ta provosh përsëri.';
 return 'Verifikimi nuk u miratua. Provo përsëri ose kontakto stafin.';
}
const permitted=[
 'Verifiko telefonin përpara emailit.','Shkruaj një email të vlefshëm.','Emaili ka ndryshuar. Rifresko profilin.',
 'Prit një minutë përpara kodit të ri.','Ke arritur kufirin e kodeve për sot. Provo nesër.',
 'Ky email ka një verifikim aktiv. Provo më vonë.','Kodi ka skaduar. Kërko një kod të ri.',
 'Verifiko telefonin përpara ID-së.','Profili është i verifikuar.','Prit dy minuta përpara riprovimit.',
 'Ke arritur kufirin ditor të tentativave. Kontakto stafin.',
 'Ke arritur kufirin ditor të tentativave. Kontakto administratorin.',
 'Verifikimi po hapet. Prit pak dhe provo përsëri.',
 'Verifikimi është në kontroll. Prit rezultatin ose kontakto administratorin.',
 'Verifikimi po përpunohet. Provo përsëri pas pak.',
 'Konfirmo pëlqimin për dokumentin dhe selfie te Didit.',
 'Konfirmo dërgimin e kodit me email.',
 'Kodi është i pasaktë ose ka skaduar. Provo përsëri.',
 'Emaili nuk mund të marrë kodin. Kontrollo adresën ose kontakto stafin.',
 'Emaili nuk u konfirmua. Provo përsëri ose kontakto stafin.',
 'Didit nuk e hapi verifikimin. Provo përsëri ose kontakto stafin.',
 'Shërbimi i emailit nuk është i disponueshëm. Provo përsëri pas pak.'
];
export function safeVerificationError(e:unknown){const m=e instanceof Error?e.message:'';return permitted.includes(m)?m:'Verifikimi nuk u krye. Provo përsëri ose kontakto stafin.';}
