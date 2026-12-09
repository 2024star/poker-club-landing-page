import {diditPhoneVerification} from './didit.ts';
export function loginPhone(value:unknown){
 const p=typeof value==='string'?value.trim().replace(/[\s()-]/g,''):'';
 return /^\+[1-9][0-9]{7,14}$/.test(p)?p:null;
}
export function loginProof(result:any,row:any,now=Date.now()){
 return result?.status==='Approved'&&!!result.phone&&result.request_id===row.provider_request&&result.vendor_data===row.id
  &&!!diditPhoneVerification({phone_verifications:[result.phone]},row.phone,row.created_at,now);
}
export const privateLoginEmail=(id:string)=>id+'@player-login.albpoker.invalid';
