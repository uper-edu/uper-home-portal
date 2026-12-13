import test from 'node:test';
import assert from 'node:assert/strict';
import {stubModules} from './helpers/moduleStubs.mjs';
import {consultationEntryCue} from '../src/utils/consultationEntry.ts';
import {adOpeningFacts,isFirstAdTurn} from '../server/portal/whatsappAdOpening.ts';

// No HTTP, real credentials, database connection, job dispatch or customer records.
const hooks=stubModules([
  ['/server/portal/trustWorkflow.ts',`export const invalid=code=>{throw Error(code)};`],
  ['/cloud/mysql/runtime.mjs',`const deny=()=>{throw Error('Unexpected real database access')};export const pool={query:deny},nativePool=pool,tx=deny,id=deny,connection=deny,initialize=deny,event=deny;`],
  ['/server/portal/aiServiceConfig.ts',`export const runtimeProviders=async()=>[{provider:'openai',model:'mock',url:'https://mock.invalid',key:'synthetic'}];`],
  ['/server/portal/enrollmentCatalog.ts',`export const readPublicEnrollmentClasses=async db=>db.classes;`],
  ['/server/portal/chatEnrollmentOfferings.ts',`export const readEnrollmentCourseOffers=async()=>[];`],
  ['/server/portal/enrollmentRules.ts',`export const readEnrollmentRules=async db=>({enrollmentEnabled:db.enabled});`],
  ['/server/portal/whatsappSettings.ts',`export const waEnvironment=()=>'dev',readWhatsAppSettings=async()=>({wabaId:'waba',phoneNumberId:'phone',businessId:'biz',enrollmentOrigin:'http://localhost:3000'}),whatsAppCredential=()=>{},whatsAppVerifySource=()=>{},waCredentialTarget=()=>{},waSettingsKey=()=>{},saveWhatsAppSettings=()=>{};`],
  ['/server/portal/identityConsolidation.ts',`export const lockIdentityRegistry=async()=>{};`],
  ['/server/portal/identityReview.ts',`export const discoverIdentity=async()=>false;`],
  ['/server/portal/reception.ts',`export const receptionInbound=async()=>{},receptionThread=async()=>null,markReceptionDelivery=()=>{},raiseReceptionHelp=()=>{};`],
  ['/server/portal/receptionPending.ts',`export const markReceptionMessageCoverage=()=>{},releaseReceptionReplyCoverage=()=>{};`],
  ['/server/portal/whatsappPrefill.ts',`export const confirmWhatsAppPrefill=async()=>null;`],
  ['/server/portal/enrollmentWhatsAppConsent.ts',`export const confirmEnrollmentWhatsAppPermission=async()=>null;`],
  ['/server/portal/enrollmentWhatsAppNotices.ts',`export const receiveEnrollmentWhatsAppNoticeStatus=()=>{};`],
  ['/server/portal/whatsappEntry.ts',`export const resolveWhatsAppEntry=async db=>db.handoff;`],
]);
const {receiveWhatsApp}=await import('../server/portal/whatsappWebhook.ts');
const {consultationModelContext}=await import('../server/portal/consultationRecords.ts');
const {whatsappConsultation}=await import('../server/portal/whatsappConsultation.ts');
const {prepareWhatsAppClassMessage}=await import('../server/portal/whatsappClassMessages.ts');
hooks.deregister();

const question='Halo! Bisakah saya mendapatkan info selengkapnya tentang ini?';
const ad={source_type:'ad',headline:'Kursus Mandarin untuk pemula',body:'HSK 1 online',source_id:'999999999999999',ctwa_clid:'private-click'};
const batch={level:'HSK 1',format:'standard',period:'weekend',price:987000,sessions:23,minutes:45,availability:'available'} as const;
const clock=new Date('2026-12-13T01:00:00Z');
const replyId='00000000-0000-4000-8000-000000000010';
type Entry={number?:string;phoneId?:string;referral?:Partial<typeof ad>|null;existing?:boolean;body?:string;handoff?:unknown};
async function inbound({number='+62 811-1006-1317',phoneId='phone',referral=ad,existing=false,body=question,handoff=null}:Entry={}){
  let message:any,source:any;
  const db={handoff,query:async(sql:string,p:any[])=>{
    if(sql.startsWith('SELECT * FROM whatsapp_identities'))return {rows:[{id:'id',external_id:'test',lead_id:'lead'}]};
    if(sql.startsWith('SELECT * FROM whatsapp_conversations'))return {rows:existing?[{id:'prior',source:{first:ad}}]:[]};
    if(sql.startsWith('INSERT INTO whatsapp_messages'))message={id:p[1],direction:'in',kind:p[4],body:p[5],data:p[6]};
    if(sql.startsWith('UPDATE whatsapp_conversations'))source=p[4];
    return {rows:[]};
  }};
  const value={metadata:{phone_number_id:phoneId,display_phone_number:number},messages:[
    {id:'wa-in',type:'text',text:{body},timestamp:clock.getTime()/1000,from:'test',referral}]};
  const ids=await receiveWhatsApp(db,{object:'whatsapp_business_account',entry:[{id:'waba',changes:[{field:'messages',value}]}]},clock);
  assert.deepEqual(ids,[message.id]);
  return {message,source};
}
const browse={enrollmentBrowse:{},courseDecision:{purpose:'browse',repeat:'none'}};
type Options={classes?:Parameters<typeof adOpeningFacts>[0];enabled?:boolean;automaticReply?:boolean;more?:{id:string;kind:string;direction:string;body:string}[]};
async function simulate(input:Awaited<ReturnType<typeof inbound>>,output:Record<string,unknown>,{classes=[batch],enabled=true,automaticReply=true,more=[]}:Options={}){
  const {message,source}=input,messages=[message,...more],last=messages.at(-1);
  const db={classes,enabled,query:async(sql:string)=>({rows:sql.includes('FROM whatsapp_conversations')?[{id:'thread',source}]:[]})};
  const context={currentMessageIds:messages.map(m=>m.id),consultationContext:automaticReply?await consultationModelContext(db,'whatsapp','thread'):undefined};
  const calls:string[]=[];
  const result=await whatsappConsultation(db,messages,async(_url,init)=>{
    calls.push(JSON.parse(String(init?.body)).messages[0].content);
    const response={reply:'Halo! UPER menawarkan kelas Mandarin online secara langsung. Kakak mulai dari nol atau sudah pernah belajar?',
      language:'id',classIds:[],contact:{},evidenceMessageIds:[last.id],humanRequested:false,stopContact:false,courseEnquiry:false,
      consultation:{version:'consultation-v3',qualification:'uncertain',subject:'contact',subjectChanged:false,summary:'Permintaan informasi',
        evidence:[{messageId:last.id,quote:last.body}],facts:[],nextAction:'continue',contactInvitation:'none'},...output};
    return Response.json({choices:[{message:{content:JSON.stringify(response)},finish_reason:'stop'}]});
  },context);
  assert.equal(calls.length,1);
  const prepared=await prepareWhatsAppClassMessage(db,{id:'thread',source},result,replyId,clock,{history:messages});
  return {prompt:calls[0],result,prepared,button:(prepared.data.interactive as any)?.action.parameters};
}

test('new direct ad on 1317 gets one source-preserving CTA and safe course facts without forcing qualification',async()=>{
  const input=await inbound();
  assert.equal(input.message.data.businessPhoneLast4,'1317');
  const reply='Halo, Kak! UPER punya kelas Mandarin online langsung bersama guru. Untuk HSK 1, pengajarnya guru lokal Indonesia yang bilingual.\n\nContoh kelas reguler akhir pekan (10–15 peserta) Rp987.000 untuk seluruh program, 23 jam pelajaran × 45 menit.\n\nKakak mulai dari nol atau sudah pernah belajar Mandarin?';
  const {result,prompt,prepared,button}=await simulate(input,{...browse,reply});
  assert.match(prompt,/First direct WhatsApp ad enquiry/);
  assert.ok(prompt.includes(ad.headline)&&!prompt.includes(ad.ctwa_clid)&&!prompt.includes(ad.source_id));
  assert.match(prompt,/"totalIDR":987000,"teachingPeriods":23,"minutesPerPeriod":45/);
  assert.equal(result.courseEnquiry,false);
  assert.equal(result.consultation?.contactInvitation,'none');
  assert.equal(prepared.kind,'interactive');
  assert.equal(prepared.body,reply);
  assert.equal(prepared.data.interactive?.body.text,reply);
  assert.equal(button.display_text,'Lihat jadwal & biaya');
  const url=new URL(button.url);
  assert.equal(url.pathname,'/enrollment');assert.equal(url.searchParams.get('lang'),'id');
  assert.equal(url.searchParams.get('enrollment_via'),'whatsapp');
  assert.ok(url.searchParams.get('wa_context')?.startsWith('c.'+replyId+'.'));
  assert.ok(!url.href.includes(ad.ctwa_clid)&&!url.href.includes(ad.source_id));
  assert.deepEqual(prepared.data.enrollmentBrowseContext?.source,input.source);
});

test('old, organic, relayed, other-number and manual cases stay on the ordinary path even with identical words',async()=>{
  for(const input of [
    await inbound({existing:true}),await inbound({referral:null}),await inbound({referral:{source_type:'post'}}),
    await inbound({number:'6281116612062'}),await inbound({number:'625555551317'}),await inbound({number:''}),
    ...await Promise.all(['/chat','/enrollment'].map(landingPath=>inbound({referral:null,handoff:{kind:'first_party_entry',landingPath,parameters:{utm_source:'meta'}}}))),
  ]){
    assert.equal(input.message.data.firstAdEntry,undefined);
    const {prompt,button}=await simulate(input,{...browse,adOpeningBrowse:true});
    assert.doesNotMatch(prompt,/First direct WhatsApp ad enquiry/);
    assert.equal(button.display_text,'Lihat semua kelas');
  }
  assert.doesNotMatch((await simulate(await inbound(),browse,{automaticReply:false})).prompt,/First direct WhatsApp ad enquiry/);
  await assert.rejects(inbound({phoneId:'other'}),/whatsapp_phone_mismatch/);
});

test('the whole first turn is considered, with no repeat on subsequent turns or after an answer',async()=>{
  const input=await inbound({body:'Boleh dijelaskan kursusnya?'}),{message}=input;
  const follow={id:'second',kind:'text',direction:'in',body:'Ada kelas akhir pekan untuk HSK 1?'};
  const context={entryCue:consultationEntryCue('whatsapp',input.source)};
  assert.equal(isFirstAdTurn([message,follow],new Set([message.id,follow.id]),context),true);
  assert.equal(isFirstAdTurn([message,follow],new Set([follow.id]),context),false);
  assert.equal(isFirstAdTurn([message,{...follow,direction:'out'}],new Set([message.id]),context),false);
  const {button,prompt}=await simulate(input,{...browse,reply:'Ada, Kak. Kelas reguler HSK 1 tersedia pada akhir pekan.',enrollmentBrowse:{level:'1',period:'weekend'}},{more:[follow]});
  assert.match(prompt,/specific request/);
  assert.equal(new URL(button.url).searchParams.get('period'),'weekend');
  assert.equal(new URL(button.url).searchParams.get('level'),'1');
});

test('no speculative price or empty destination when batches are full, inconsistent, absent or closed',async()=>{
  assert.equal(adOpeningFacts([batch,{...batch,price:999000}]).beginnerExample,undefined);
  assert.equal(adOpeningFacts([{...batch,availability:'full'}]).beginnerExample,undefined);
  const input=await inbound();
  for(const check of [await simulate(input,browse,{classes:[]}),await simulate(input,browse,{classes:[{...batch,availability:'full'}]}),
    await simulate(input,{...browse,enrollmentBrowse:{format:'small'}}),await simulate(input,{},{enabled:false})]){
    assert.equal(check.prepared.kind,'text');
    assert.equal(check.result.adOpeningBrowse,undefined);
  }
});

test('respect the model’s actual task and do not attach a second action or send a sales menu by default',async()=>{
  for(const [body,output] of [['Halo!',{}],['Tidak perlu link',{}],['Hubungkan saya dengan staf',{...browse,humanRequested:true}],
    ['Stop',{...browse,stopContact:true}],['Bagaimana status pembayaran saya?',{courseDecision:{purpose:'aftercare',repeat:'none'}}]] as const){
    const {prepared}=await simulate(await inbound({body}),output);
    assert.equal(prepared.kind,'text');
  }
  const {button,result}=await simulate(await inbound({body:'Bisa ikut tes level?'}),{workspaceAction:'assessment'});
  assert.equal(button.display_text,'Tes HSK gratis');
  assert.equal(result.enrollmentBrowse,undefined);
});
