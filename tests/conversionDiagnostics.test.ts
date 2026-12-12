import test from 'node:test';import assert from 'node:assert/strict';
import {conversionMatchingCoverage} from '../src/utils/conversionDiagnostics.ts';
test('diagnostics distinguish missing, expired, excluded and unavailable without exporting values',()=>{
 const now=Date.now(),secret={capturedAt:new Date(now).toISOString(),em:'e'.repeat(64),ph:'p'.repeat(64),clientIp:'8.8.8.8',userAgent:'PRIVATE USER AGENT',fbc:'fb.1.'+(now-91*86400000)+'.PRIVATE_CLICK'};
 const coverage=conversionMatchingCoverage(secret,false,now);assert.equal(coverage.em,'present');assert.equal(coverage.ph,'present');assert.equal(coverage.fbc,'expired');assert.equal(coverage.fbp,'missing');assert.equal(coverage.IP,'present');assert.equal(coverage.UA,'present');
 assert.ok(Object.values(conversionMatchingCoverage(secret,true,now)).every(v=>v==='excluded'));assert.ok(Object.values(conversionMatchingCoverage(undefined)).every(v=>v==='unavailable'));
 assert.doesNotMatch(JSON.stringify(coverage),/PRIVATE|8\.8\.8\.8|eeeeeeee|pppppppp/);
});
