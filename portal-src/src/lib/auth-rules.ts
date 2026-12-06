export const PASSWORD_MIN=6;
export const PASSWORD_MAX=12;
export function validateNewPassword(value:string){
 if(value.length<PASSWORD_MIN||value.length>PASSWORD_MAX)throw Error('Fjalëkalimi duhet të ketë 6–12 karaktere.');
}
export function loginEmail(value:string){return value.trim();}
export function isStaffPortal(path:string){return path==='/stafi'||path.startsWith('/stafi/');}
export function authStorageKey(path:string){return isStaffPortal(path)?'apc.staff.auth.v1':'apc.portal.auth.v1';}
export function portalAccess(path:string,role:unknown){
 const staff=role==='floor'||role==='admin';
 return isStaffPortal(path)?(staff?'allow':'deny'):(staff?'redirect_staff':'allow');
}
