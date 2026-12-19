export const number=(value:unknown,digits=1)=>value===null||value===undefined?'—':new Intl.NumberFormat('sq-AL',{maximumFractionDigits:digits}).format(Number(value));
export function clubDate(value:string){return new Date(value).toLocaleString('sq-AL',{timeZone:'Europe/Tirane',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});}
export function clubDay(now=new Date()){const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Tirane',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(x=>[x.type,x.value]));return `${p.year}-${p.month}-${p.day}`;}
export function clubReportDay(now=new Date()){const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Tirane',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));const day=`${p.year}-${p.month}-${p.day}`;return Number(p.hour)<16?daysBefore(day,1):day;}
export function daysBefore(day:string,count:number){const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-count);return d.toISOString().slice(0,10);}
export function csvCell(value:unknown){let text=String(value??'');if(typeof value!=='number'&&/^[\s]*[=+\-@]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"';}
export function downloadCSV(name:string,headers:string[],rows:unknown[][]){const blob=new Blob(['\ufeff'+[headers,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export function callKey(entry:any,now:number){return entry?.status==='called'&&entry.expires_at&&new Date(entry.expires_at).getTime()>now?entry.id+':'+entry.called_at:null;}
export const actionNames:Record<string,string>={daily_room_opened:'U hap automatikisht seanca dhe T1',queue_added:'U shtua në radhë',player_called:'U thirr lojtari',player_seated:'U ul në tavolinë',player_transferred:'U transferua',session_finished:'U mbyll seanca',queue_cancelled:'U lirua radha',call_expired:'Thirrja skadoi',staff_table_create:'U hap tavolinë e re',staff_table_close:'U mbyll tavolina',staff_table_open:'U rihap tavolina',profile:'U krijua profili',profile_updated:'U korrigjua profili',consent:'U ndryshua pëlqimi për scorecard',document:'U ngarkua dokumenti',verify:'U ndryshua verifikimi',link_gl:'U lidh ID-ja',table:'U krijua tavolina',staff_presence_confirmed:'U konfirmua prania',staff_enqueued_player:'U shtua në radhë',staff_seated_player:'U ul në tavolinë',call:'U thirr lojtari',seat:'U ul në tavolinë',finish:'U mbyll seanca',remove:'U hoq nga radha',leave:'Lojtari u largua nga radha',delete_request:'U kërkua fshirja e llogarisë',staff_email_updated:'U përditësua llogaria e stafit'};

Object.assign(actionNames,{shift_opened:'Hapi seancën dhe nisi turnin',shift_joined:'Nisi turnin',shift_left:'Mbylli turnin',shift_closed:'Mbylli seancën',staff_account_created:'Krijoi llogari floormani'});

Object.assign(actionNames,{identity_started:'Nisi verifikimin e identitetit',identity_result:'Rezultat i verifikimit',identity_reviewed:'Shqyrtoi identitetin'});

Object.assign(actionNames,{identity_manual_verified:'Kontrolloi identitetin e lojtarit'});

Object.assign(actionNames,{identity_document_opened:'Hapi dokumentin për verifikim'});

Object.assign(actionNames,{queue_phone_required:'Liroi radhën: kërkohet verifikimi i telefonit'});

Object.assign(actionNames,{queue_reordered:'Ndryshoi pozicionin në radhë'});

Object.assign(actionNames,{admin_document_opened:'Kërkoi dokumentin e lojtarit'});
