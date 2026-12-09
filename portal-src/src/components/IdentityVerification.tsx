import {useEffect,useState} from 'react';
import {portalRequest} from '../lib/client';
const labels:Record<string,string>={capture:'Vazhdo verifikimin te Didit',review:'Në kontroll',approved:'Identitet i verifikuar',declined:'Verifikimi nuk u miratua',resubmit:'Duhet të provosh përsëri',expired:'Sesioni ka skaduar',abandoned:'Verifikimi u ndërpre',revoked:'Verifikimi është hequr'};
export function IdentityVerification({me,demo,onUpdate}:any){
 const [config,setConfig]=useState<any>(null),[result,setResult]=useState<any>(null),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function refresh(){setBusy(true);setError('');try{const r=await portalRequest('/api/identity',{action:'status'});setResult(r);if(r.status==='approved')onUpdate?.();}catch(e:any){setError(e.message)}finally{setBusy(false)}}
 useEffect(()=>{if(demo||me.verified)return;let active=true;portalRequest('/api/identity',{action:'config'}).then(c=>{if(active)setConfig(c)}).catch(()=>{if(active)setError('Didit përkohësisht i padisponueshëm. Mund të verifikohesh te floormani.')});return()=>{active=false}},[demo,me.id,me.verified]);
 useEffect(()=>{if(config?.ready)void refresh()},[config?.ready]);
 async function start(){setBusy(true);setError('');try{const r=await portalRequest('/api/identity',{action:'start',consent:config.consentVersion});const u=new URL(r.url);if(u.protocol!=='https:'||u.hostname!=='verify.didit.me'||u.username||u.password||u.port)throw Error('Lidhje e pavlefshme.');window.location.assign(u.href)}catch(e:any){setError(e.message);setBusy(false)}}
 return <section className="document-box"><h3>Verifikimi i identitetit</h3><span className={'badge '+(me.verified?'green':'')}>{me.verified?'Aktiv · Identitet i verifikuar':'Aktiv · Në pritje verifikimi'}</span>
 {me.verified?<p className="form-note">Identiteti është verifikuar{me.verification_method==='didit'?' me Didit':' nga stafi'}.{me.verified_at?' · '+new Date(me.verified_at).toLocaleString('sq-AL'):''}</p>:<>
 <p className="form-note">Verifiko dokumentin dhe selfie me Didit ose paraqitu te floormani. Identiteti duhet verifikuar përpara uljes në tavolinë.</p>
 {!demo&&config?.ready&&<>
 {config.mode==='test'&&<p className="notice warn"><strong>Modalitet prove</strong> · Rezultati testues nuk e verifikon realisht llogarinë.</p>}
 {result&&result.status!=='not_started'&&<p className="form-note" role="status">{labels[result.status]||'Verifikimi është në proces.'}{result.review_reason?' · '+result.review_reason:''}</p>}
 <label className="check-label"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>Pranoj që dokumenti dhe selfie të përpunohen nga Didit për verifikimin e identitetit. <a href="https://didit.me/terms/verification-privacy-notice" target="_blank" rel="noopener noreferrer">Privatësia</a></label>
 <div className="document-actions"><button className="button primary" disabled={busy||!consent} onClick={()=>void start()}>{busy?'Duke kontrolluar…':config.mode==='test'?'Provo ID + selfie':result?.canResume?'Vazhdo te Didit':'Verifiko ID + selfie'}</button><button className="button outline" disabled={busy} onClick={()=>void refresh()}>Kontrollo rezultatin</button></div>
 </>}
 {!demo&&config&&!config.ready&&<p className="form-note">{config.onboardingOnly?'Verifikimi automatik kryhet gjatë regjistrimit. Për këtë llogari ekzistuese kontakto floormanin.':'Lidhja me Didit po aktivizohet. Për momentin verifikimin e kryen floormani.'}</p>}
 <p className="form-note">{me.has_document?'Dokumenti është ngarkuar dhe është në dispozicion të stafit.':'Për kontrollin nga floormani, ngarko dokumentin më poshtë.'}</p>
 </>}
 {error&&<p className="notice error" role="alert">{error}</p>}
 {!me.phone_verified&&<p className="notice">Verifikimi i telefonit aktivizohet në një fazë tjetër dhe për momentin nuk kërkohet për radhën.</p>}</section>
}
