const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const validMember=(value:unknown):value is string=>typeof value==='string'&&uuid.test(value);
// Only provider-issued HTTPS URLs on known media/cloud-storage hosts may be fetched.
export function safeDocumentMedia(value:unknown){
 if(typeof value!=='string')return null;
 try{const u=new URL(value),host=u.hostname.toLowerCase();if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash)return null;
 const trusted=host==='didit.me'||host.endsWith('.didit.me')||/^[a-z0-9.-]+\.s3(?:[.-][a-z0-9-]+)?\.amazonaws\.com$/.test(host)||/^[a-z0-9-]+\.cloudfront\.net$/.test(host)||/^[a-z0-9-]+\.blob\.core\.windows\.net$/.test(host);
 return trusted?u.href:null}catch{return null}
}
export function diditDocumentMedia(payload:any,context:any,workflow:string){
 if(payload?.session_id!==context.session_id||payload?.vendor_data!==context.player_id||payload?.workflow_id!==workflow||payload?.session_kind==='business')throw Error('Dokumenti nuk përputhet me lojtarin.');
 const docs=payload?.id_verifications;if(!Array.isArray(docs)||docs.length!==1)throw Error('Dokumenti nuk është ende i disponueshëm në Didit.');
 // Didit returns document crops as *_document_image; retain legacy field support.
 const media=(side:string)=>{
  const raw=docs[0]?.[side+'_document_image']??docs[0]?.[side+'_image'];
  const url=safeDocumentMedia(raw);
  if(raw&&!url)throw Error('Lidhja e fotografisë nga Didit nuk ka format të mbështetur. Kontakto administratorin.');
  return url;
 };
 // Selfie is the live capture, never the portrait cropped from the ID.
 const live=payload?.liveness_checks;
 const selfie=Array.isArray(live)&&live.length===1?safeDocumentMedia(live[0]?.reference_image):null;
 return {front:media('front'),back:media('back'),selfie};
}
export function documentMime(bytes:Uint8Array){
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
 if([137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))return 'image/png';
 if(new TextDecoder().decode(bytes.slice(0,4))==='RIFF'&&new TextDecoder().decode(bytes.slice(8,12))==='WEBP')return 'image/webp';
 if(new TextDecoder().decode(bytes.slice(0,5))==='%PDF-')return 'application/pdf';return null;
}
export async function boundedDocument(response:Response,limit=10*1024*1024){
 if(!response.ok||!response.body)throw Error('Dokumenti nuk u hap nga shërbimi. Provo përsëri.');
 if(Number(response.headers.get('content-length')||0)>limit)throw Error('Dokumenti është shumë i madh.');
 const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit)throw Error('Dokumenti është shumë i madh.');chunks.push(value)}}catch(e){await reader.cancel();throw e}finally{reader.releaseLock()}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}const mime=documentMime(bytes);if(!mime)throw Error('Formati i dokumentit nuk mund të hapet.');return {bytes,mime};
}
