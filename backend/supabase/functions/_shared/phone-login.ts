import {diditPhoneVerification} from './didit.ts';
// International E.164 input. Keep existing Albanian mobile shortcuts and typo correction.
export const otpPhoneError='Vendos numrin me prefiksin e shtetit, p.sh. +355, +39, +44 ose +86, dhe numrin e plotë. Për numrat shqiptarë përdor +355 67/68/69 dhe 7 shifra.';
export function loginPhone(value:unknown):string|null{
 if(typeof value!=='string'||value.length>24)return null;
 let phone=value.trim().replace(/[\s()-]/g,'');
 if(phone.startsWith('00'))phone='+'+phone.slice(2);
 else if(/^3556[789][0-9]{7}$/.test(phone))phone='+'+phone;
 else if(/^06[789][0-9]{7}$/.test(phone))phone='+355'+phone.slice(1);
 else if(/^6[789][0-9]{7}$/.test(phone))phone='+355'+phone;
 phone=phone.replace(/^\+3550(?=6[789][0-9]{7}$)/,'+355');
 if(phone.startsWith('+355'))return /^\+3556[789][0-9]{7}$/.test(phone)?phone:null;
 return /^\+[1-9][0-9]{7,14}$/.test(phone)?phone:null;
}
export function loginProof(result:any,row:any,now=Date.now()){
 return result?.status==='Approved'&&!!result.phone&&result.request_id===row.provider_request&&result.vendor_data===row.id
  &&!!diditPhoneVerification({phone_verifications:[result.phone]},row.phone,row.created_at,now);
}
export const privateLoginEmail=(id:string)=>id+'@player-login.albpoker.invalid';

