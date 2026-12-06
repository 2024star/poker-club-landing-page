export const PASSWORD_MIN=6;
export const PASSWORD_MAX=12;
export function validateNewPassword(value:string){
 if(value.length<PASSWORD_MIN||value.length>PASSWORD_MAX)throw Error('Fjalëkalimi duhet të ketë 6–12 karaktere.');
}
// A username is only a sign-in alias. Staff authorization remains in the database.
export function loginEmail(value:string){
 const identity=value.trim();
 return identity.toLowerCase()==='floorman'?'floorman@albpoker.club':identity;
}
