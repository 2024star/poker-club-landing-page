export function normalizePhone(input:unknown){
 const raw=typeof input==='string'?input.trim():'';
 if(!/^[+\d\s().-]+$/.test(raw))throw new Error('Vendos një numër telefoni të vlefshëm.');
 let n=raw.replace(/[\s().-]/g,'');
 if(n.startsWith('00'))n='+'+n.slice(2);
 if(/^0[67]\d{8}$/.test(n))n='+355'+n.slice(1);
 if(/^[67]\d{8}$/.test(n))n='+355'+n;
 if(/^355\d{9}$/.test(n))n='+'+n;
 if(!/^\+[1-9]\d{7,14}$/.test(n))throw new Error('Përdor prefiksin e shtetit, p.sh. +355.');
 return n;
}
export function venueCheck(ip:string|null,config:string|undefined,validated:string|undefined){
 const list=(config||'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
 const configured=validated==='true'&&list.length>0&&list.every(s=>!/[/*\s]/.test(s));
 return {configured,allowed:configured&&!!ip&&list.includes(ip.trim().toLowerCase())};
}
export function validDocument(type:string,buf:ArrayBuffer){
 const b=new Uint8Array(buf);
 if(b.length<12||b.length>5242880)return false;
 if(type==='image/jpeg')return b[0]===255&&b[1]===216&&b[2]===255;
 if(type==='image/png')return [137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v);
 if(type==='application/pdf')return new TextDecoder().decode(b.slice(0,5))==='%PDF-';
 return false;
}
