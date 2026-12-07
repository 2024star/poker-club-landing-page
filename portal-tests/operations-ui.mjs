import assert from 'node:assert/strict';
import {callKey,clubDay,daysBefore,csvCell} from '../portal-src/src/lib/operations.ts';
assert.equal(clubDay(new Date('2026-12-06T23:30:00Z')),'2026-12-07');assert.equal(daysBefore('2026-03-30',1),'2026-03-29');
const call={id:'one',called_at:'2026-12-07T10:00:00Z',expires_at:'2026-12-07T10:03:00Z',status:'called'};
assert.ok(callKey(call,new Date('2026-12-07T10:02:00Z').getTime()));assert.equal(callKey(call,new Date('2026-12-07T10:04:00Z').getTime()),null);assert.equal(callKey({...call,status:'seated'},0),null);assert.notEqual(callKey(call,0),callKey({...call,called_at:'2026-12-07T10:01:00Z'},0));
assert.equal(csvCell('=HYPERLINK("x")'),'"\'=HYPERLINK(""x"")"');assert.equal(csvCell('+355690000000'),'"\'+355690000000"');assert.equal(csvCell(0),'"0"');
console.log('PASS: Tirana midnight/date arithmetic, live call identity/expiry, and spreadsheet formula-injection protection.');
