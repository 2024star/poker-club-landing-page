import assert from 'node:assert/strict';
import {validateNewPassword,loginEmail,isStaffPortal,authStorageKey,portalAccess} from '../portal-src/src/lib/auth-rules.ts';
assert.throws(()=>validateNewPassword('a'.repeat(5)));
assert.doesNotThrow(()=>validateNewPassword('a'.repeat(6)));
assert.doesNotThrow(()=>validateNewPassword('a'.repeat(12)));
assert.throws(()=>validateNewPassword('a'.repeat(13)));
assert.equal(loginEmail(' person@example.com '),'person@example.com');
assert.equal(loginEmail(' member@example.com '),'member@example.com');
assert.equal(loginEmail('floorman-fake'),'floorman-fake');
assert.equal(isStaffPortal('/stafi/'),true);assert.equal(isStaffPortal('/stafifake/'),false);
assert.notEqual(authStorageKey('/stafi/'),authStorageKey('/regjister/'));
for(const role of ['floor','admin']){assert.equal(portalAccess('/stafi/',role),'allow');assert.equal(portalAccess('/regjister/',role),'redirect_staff');}
for(const role of [null,undefined,'player','unknown'])assert.equal(portalAccess('/stafi/',role),'deny');
assert.equal(portalAccess('/regjister/',null),'allow');
console.log('PASS: password boundaries, email normalization, separate portal sessions, staff redirect, and player denial on staff route.');
