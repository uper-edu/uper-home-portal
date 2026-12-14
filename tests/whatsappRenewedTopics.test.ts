import assert from 'node:assert/strict';
import test from 'node:test';
import {stubModules} from './helpers/moduleStubs.mjs';
import {renderWhatsAppTemplate} from '../src/utils/whatsappTemplate.ts';
import {withTemplateAdviceVersion} from '../server/portal/whatsappTemplateAdvice.ts';

// Run the actual submission, reservation and two-phase dispatcher. The database,
// credentials, transport and unrelated side effects cannot leave this fixture.
const hooks=stubModules(Object.entries({
 trustWorkflow:"export const invalid=(code,status)=>{throw Object.assign(Error(code),{status})},operation=(_db,_id,_body,_meta,fn)=>fn(),fact=async()=>{};",
 identity:"export const allowed=()=>true,salesInboxReader=()=>true;",
 identityConsolidation:"export const canonicalIdentity=async(_db,id)=>({id});",
 reception:"export const receptionThread=async db=>db.thread,saveReception=async()=>{},receptionActivity=async()=>{},markReceptionDelivery=async()=>{},raiseReceptionHelp=async()=>{};",
 receptionPending:"export const markReceptionMessageCoverage=async()=>{},releaseReceptionReplyCoverage=async()=>{};",
 receptionEvents:"export const publishReceptionChange=()=>{};",
 consultationRecords:"export const readConsultationRecord=async()=>null;",
 learnerActions:"export const learnerButton=()=>{},prepareLearnerLinks=()=>{};",
 whatsappEnrollment:"export const waContextHash=()=>{};",
 whatsappBilling:"export const recordBillingSend=async()=>{},billingQuota=()=>({});",
 whatsappSettings:"export const waEnvironment=()=>'dev',readWhatsAppSettings=async()=>({mode:'simulation',revision:1}),whatsAppCredential=()=>{throw Error('No credentials allowed')};"
}).map(([file,code])=>['/server/portal/'+file+'.ts',code]));
test.after(()=>hooks.deregister());
const {whatsappReply}=await import('../server/portal/whatsappConversations.ts');
const {dispatchWhatsApp}=await import('../server/portal/whatsappDelivery.ts');

const clock=new Date('2026-12-13T08:00:00Z');
const stop={actor:'ai',at:'2026-12-08T00:00:00Z',quote:'No more offers',channel:'whatsapp',conversationId:'thread',messageId:'stop'};
const renewed={...stop,id:'renewal',messageId:'in',at:'2026-12-11T00:00:00Z',quote:'Only send monthly class timetables',purpose:'marketing',advice:{topics:['timetable'],frequency:'ongoing'}};
// Reviewed template texts exercise the same digest check as the catalog in production.
const timetable="Halo Kak {{1}}, apa kabar? 😊\n\nJadwal kelas Mandarin bulan ini sudah tersedia ya, ada kelas HSK 1, 2, 3, dan 4. Ada beberapa pilihan jadwal yang bisa Kakak pilih.\n\nKakak bisa cek jadwalnya di website kami:\nhttps://uperedu.com/enrollment?lang=id&entry_point=website\n\nSilakan pilih jadwal yang paling cocok buat Kakak, nanti saya bantu prosesnya ya!";
const checkIn="Halo Kak {{1}}, apakah Kakak masih tertarik belajar bahasa Mandarin bulan ini?\n\nBalas \"Ya\" kalau masih berminat (nanti saya bantu info jadwal dan program yang cocok), atau \"Tidak\" kalau saat ini belum jadi prioritas, supaya saya tidak mengganggu chat Kakak lagi.\n\nTerima kasih ya, Kak! 🙏🏼";
function fixture(){
 const customer:any={id:'customer',profile:{contactPreferences:{version:1,stops:{whatsapp_marketing:stop},requests:{marketing:structuredClone(renewed)}}}};
 const conversation={id:'thread',lead_id:customer.id,identity_id:'wa',revision:1,control:'human',owner_id:'staff',last_inbound_at:renewed.at};
 const catalog={name:'customer_wake_up_call_03',language:'id',status:'APPROVED',category:'MARKETING',data:{components:[{type:'BODY',text:timetable}]}};
 const db={
  pending:false,thread:{data:{} as any},message:undefined as any,
  async query(sql:string,p:any[]){
   const rows=(...values:unknown[])=>({rows:values});
   if(sql.startsWith('SELECT c.*,l.profile'))return rows({...conversation,profile:customer.profile});
   if(sql.startsWith('SELECT id,profile FROM portal_leads'))return rows(customer);
   if(sql.startsWith('SELECT incoming.id'))return this.pending?rows({id:'pending'}):rows();
   if(sql.startsWith('SELECT id FROM whatsapp_messages')||sql.startsWith('SELECT id,conversation_id,actor'))return rows();
   if(sql.includes('FROM whatsapp_templates')){assert.equal(p[1],catalog.name);assert.equal(p[2],catalog.language);return rows(catalog);}
   if(sql.startsWith('UPDATE portal_leads SET profile=')){customer.profile=p[1];return rows();}
   if(sql.startsWith('INSERT INTO whatsapp_messages')){
    this.message={id:p[1],conversation_id:p[2],direction:p[4],actor:p[5],kind:p[6],body:p[7],state:p[8],data:p[9]};return rows();
   }
   if(sql.startsWith('UPDATE whatsapp_conversations SET updated_at'))return rows();
   if(sql.startsWith('SELECT id,conversation_id FROM whatsapp_messages'))return this.message?.state==='pending'?rows(this.message):rows();
   if(sql.startsWith('SELECT id FROM whatsapp_conversations')||sql.startsWith('SELECT * FROM whatsapp_conversations'))return rows(conversation);
   if(sql.startsWith('SELECT state FROM whatsapp_messages')||sql.startsWith('SELECT * FROM whatsapp_messages'))return rows(this.message);
   if(sql.startsWith("UPDATE whatsapp_messages SET state='sending'")){this.message.state='sending';return rows();}
   if(sql.startsWith('SELECT data FROM whatsapp_identities'))return rows({data:{}});
   if(sql.startsWith('UPDATE whatsapp_messages SET state=:p3')){this.message.state=p[2];return rows();}
   throw Error('Unexpected query '+sql);
  }
 };
 const submit=(purpose='marketing')=>{
  const template={name:catalog.name,language:'id',purpose,parameters:['Test'],buttonParameters:{},adviceVerified:true,topic:'timetable',adviceAcknowledged:true};
  const rendered=renderWhatsAppTemplate(catalog.data,template)!;
  return whatsappReply(db,{active:true,id:'staff',permissions:['crm.followup']} as any,conversation.id,
   {requestId:'req',text:rendered.text,revision:1,kind:'text',template,manualMarketing:true,chargeConfirmed:true},clock,{row:db.thread} as any);
 };
 const dispatch=()=>dispatchWhatsApp({clock,transaction:work=>work(db),request:async()=>{throw Error('Network prohibited')}});
 return {customer,db,catalog,submit,dispatch};
}

test('matching timetable passes the real submission and simulated delivery, then releases the claim',async()=>{
 const {db,customer,catalog,submit,dispatch}=fixture();
 assert.equal(withTemplateAdviceVersion(catalog).adviceVerified,true);
 const result=await submit();assert.equal(customer.profile.contactPreferences.requests.marketing.claimedBy,result.messageId);
 assert.equal((await dispatch())?.state,'simulated');assert.equal(db.message.state,'simulated');
 assert.equal(customer.profile.contactPreferences.requests.marketing.claimedBy,undefined);
});

test('submission rejects a different reviewed topic even with a forged topic, manual approval or changed purpose',async()=>{
 for(const purpose of ['marketing','answer','schedule','price']){
  const {customer,db,catalog,submit}=fixture();
  catalog.name='customer_wake_up_call_04';catalog.data.components[0].text=checkIn;
  assert.equal(withTemplateAdviceVersion(catalog).adviceVerified,true);
  if(purpose!=='marketing')customer.profile.contactPreferences.requests[purpose]={...renewed,id:'other',purpose};
  await assert.rejects(submit(purpose),{message:'marketing_topic_stopped',status:409});
  assert.equal(db.message,undefined);assert.equal(customer.profile.contactPreferences.requests.marketing.claimedBy,undefined);
 }
});

test('an edited template or a more recent conversation-level stop prevents queuing',async()=>{
 for(const change of ['edited','stop']){
  const {db,catalog,submit}=fixture();
  if(change==='edited')catalog.data.components[0].text+=' edited';
  else db.thread.data.contactPreferences={version:1,stops:{whatsapp_marketing:{...stop,at:clock.toISOString()}}};
  await assert.rejects(submit(),{status:409,message:change==='edited'?'marketing_topic_stopped':'contact_stopped'});
  assert.equal(db.message,undefined);
 }
});

for(const change of ['scope','later refusal','thread refusal','unreviewed body','missing evidence','replacement'])test('dispatch cancels after '+change,async()=>{
 const {customer,db,catalog,submit,dispatch}=fixture();
 await submit();
 const policy=customer.profile.contactPreferences;
 if(change==='scope')policy.requests.marketing.advice.topics=['trial'];
 if(change==='later refusal')policy.stops.all={...stop,at:clock.toISOString()};
 if(change==='thread refusal')db.thread.data.contactPreferences={version:1,stops:{whatsapp_marketing:{...stop,at:clock.toISOString()}}};
 if(change==='unreviewed body'){
  catalog.data.components[0].text+=' changed';
  db.message.body=renderWhatsAppTemplate(catalog.data,db.message.data.template)!.text;
 }
 if(change==='missing evidence')delete policy.requests.marketing.advice;
 if(change==='replacement')policy.requests.marketing={...renewed,id:'new',claimedBy:'different'};
 const result=await dispatch();
 assert.equal(result?.state,'cancelled');assert.equal(result?.reason,'template_or_contact_permission_changed');
 assert.equal(db.message.state,'cancelled');
 assert.equal(customer.profile.contactPreferences.requests.marketing.claimedBy,change==='replacement'?'different':undefined);
});


test('pending contact review blocks a manual marketing submission even for an earlier matching topic',async()=>{
 const {db,submit}=fixture();db.pending=true;
 await assert.rejects(submit(),{status:409,message:'contact_review_required'});
 assert.equal(db.message,undefined);
});
