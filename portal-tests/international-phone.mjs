import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from '../portal-src/node_modules/typescript/lib/typescript.js';
const js=ts.transpileModule(readFileSync(new URL('../portal-src/src/lib/otp-phone.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {normalizeOtpPhone:n}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
for(const [a,b] of [['+39 333 123 4567','+393331234567'],['0039 3331234567','+393331234567'],['+44 7700 900123','+447700900123'],['+86 13800138000','+8613800138000'],['+383 44 123456','+38344123456'],['+382 67 123456','+38267123456'],['+1 (212) 555-0123','+12125550123'],['0691234567','+355691234567'],['+3550691234567','+355691234567'],['355691234567','+355691234567']])assert.equal(n(a),b);
for(const a of ['',null,123,'+355','+35569123','+355661234567','+0123456789','+3933letters','+1234567890123456','447700900123','+44#7700900123'])assert.equal(n(a),null);
console.log('PASS: international formatting, country prefixes and 00 notation; Albanian correction preserved; incomplete, non-numeric and unprefixed foreign input rejected.');
