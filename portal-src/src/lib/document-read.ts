import {parse} from 'mrz';
export type DocumentFields={firstName:string;lastName:string;dob:string};
export function birthDate(raw:string,now=new Date()):string{
 if(!/^\d{6}$/.test(raw))return '';
 const yy=Number(raw.slice(0,2)),year=(yy<=now.getFullYear()%100?2000:1900)+yy;
 const month=Number(raw.slice(2,4)),day=Number(raw.slice(4));const d=new Date(Date.UTC(year,month-1,day));
 return d.getUTCFullYear()===year&&d.getUTCMonth()===month-1&&d.getUTCDate()===day?`${year}-${raw.slice(2,4)}-${raw.slice(4)}`:'';
}
export function fieldsFromDocument(text:string):DocumentFields{
 const empty={firstName:'',lastName:'',dob:''};
 const lines=text.toUpperCase().split(/\r?\n/).map(s=>s.replace(/\s/g,'').replace(/[«‹]/g,'<')).filter(Boolean);
 for(let i=0;i<lines.length;i++)for(const [count,width] of [[3,30],[2,44],[2,36]]){
  const candidate=lines.slice(i,i+count);if(candidate.length!==count||!candidate.every(s=>s.length===width))continue;
  try{const result=parse(candidate,{autocorrect:true}),f=result.fields;
   if(f.firstName&&f.lastName&&f.birthDate)return {firstName:f.firstName,lastName:f.lastName,dob:birthDate(f.birthDate)};
  }catch{/* Unreadable MRZ stays empty for review. */}
 }
 return empty;
}
export function suggestedAlias(name:string){const base=name.trim().split(/\s+/)[0].replace(/[^\p{L}]/gu,'')||'Merkur';return base.charAt(0).toUpperCase()+base.slice(1).toLowerCase()+(100+Math.floor(Math.random()*900));}
export async function readDocument(file:File,onProgress:(value:string)=>void):Promise<DocumentFields>{
 if(file.type==='application/pdf')return {firstName:'',lastName:'',dob:''};
 const {createWorker}=await import('tesseract.js');
 const worker=await createWorker('eng',1,{workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/worker.min.js',corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@7.0.0',langPath:'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int',logger:m=>{if(m.status==='recognizing text')onProgress('Duke lexuar dokumentin · '+Math.round(m.progress*100)+'%')}});
 try{const {data}=await worker.recognize(file);return fieldsFromDocument(data.text);}finally{await worker.terminate();}
}
export async function combineDocuments(files:File[]):Promise<File>{
 if(files.length===1)return files[0];
 const pictures:HTMLImageElement[]=[];const urls:string[]=[];
 try{
  for(const file of files){const url=URL.createObjectURL(file);urls.push(url);const img=new Image();img.src=url;await img.decode();pictures.push(img);}
  const width=1600,heights=pictures.map(img=>Math.round(img.height*width/img.width));
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=heights.reduce((a,b)=>a+b,0);const ctx=canvas.getContext('2d');if(!ctx)throw Error('Fotot nuk u përgatitën.');ctx.fillStyle='#fff';ctx.fillRect(0,0,width,canvas.height);let y=0;for(let i=0;i<pictures.length;i++){ctx.drawImage(pictures[i],0,y,width,heights[i]);y+=heights[i];}
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Fotot nuk u përgatitën.')),'image/jpeg',.85));if(blob.size>5242880)throw Error('Fotot së bashku duhet të jenë deri në 5 MB.');return new File([blob],'MERKUR-ID.jpg',{type:'image/jpeg'});
 }finally{urls.forEach(url=>URL.revokeObjectURL(url));}
}
