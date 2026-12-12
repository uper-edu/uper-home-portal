import './helpers/mockPortalDatabase.mjs';
import test,{before,after} from 'node:test';import assert from 'node:assert/strict';
import {actOnConsultationService,applyWhatsAppConsultationService,consultationServiceView} from '../server/portal/consultationServices';
import {recordConsultationDecision} from '../server/portal/consultationRecords';
const old=process.env.PORTAL_ENV;before(()=>{process.env.PORTAL_ENV='test';});after(()=>{if(old===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=old;});
const record={id:'record',conversation_id:'thread',data:{subjectRevision:0,offer:{id:'comparison-id',kind:'comparison'}}} as any;
const decision={offer:{kind:'summary',requested:true},contactInvitation:'requested'} as any;
test('a website schedule change invalidates pending summaries, comparisons and watches while keeping confirmed results',async()=>{
 const quote='Wednesday from 02:00 onward is fine.';
 const evidence={messageId:'current-message',quote};
 const observedAt=new Date('2026-12-12T01:00:00Z');
 const originalSchedule={days:[3],earliest:'02:00',description:'Exactly at 02:00'};
 const source={...record,channel:'web',data:{subjectRevision:0,watchRevision:1,offer:{id:'old-watch',kind:'class_watch',state:'offered'},facts:{current:{schedule:{fact:{value:originalSchedule,evidence:{messageId:'older-message',quote:'Exactly at 02:00'}},observedAt:'2026-12-12T00:00:00Z'}},recommendations:{},history:[]}}};
 const offers=[{id:'old-watch',kind:'class_watch',state:'offered',data:{watchRevision:1}},{id:'confirmed-watch',kind:'class_watch',state:'requested',data:{watchRevision:1}},{id:'old-decline',kind:'class_watch',state:'declined',data:{watchRevision:1}},{id:'saved-summary',kind:'summary',state:'completed',data:{}}];
 for(const kind of ['summary','comparison'])offers.push({id:'old-'+kind,kind,state:'offered',data:{watchRevision:1}});
 const db={query:async(sql:string,args:any[]=[])=>{
  if(sql.startsWith('SELECT id,visitor_id'))return {rows:[{id:'thread'}]};
  if(sql.startsWith('SELECT id,content AS text'))return {rows:[{id:evidence.messageId,text:quote,created_at:observedAt}]};
  if(sql.startsWith('SELECT * FROM consultation_records'))return {rows:[source]};
  if(sql.startsWith('SELECT source_message_id')||sql.startsWith('SELECT value FROM portal_settings')||sql.startsWith('INSERT ')||sql.startsWith('UPDATE consultation_records'))return {rows:[]};
  if(sql.startsWith('SELECT * FROM consultation_service_requests'))return {rows:args.length===3?offers.filter(offer=>offer.id===args[2]):offers};
  if(sql.startsWith("UPDATE consultation_service_requests SET state='superseded'")){
   assert.ok(sql.includes("kind IN ('summary','comparison','class_watch') AND state='offered'"));
   assert.deepEqual(args,['test','record',observedAt]);
   for(const offer of offers)if(offer.state==='offered')offer.state='superseded';
   return {rows:[]};
  }
  throw Error('Unexpected query: '+sql);
 }};
 await recordConsultationDecision(db,{channel:'web',conversationId:'thread',currentMessageIds:[evidence.messageId],value:{version:'consultation-v3',qualification:'qualified',subject:'contact',subjectChanged:false,summary:quote,evidence:[evidence],contactInvitation:'none',nextAction:'continue',facts:[{field:'schedule',value:{days:[3],earliest:'02:00',description:quote},operation:'set',certainty:'stated',evidence}]}},observedAt);
 assert.equal(source.data.watchRevision,2);
 assert.equal(source.data.offer,undefined);
 assert.deepEqual(offers.map(offer=>offer.state),['superseded','requested','declined','completed','superseded','superseded']);
 const view=await consultationServiceView(db,'web','thread');
 assert.deepEqual(view.offers.map(offer=>offer.id),['confirmed-watch','saved-summary']);
 for(const offer of offers.filter(item=>item.id.startsWith('old-'))){
  await assert.rejects(actOnConsultationService(db,'web','thread',offer.id,{action:'accept',requestId:'old-offer-request',channel:'current',purpose:offer.kind,reopen:true}),{message:'consultation_offer_superseded',status:409});
 }
});
test('an accepted website summary for the current chat is saved as a scoped snapshot without external delivery',async()=>{
 const source={...record,data:{subjectRevision:0,facts:{current:{level:{fact:{value:['HSK 1']}},format:{fact:{value:['standard']}}}},summary:'Private CRM context'}};
 const offer:any={id:'summary-id',kind:'summary',state:'offered',data:{subjectRevision:0}};
 const db={query:async(sql:string,args:any[]=[])=>{
  if(sql.startsWith('SELECT * FROM consultation_records'))return {rows:[source]};
  if(sql.startsWith('SELECT * FROM consultation_service_requests'))return {rows:[offer]};
  if(sql.startsWith("SELECT data->'$.invitation' AS invitation")||sql.startsWith('SELECT value FROM portal_settings'))return {rows:[]};
  if(sql.startsWith('UPDATE consultation_service_requests')){
   Object.assign(offer,{state:args[2],request_id:args[3],delivery_channel:args[4],recipient:args[5],data:args[6]});return {rows:[]};
  }
  if(sql.startsWith('UPDATE consultation_records')||sql.startsWith('INSERT INTO portal_audit'))return {rows:[]};
  throw Error('Unexpected summary query: '+sql);
 }};
 const body={action:'accept',requestId:'one-off-summary',purpose:'summary',channel:'current',language:'zh'};
 const result=await actOnConsultationService(db,'web','thread',offer.id,body);
 assert.equal(result.state,'completed');assert.equal(offer.recipient,null);
 assert.match(result.material!,/级别: HSK 1[\s\S]*班型: 标准班/);
 assert.doesNotMatch(result.material!,/Private CRM context/);
 assert.equal(offer.data.permission.purpose,'summary');
 source.data.facts.current.level.fact.value=['HSK 4'];
 assert.equal((await consultationServiceView(db,'web','thread')).offers[0].material,result.material);
 assert.equal((await actOnConsultationService(db,'web','thread',offer.id,body)).material,result.material);
 assert.equal((await actOnConsultationService(db,'web','thread',offer.id,{...body,requestId:'summary-retry',channel:'email',recipient:'wrong-purpose@example.invalid'})).material,result.material);
 assert.equal(offer.delivery_channel,'current');
 Object.assign(offer,{state:'offered',request_id:null,data:{subjectRevision:0}});
 source.data.subjectRevision=1;
 await assert.rejects(actOnConsultationService(db,'web','thread',offer.id,body),(error:any)=>error.message==='consultation_offer_unavailable');
 assert.equal(offer.state,'offered');
});
test('website comparison snapshots preserve both published classes in the requested order',async()=>{
 const offer:any={id:'comparison-id',kind:'comparison',state:'offered',data:{subjectRevision:0,proposal:{classIds:['later','earlier']}}};
 const source={...record,data:{subjectRevision:0}};
 const entry=(id:string,date:string)=>({id,state:'published',seats:null,data:{level:'HSK 1',format:'standard',period:'weekend',firstLesson:date,price:920000,sessions:23,minutes:45,schedule:'周六 15:00'}});
 let classes=[entry('earlier','2026-12-19T15:00'),entry('later','2027-01-16T15:00')];
 let writes=0;
 const db={query:async(sql:string,args:any[]=[])=>{
  if(sql.startsWith('SELECT * FROM consultation_records'))return {rows:[source]};
  if(sql.startsWith('SELECT * FROM consultation_service_requests'))return {rows:[offer]};
  if(sql.startsWith("SELECT data->'$.invitation' AS invitation")||sql.startsWith('SELECT value FROM portal_settings'))return {rows:[]};
  if(sql.includes('FROM enrollment_classes e')){assert.deepEqual(args,[1,['later','earlier'],0,1]);return {rows:classes};}
  if(sql.startsWith('UPDATE consultation_service_requests')){
   writes++;Object.assign(offer,{state:args[2],request_id:args[3],delivery_channel:args[4],recipient:args[5],data:args[6]});return {rows:[]};
  }
  if(sql.startsWith('UPDATE consultation_records')||sql.startsWith('INSERT INTO portal_audit'))return {rows:[]};
  throw Error('Unexpected comparison query: '+sql);
 }};
 const body={action:'accept',requestId:'one-off-comparison',purpose:'comparison',channel:'current',language:'zh'};
 const result=await actOnConsultationService(db,'web','thread',offer.id,body);
 assert.equal(result.state,'completed');assert.equal(offer.recipient,null);
 assert.match(result.material!,/1月16日[\s\S]*23 节 · 每节 45 分钟[\s\S]*12月19日/);
 assert.equal((await consultationServiceView(db,'web','thread')).offers[0].material,result.material);
 Object.assign(offer,{state:'offered',request_id:null});
 classes=classes.slice(0,1);
 await assert.rejects(actOnConsultationService(db,'web','thread',offer.id,body),(error:any)=>error.message==='consultation_comparison_changed');
 assert.equal(writes,1);
});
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
