import {useEffect,useRef,useState} from 'react';
import {ShieldCheck} from 'lucide-react';
import {portalRequest} from '../lib/client';
import {suggestedAlias} from '../lib/document-read';
export function RegistrationWizard({ready,onBegin,onComplete}:any){
 const sdkRef=useRef<import('@didit-protocol/sdk-web').DiditSdk|null>(null),mounted=useRef(true);
 const [verificationURL,setVerificationURL]=useState(''),[browserFallback,setBrowserFallback]=useState(false);
 const [identity,setIdentity]=useState<any>(null),[alias,setAlias]=useState(''),[email,setEmail]=useState(''),[consent,setConsent]=useState(false),[ranking,setRanking]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState('');
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;if(sdkRef.current){sdkRef.current.onComplete=undefined;sdkRef.current.destroy();sdkRef.current=null}}},[]);
 async function refresh(){setBusy(true);setError('');try{const r=await portalRequest('/api/identity',{action:'onboarding_status'});if(!mounted.current)return;setStatus(r.status);if(r.status==='approved'){setIdentity(r);setAlias(old=>old||suggestedAlias(r.firstName))}else if(r.status==='completed')await onComplete();else if(r.reason)setError(r.reason)}catch(e:any){if(mounted.current)setError(e.message)}finally{if(mounted.current)setBusy(false)}}
 useEffect(()=>{if(new URL(location.href).searchParams.get('identity')==='onboarding')void refresh()},[]);
 async function verify(){setBusy(true);setError('');try{
  await portalRequest('/api/auth',{action:'register_device'});onBegin();
  const r=await portalRequest('/api/identity',{action:'onboarding_start',consent:'apc-didit-v1'});
  if(!r.url){await refresh();return}
  const u=new URL(r.url);if(u.protocol!=='https:'||u.hostname!=='verify.didit.me'||u.username||u.password||u.port||!u.pathname.includes('/session/'))throw Error('Lidhje e pavlefshme.');
  setVerificationURL(u.href);setBrowserFallback(false);
  const {DiditSdk}=await import('@didit-protocol/sdk-web');if(!mounted.current)return;
  const sdk=DiditSdk.shared;sdkRef.current=sdk;
  sdk.onComplete=result=>{if(!mounted.current)return;setBusy(false);if(result.type==='completed')void refresh();else if(result.type==='failed'){setBrowserFallback(true);setError('Verifikimi nuk u hap këtu. Lejo kamerën dhe provo përsëri, ose përdor hapjen në browser.')}else setStatus('capture')};
  await sdk.startVerification({url:u.href,configuration:{loggingEnabled:false,showCloseButton:true,showExitConfirmation:true,closeModalOnComplete:true,defaultDocumentCamera:'back',defaultLivenessCamera:'front'}});
 }catch(e:any){setError(e.message);setBusy(false);setBrowserFallback(true)}}
 async function finish(e:any){e.preventDefault();setBusy(true);setError('');try{await portalRequest('/api/identity',{action:'onboarding_complete',alias:alias.trim(),email:email.trim(),ranking_consent:ranking});history.replaceState(null,'',location.pathname);await onComplete()}catch(e:any){setError(e.message)}finally{setBusy(false)}}
 return <div className="registration-wizard">
 {error&&<p className="notice error" role="alert">{error}</p>}
 {!identity?<><ShieldCheck size={32}/><p className="form-note">Verifiko ID-në, selfie dhe WhatsApp brenda APC. Emri, mbiemri, datëlindja dhe numri i telefonit merren automatikisht nga Didit. Në fund zgjedh pseudonimin.</p>
 <label className="check-label"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>Pranoj përpunimin e dokumentit, selfie dhe numrit të telefonit nga Didit për verifikim dhe marrjen e kodit në WhatsApp. <a href="https://didit.me/terms/verification-privacy-notice" target="_blank" rel="noopener noreferrer">Privatësia</a></label>
 <button className="button primary full" disabled={!ready||busy||!consent} onClick={()=>void verify()}>{busy?'Duke hapur verifikimin…':status==='capture'?'Vazhdo regjistrimin':'Regjistrohu'}</button>
 {status&&status!=='not_started'&&<button className="text-button" disabled={busy} onClick={()=>void refresh()}>Kam përfunduar · Kontrollo</button>}
 {browserFallback&&verificationURL&&<div className="notice warn"><p>Nëse pajisja bllokon kamerën brenda aplikacionit, vazhdo të njëjtin verifikim në browser.</p><button className="button outline" disabled={busy} onClick={()=>location.assign(verificationURL)}>Hap në browser</button></div>}
 {status==='resubmission_requested'&&<p className="notice warn">Verifikimi nuk u përfundua. Hape përsëri dhe konfirmo edhe kodin në WhatsApp.</p>}{status==='review'&&<p className="notice warn">Verifikimi është në kontroll. Regjistrimi përfundon pas miratimit.</p>}
 <p className="form-note">Përdor dokument të vlefshëm dhe lejo kamerën kur kërkohet. Regjistrimi kërkon moshë mbi 18 vjeç.</p></>:
 <form onSubmit={finish}><h3>Zgjidh pseudonimin</h3><div className="notice success"><strong>Identiteti dhe telefoni u verifikuan</strong><p>{identity.firstName} {identity.lastName} · {identity.dob}<br/>{identity.phone}</p></div>
 <label>Pseudonimi<input required minLength={2} maxLength={40} autoComplete="nickname" value={alias} onChange={e=>setAlias(e.target.value)}/><small>Mund ta ndryshosh pseudonimin e sugjeruar.</small></label>
 <label>Email (opsional)<input type="email" maxLength={254} autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/><small>Mund ta lësh bosh.</small></label>
 <label className="check-label"><input type="checkbox" checked={ranking} onChange={e=>setRanking(e.target.checked)}/>Pranoj shfaqjen e pseudonimit dhe pikëve në scorecard.</label><button className="button primary full" disabled={busy}>{busy?'Duke ruajtur…':'Përfundo regjistrimin'}</button><p className="form-note">Për hyrje në pajisje tjetër kontakto stafin.</p></form>}
 </div>
}
