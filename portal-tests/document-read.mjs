import assert from 'node:assert/strict';
import {fieldsFromDocument,birthDate,suggestedAlias} from '../portal-src/src/lib/document-read.ts';
const passport='P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<\nL898902C36UTO7408122F1204159ZE184226B<<<<<10';
assert.deepEqual(fieldsFromDocument(passport),{firstName:'ANNA MARIA',lastName:'ERIKSSON',dob:'1974-08-12'});
assert.deepEqual(fieldsFromDocument('An unreadable photo'),{firstName:'',lastName:'',dob:''});
assert.equal(birthDate('991332'),'');assert.equal(birthDate('000230'),'');assert.equal(birthDate('000229'),'2000-02-29');
assert.match(suggestedAlias('Merkur'),/^Merkur\d{3}$/);assert.match(suggestedAlias('Anna Maria'),/^Anna\d{3}$/);
console.log('PASS: MRZ names and date extraction; unreadable/invalid dates stay empty; editable name-based aliases.');
