import test from 'node:test';import assert from 'node:assert/strict';
import {sameConversionContact,inheritConversionBrowser,freshConversionMatching} from '../src/utils/conversionMatching.ts';
const now=Date.parse('2026-12-07T23:00:00Z'),email='a'.repeat(64),phone='b'.repeat(64),other='c'.repeat(64);
const browser={fbc:`fb.1.${now-1000}.OwnedClick`,fbp:`fb.1.${now-1000}.123456`};
test('same-contact return inherits valid browser identifiers without manufacturing a new click time',()=>{
 const current={em:email,ph:phone},previous={...current,...browser};
 assert.equal(inheritConversionBrowser(current,previous,now),true);assert.deepEqual(current,previous);
});
test('shared email with a different phone cannot inherit another contact browser',()=>{
 const current={em:email,ph:other},previous={em:email,ph:phone,...browser};
 assert.equal(sameConversionContact(current,previous),false);assert.equal(inheritConversionBrowser(current,previous,now),false);assert.deepEqual(current,{em:email,ph:other});
});
test('shared phone with a different email cannot inherit another contact browser',()=>{
 const current={em:other,ph:phone};assert.equal(inheritConversionBrowser(current,{em:email,ph:phone,...browser},now),false);
});
test('an absent contact field is not a fabricated conflict, but no common contact is insufficient',()=>{
 assert.equal(sameConversionContact({em:email},{em:email,ph:phone}),true);
 assert.equal(sameConversionContact({ph:phone},{ph:phone}),true);
 assert.equal(sameConversionContact({em:email},{ph:phone}),false);
 assert.equal(sameConversionContact({},{}),false);
});
test('source, student, order and employee identifiers never establish a matching contact',()=>{
 for(const key of ['lead_id','studentId','orderId','employeeId','consult_ref','wa_context'])assert.equal(sameConversionContact({[key]:'same'},{[key]:'same',...browser}),false,key);
});
test('stale browser identifiers cannot be renewed by copying a snapshot',()=>{
 const current:Record<string,string>={em:email},previous={em:email,fbc:`fb.1.${now-91*86400000}.OldClick`,fbp:`fb.1.${now-91*86400000}.123456`};
 assert.equal(inheritConversionBrowser(current,previous,now),false);assert.equal(current.fbc,undefined);
 assert.equal(freshConversionMatching({capturedAt:new Date(now-181*86400000).toISOString()},now),false);
 assert.equal(freshConversionMatching({capturedAt:new Date(now+120000).toISOString()},now),false);
});
test('a current real browser click wins over an older same-contact click',()=>{
 const current={em:email,fbc:`fb.1.${now}.NewClick`};inheritConversionBrowser(current,{em:email,...browser},now);assert.equal(current.fbc,`fb.1.${now}.NewClick`);
});
