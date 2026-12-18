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
  ['/server/portal/chatEnrollmentOfferings.ts',`export const readEnrollmentCourseOffers=async db=>db.offers;`],
  ['/server/portal/enrollmentRules.ts',`export const readEnrollmentRules=async db=>({enrollmentEnabled:db.enabled});`],
  ['/server/portal/whatsappSettings.ts',`export const waEnvironment=()=>'dev',readWhatsAppSettings=async()=>({adPrefilledMessage:'Halo Kak',wabaId:'waba',phoneNumberId:'phone',businessId:'biz',enrollmentOrigin:'http://localhost:3000'}),whatsAppCredential=()=>{},whatsAppVerifySource=()=>{},waCredentialTarget=()=>{},waSettingsKey=()=>{},saveWhatsAppSettings=()=>{};`],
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
const batch={level:'HSK 1',format:'standard',period:'weekend',price:987000,classSize:{usualMinimum:10,maximum:15},sessions:23,minutes:45,availability:'available'} as const;
const small={...batch,format:'small',period:'weekday-evening',classSize:{usualMinimum:4,maximum:6}} as const;
const followUp='Kakak ingin mulai dari nol atau sudah pernah belajar Mandarin?';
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
type Options={classes?:Parameters<typeof adOpeningFacts>[0];offers?:{level:string;format:string}[];enabled?:boolean;combinedReview?:boolean;automaticReply?:boolean;more?:{id:string;kind:string;direction:string;body:string}[];repair?:Record<string,unknown>};
async function simulate(input:Awaited<ReturnType<typeof inbound>>,output:Record<string,unknown>,{classes=[batch],offers=[],enabled=true,combinedReview=false,automaticReply=true,more=[],repair}:Options={}){
  const {message,source}=input,messages=[message,...more],last=messages.at(-1);
  const db={classes,offers,enabled,query:async(sql:string)=>({rows:sql.includes('FROM whatsapp_conversations')?[{id:'thread',source}]:[]})};
  const context={combinedReview,currentMessageIds:messages.map(m=>m.id),consultationContext:automaticReply?await consultationModelContext(db,'whatsapp','thread'):undefined};
  const calls:string[]=[];
  const result=await whatsappConsultation(db,messages,async(_url,init)=>{
    calls.push(JSON.parse(String(init?.body)).messages[0].content);
    const response={reply:'Halo! UPER menawarkan kelas Mandarin online secara langsung. Kakak mulai dari nol atau sudah pernah belajar?',
      language:'id',classIds:[],contact:{},evidenceMessageIds:[last.id],humanRequested:false,stopContact:false,courseEnquiry:false,
      consultation:{version:'consultation-v3',qualification:'uncertain',subject:'contact',subjectChanged:false,summary:'Permintaan informasi',
        evidence:[{messageId:last.id,quote:last.body}],facts:[],nextAction:'continue',contactInvitation:'none'},...output};
    const value=repair&&calls.length===2?{consultation:repair}:response;
    return Response.json({choices:[{message:{content:JSON.stringify(value)},finish_reason:'stop'}]});
  },context);
  assert.equal(calls.length,repair?2:1);
  const prepared=await prepareWhatsAppClassMessage(db,{id:'thread',source},result,replyId,clock,{history:messages});
  return {prompt:calls[0],result,prepared,button:(prepared.data.interactive as any)?.action.parameters};
}

test('repairing an unrelated course field does not invent a contact conflict or discard a stop',async()=>{
  const input=await inbound({body:'我想了解成人中文课，一期多少钱？'});
  const evidence=[{messageId:input.message.id,quote:input.message.body}];
  const repair={version:'consultation-v3',qualification:'qualified',subject:'uncertain',subjectChanged:false,
    summary:'成人班学费',evidence,facts:[],nextAction:'continue',contactInvitation:'none'};
  for(const stop of ['none','whatsapp']){
    const contactControl={stop,service:stop==='none',followup:'none',evidence};
    const {result}=await simulate(input,{stopContact:stop==='whatsapp',
      consultation:{...repair,facts:[{field:'invalid'}],contactControl}},{combinedReview:true,repair});
    assert.equal(result.contactConflict,false);
    assert.equal(result.turnContact?.stop,stop);
    assert.equal(result.stopContact,stop==='whatsapp');
    assert.equal(result.consultation?.subject,'uncertain');
    assert.equal(result.courseEnquiry,true);
  }
});

test('only the configured whole prefill is excluded, even after repair or a repeat click',async()=>{
  const input=await inbound({body:'  HALO   Kak  ',existing:true});
  const {message}=input;
  assert.equal(message.data.adPrefill,true);
  assert.equal(message.body,'  HALO   Kak  ');
  const qualification={version:'consultation-v3',qualification:'qualified',subject:'contact',subjectChanged:false,
    summary:'Course enquiry',evidence:[{messageId:message.id,quote:'HALO   Kak'}],facts:[],nextAction:'continue',contactInvitation:'none'};
  const {result}=await simulate(input,{consultation:undefined},{repair:qualification});
  assert.equal(result.courseEnquiry,false);
  assert.equal(result.consultation?.qualification,'uncertain');
  assert.ok(result.reply);
  const extra={id:'more',direction:'in',kind:'text',body:'Berapa harga HSK 1?'};
  const proof={messageId:extra.id,quote:extra.body};
  const batch=await simulate(input,{consultation:{...qualification,evidence:[...qualification.evidence,proof]}},{more:[extra]});
  assert.equal(batch.result.courseEnquiry,true);
  assert.deepEqual(batch.result.consultation?.evidence,[proof]);
  const first=await inbound({body:'Halo Kak, berapa harga HSK 1?'});
  assert.equal(first.message.data.adPrefill,undefined);
  const direct=await simulate(first,{consultation:{...qualification,evidence:[{messageId:first.message.id,quote:first.message.body}]}});
  assert.equal(direct.result.courseEnquiry,true);
});

test('new direct ad on 1317 gets one source-preserving CTA and safe course facts without forcing qualification',async()=>{
  const input=await inbound();
  assert.equal(input.message.data.businessPhoneLast4,'1317');
  const {result,prompt,prepared,button}=await simulate(input,{...browse,adOverview:true,enrollmentBrowse:{level:'1'},reply:followUp});
  assert.match(prompt,/First direct WhatsApp ad enquiry/);
  assert.ok(prompt.includes(ad.headline)&&!prompt.includes(ad.ctwa_clid)&&!prompt.includes(ad.source_id));
  assert.match(prompt,/"totalIDR":987000,"teachingPeriods":23,"minutesPerPeriod":45/);
  assert.equal(result.courseEnquiry,false);
  assert.equal(result.consultation?.contactInvitation,'none');
  assert.equal(prepared.kind,'interactive');
  assert.match(prepared.body,/UPER Education & Tech/);
  assert.match(prepared.body,/Reguler — 10–15 siswa/);
  assert.match(prepared.body,/Rp987\.000.*seluruh program.*23 × 45 menit/);
  assert.match(prepared.body,/Akhir pekan/);
  assert.doesNotMatch(prepared.body,/Privat|HSK 2|Hari kerja|Kelas kecil/);
  assert.ok(prepared.body.endsWith(followUp));
  assert.equal(prepared.data.interactive?.body.text,prepared.body);
  assert.equal(button.display_text,'Lihat jadwal & biaya');
  const url=new URL(button.url);
  assert.equal(url.searchParams.get('level'),'1');
  assert.equal(url.pathname,'/enrollment');assert.equal(url.searchParams.get('lang'),'id');
  assert.equal(url.searchParams.get('enrollment_via'),'whatsapp');
  assert.ok(url.searchParams.get('wa_context')?.startsWith('c.'+replyId+'.'));
  assert.ok(!url.href.includes(ad.ctwa_clid)&&!url.href.includes(ad.source_id));
  assert.deepEqual(prepared.data.enrollmentBrowseContext?.source,input.source);
});

const greeting={...browse,adOverview:'greeting',adCourseQuote:'Kursus Mandarin',reply:followUp};
test('a greeting from a Mandarin course ad gets a brief live catalogue and one unfiltered button, never a Lead',async()=>{
  const input=await inbound({body:'Halo!'});
  const classes=[batch,small,{...small,level:'HSK 2'},{...batch,level:'HSK 3'},{...batch,level:'HSK 4'}] as const;
  const {result,prompt,button,prepared}=await simulate(input,greeting,{classes,offers:[{level:'HSK 1',format:'one-on-one'}]});
  assert.match(prompt,/adOverview:"greeting"/);
  assert.match(prompt,/adCourseQuote/);
  assert.equal('adCourseQuote' in result,false);
  assert.equal(prepared.kind,'interactive');
  assert.equal(prepared.data.interactive?.body.text,prepared.body);
  assert.equal(prepared.body,[
    'Halo, Kak! 👋 Selamat datang di *UPER Education & Tech*!',
    'Kami menyediakan kelas Mandarin HSK 1–4 secara *live online*.',
    '📚 Kelas reguler · Kelas kecil · Privat\n🕒 Hari kerja (malam) · Akhir pekan',
    followUp,
  ].join('\n\n'));
  assert.equal(button.display_text,'Lihat jadwal & biaya');
  const url=new URL(button.url);
  assert.equal(url.pathname,'/enrollment');
  assert.ok(url.searchParams.has('wa_context'));
  assert.equal(url.searchParams.has('level'),false);
  assert.deepEqual(prepared.data.enrollmentBrowseContext?.source,input.source);
  assert.equal(result.courseEnquiry,false);
  assert.equal(result.consultation?.qualification,'uncertain');
  assert.deepEqual(result.consultation?.facts,[]);
  assert.equal(result.consultation?.contactInvitation,'none');
  assert.deepEqual(result.consultation?.evidence,[{messageId:input.message.id,quote:'Halo!'}]);
});

test('a greeting cannot borrow qualification or preferences from the ad, or promote full batches',async()=>{
  const input=await inbound({body:'Hello'});
  const evidence={messageId:input.message.id,quote:'Hello'};
  const consultation={version:'consultation-v3',qualification:'qualified',subject:'contact',subjectChanged:false,
    summary:'Hello',evidence:[evidence],facts:[{field:'level',value:['HSK 1'],operation:'set',certainty:'stated',evidence}],
    nextAction:'continue',contactInvitation:'none'};
  const {result,prepared}=await simulate(input,{...greeting,courseEnquiry:true,consultation},
    {classes:[batch,{...small,level:'HSK 2',availability:'full'}]});
  assert.match(prepared.body,/HSK 1 .*live online/);
  assert.match(prepared.body,/📚 Kelas reguler\n🕒 Akhir pekan/);
  assert.doesNotMatch(prepared.body,/Privat|HSK 2|Kelas kecil|malam|guru|Rp/);
  assert.equal(result.courseEnquiry,false);
  assert.equal(result.consultation?.qualification,'uncertain');
  assert.deepEqual(result.consultation?.facts,[]);
  const unavailable=await simulate(input,{...greeting,courseEnquiry:true,consultation},{classes:[]});
  assert.equal(unavailable.prepared.kind,'text');
  assert.equal(unavailable.result.courseEnquiry,false);
  assert.equal(unavailable.result.consultation?.qualification,'uncertain');
});

test('a repaired greeting keeps the introduction and button together and respects a repaired refusal',async()=>{
  const input=await inbound({body:'Hello'});
  const repair={version:'consultation-v3',qualification:'not_qualified',subject:'contact',subjectChanged:false,
    summary:'Hello',evidence:[{messageId:input.message.id,quote:'Hello'}],facts:[],nextAction:'continue',contactInvitation:'none'};
  const output={...greeting,adCourseQuote:'HSK 1 online',consultation:undefined};
  const {prepared,result,button}=await simulate(input,output,{repair});
  assert.match(prepared.body,/UPER Education & Tech/);
  assert.equal(button.display_text,'Lihat jadwal & biaya');
  assert.equal(result.consultation?.qualification,'uncertain');
  assert.equal(result.courseEnquiry,false);
  const refusal=await simulate(input,output,{repair:{...repair,qualification:'withdrawn'}});
  assert.equal(refusal.prepared.kind,'text');
  assert.equal(refusal.prepared.body,followUp);
  assert.equal(refusal.result.consultation?.qualification,'withdrawn');
});

test('a greeting marker cannot enable a pitch outside a direct first ad turn or override restrictions',async()=>{
  const input=await inbound({body:'Halo!'});
  const cases=[
    await simulate(input,greeting,{automaticReply:false}),
    await simulate(input,greeting,{classes:[{...batch,availability:'full'}]}),
    await simulate(input,greeting,{classes:[]}),
    await simulate(input,{...greeting,humanRequested:true}),
    await simulate(input,{...greeting,stopContact:true}),
    await simulate(input,{...greeting,adCourseQuote:undefined}),
    await simulate(input,{...greeting,adCourseQuote:'   '}),
    await simulate(input,{...greeting,adCourseQuote:'HSK 4'}),
    await simulate(input,{...greeting,adCourseQuote:'Halo!'}),
    await simulate(input,{...greeting,courseDecision:{purpose:'aftercare',repeat:'none'}}),
    await simulate(input,{...greeting,enrollmentBrowse:undefined}),
    await simulate(input,{...greeting,enrollmentBrowse:{level:'1'}}),
    ...await Promise.all([{existing:true},{referral:null},{referral:{source_type:'post'}},{referral:{source_type:'ad',headline:' '}},
      {number:'6281116612062'}].map(async entry=>simulate(await inbound({...entry,body:'Halo!'}),greeting))),
  ];
  for(const {prepared,result} of cases){
    assert.equal(prepared.kind,'text');
    assert.equal(prepared.body,followUp);
    assert.equal(result.adOpeningBrowse,undefined);
  }
});

test('old, organic, relayed, other-number and manual cases stay on the ordinary path even with identical words',async()=>{
  for(const input of [
    await inbound({existing:true}),await inbound({referral:null}),await inbound({referral:{source_type:'post'}}),
    await inbound({number:'6281116612062'}),await inbound({number:'625555551317'}),await inbound({number:''}),
    ...await Promise.all(['/chat','/enrollment'].map(landingPath=>inbound({referral:null,handoff:{kind:'first_party_entry',landingPath,parameters:{utm_source:'meta'}}}))),
  ]){
    assert.equal(input.message.data.firstAdEntry,undefined);
    const {prompt,button,prepared}=await simulate(input,{...browse,adOpeningBrowse:true,adOverview:true,reply:followUp});
    assert.equal(prepared.body,followUp);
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

test('a general ad uses current formats, teachers, levels and times without turning the ad into a course preference',async()=>{
  const input=await inbound({referral:{source_type:'ad',headline:'Kursus Mandarin'}});
  const classes=[batch,small,{...small,level:'HSK 2'},{...batch,level:'HSK 3'},{...batch,level:'HSK 4'}] as const;
  const {result,button,prepared}=await simulate(input,{...browse,adOverview:true,reply:followUp},
    {classes,offers:[{level:'HSK 1',format:'one-on-one'}]});
  for(const fact of ['HSK 1–4','10–15 siswa','4–6 siswa','Privat (1-on-1)','guru lokal Indonesia','guru dari Tiongkok','Hari kerja (malam)','Akhir pekan'])
    assert.ok(prepared.body.includes(fact),fact);
  assert.doesNotMatch(prepared.body,/Rp|https?:/);
  assert.ok(prepared.body.endsWith(followUp)&&[...prepared.body].length<=1024);
  assert.deepEqual(result.consultation?.facts,[]);
  assert.equal(new URL(button.url).searchParams.has('level'),false);
  assert.equal(new URL(button.url).searchParams.has('format'),false);
});

test('a small group overview follows the active filter, excluding unrelated and full classes',async()=>{
  const input=await inbound({referral:{source_type:'ad',headline:'Kelas kecil'}});
  const {prepared,button}=await simulate(input,{...browse,enrollmentBrowse:{format:'small'},adOverview:true,reply:followUp},
    {classes:[batch,small,{...small,level:'HSK 2',period:'weekend',availability:'full'}],offers:[{level:'HSK 1',format:'one-on-one'}]});
  assert.match(prepared.body,/Kelas kecil — 4–6 siswa/);
  assert.doesNotMatch(prepared.body,/Reguler|Privat|Akhir pekan|Rp|HSK 2|Tiongkok/);
  assert.equal(new URL(button.url).searchParams.get('format'),'small');
});

test('conflicting prices, durations or unavailable batches cannot create a misleading overview',async()=>{
  const input=await inbound(),output={...browse,adOverview:true,reply:followUp,enrollmentBrowse:{level:'1'}};
  for(const other of [{...batch,price:222000},{...batch,sessions:12},{...batch,minutes:30}]){
    const {prepared}=await simulate(input,output,{classes:[batch,other]});
    assert.match(prepared.body,/UPER Education & Tech/);
    assert.doesNotMatch(prepared.body,/Rp/);
  }
  const {prepared}=await simulate(input,output,{classes:[{...batch,availability:'full'}]});
  assert.equal(prepared.kind,'text');
  assert.equal(prepared.body,followUp);
  await assert.rejects(simulate(input,{...output,reply:'x'.repeat(1000)}),/whatsapp_ai_unavailable/);
});

test('an overview marker cannot override staff, refusal, aftercare or create a new link',async()=>{
  const input=await inbound();
  for(const output of [{...browse,humanRequested:true},{...browse,stopContact:true},
    {...browse,courseDecision:{purpose:'aftercare',repeat:'none'}},{}]){
    const {prepared}=await simulate(input,{...output,adOverview:true,reply:'Baik, Kak.'});
    assert.equal(prepared.kind,'text');
    assert.equal(prepared.body,'Baik, Kak.');
  }
});

test('a direct ad greeting with combined contact review keeps one button without consent or qualification',async()=>{
  const input=await inbound({body:'Halo!'});
  const evidence=[{messageId:input.message.id,quote:'Halo!'}];
  const control={stop:'none',followup:'none',service:false,evidence};
  const {result,button,prompt}=await simulate(input,{...greeting,
    consultation:{version:'consultation-v3',qualification:'uncertain',subject:'contact',subjectChanged:false,
      summary:'Greeting',evidence,facts:[],nextAction:'continue',contactInvitation:'none',contactControl:control}},
    {combinedReview:true});
  assert.match(prompt,/ALWAYS include consultation.contactControl/);
  assert.equal(result.courseEnquiry,false);
  assert.equal(result.permissionHint,undefined);
  assert.equal(result.contactConflict,false);
  assert.equal(result.turnContact?.followup,'none');
  assert.equal(result.consultation?.qualification,'uncertain');
  assert.equal(button.display_text,'Lihat jadwal & biaya');
  assert.ok(new URL(button.url).searchParams.has('wa_context'));
});
