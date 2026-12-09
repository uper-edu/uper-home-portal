import test,{before,after} from 'node:test';import assert from 'node:assert/strict';
import {applyWhatsAppConsultationService} from '../server/portal/consultationServices';
const old=process.env.PORTAL_ENV;before(()=>{process.env.PORTAL_ENV='test';});after(()=>{if(old===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=old;});
const record={id:'record',conversation_id:'thread',data:{subjectRevision:0,offer:{id:'comparison-id',kind:'comparison'}}} as any;
const decision={offer:{kind:'summary',requested:true},contactInvitation:'requested'} as any;
test('a stale service ID cannot apply a different purpose or a different learner, and does not throw away the reply',async()=>{
 for(const offer of [undefined,{id:'comparison-id',kind:'comparison',data:{subjectRevision:0}},{id:'comparison-id',kind:'summary',data:{subjectRevision:1}}]){
  const sql:string[]=[];const db={query:async(statement:string)=>{sql.push(statement);assert.match(statement,/^SELECT /);return {rows:offer?[offer]:[]};}};
  assert.deepEqual(await applyWhatsAppConsultationService(db,record,decision,'message-current','zh'),{state:'not_applied',reason:'consultation_offer_reference_changed'});
  assert.equal(sql.length,1);
 }
});
test('model invitations, contact withdrawal and identity ambiguity never execute a service request',async()=>{
 const db={query:async()=>{throw Error('No service read or write allowed');}};
 assert.equal(await applyWhatsAppConsultationService(db,record,{...decision,offer:{...decision.offer,requested:false}},'message-current','zh'),undefined);
 assert.equal(await applyWhatsAppConsultationService(db,record,{...decision,contactInvitation:'stopped'},'message-current','zh'),undefined);
 assert.equal(await applyWhatsAppConsultationService(db,{...record,data:{...record.data,identityReview:{state:'pending'}}},decision,'message-current','zh'),undefined);
});
