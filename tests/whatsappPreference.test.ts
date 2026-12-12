import test,{before,after} from 'node:test';import assert from 'node:assert/strict';
import {prepareWhatsAppClassMessage} from '../server/portal/whatsappClassMessages.ts';
import {whatsAppNativeContent} from '../server/portal/whatsappDelivery.ts';
import {enrollmentDemandPrefill} from '../src/utils/enrollmentGuidance.ts';
import {whatsAppNoMatchPreference,whatsAppPreferenceReply} from '../src/utils/whatsappPreference.ts';
import {consultationOfferContractIssues} from '../src/utils/consultationPolicy.ts';
const id='00000000-0000-4000-8000-000000000001',conversation={id:'synthetic',source:{first:{source_type:'ad',ctwa_clid:'SYNTHETIC_ONLY'}}};
const criteria={level:'HSK 2',format:'small',days:[2],earliest:'08:00',latestEnd:'12:00',maximumTotal:1000000,earliestDate:'2027-01-01',latestDate:'2027-03-01'};
const result:any={reply:'This text must not promise a reminder.',language:'zh',enrollmentPreference:true,classIds:[],classCriteria:criteria,courseDecision:{purpose:'recommend',repeat:'none'},humanRequested:false,courseEnquiry:true,stopContact:false,evidenceMessageIds:['synthetic']};
const db={query:async()=>({rows:[{value:{enrollmentOrigin:'http://localhost:3000'}}]})};
const previousEnvironment=process.env.PORTAL_ENV;
before(()=>{process.env.PORTAL_ENV='dev';});after(()=>{if(previousEnvironment===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=previousEnvironment;});
test('no-match native button prefills exact stated criteria and keeps attribution without claiming a saved request',async()=>{
 for(const language of ['zh','en','id'] as const){
  const prepared=await prepareWhatsAppClassMessage(db,conversation,{...result,language},id,new Date(),{readClasses:async()=>[]});
  const interactive=whatsAppNativeContent({enrollmentOrigin:'http://localhost:3000'},{id,...prepared});assert.equal(interactive?.type,'cta_url');if(interactive?.type!=='cta_url')throw Error();
  const url=new URL(interactive.action.parameters.url),prefill=enrollmentDemandPrefill(url.searchParams,language);
  assert.equal(url.pathname,'/enrollment/interest');assert.equal(url.searchParams.get('enrollment_via'),'whatsapp');assert.ok(url.searchParams.get('wa_context')?.startsWith('c.'+id+'.'));
  assert.equal(prefill.level,'HSK 2');assert.equal(prefill.format,'small');assert.equal(prefill.period,'weekday-day');assert.ok(prefill.notes.includes('08:00')&&prefill.notes.includes('12:00'));assert.ok(prefill.notes.includes('1.000.000')&&prefill.notes.includes('2027-03-01'));
  assert.equal(prefill.phone,'');assert.deepEqual(prepared.data.enrollmentBrowseContext?.source,conversation.source);assert.ok(prepared.body.includes(result.reply));assert.ok([...prepared.body].length<=1024);assert.ok([...interactive.action.parameters.display_text].length<=20);
  assert.ok(!url.searchParams.has('email')&&!url.searchParams.has('phone'));
  const changed=new URL(url);changed.searchParams.set('level','1');
  assert.throws(()=>whatsAppNativeContent({enrollmentOrigin:'http://localhost:3000'},{id,...prepared,data:{...prepared.data,interactive:{...interactive,action:{...interactive.action,parameters:{...interactive.action.parameters,url:changed.href}}}}}),/interactive_invalid/);
 }
});
test('invalid or actually matching criteria cannot create a no-match request action',async()=>{
 assert.equal(whatsAppNoMatchPreference({...criteria,maximumTotal:-1},[]),undefined);assert.equal(whatsAppNoMatchPreference({...criteria,days:[9]},[]),undefined);
 const matching:any={id:'class',level:'HSK 2',format:'small',period:'weekday-evening',price:900000,availability:'available',firstLesson:'2027-01-12T09:00',timeZone:'Asia/Jakarta',minutes:45,weeklySchedule:{days:[2],start:'09:00',lessons:1}};
 assert.equal(whatsAppNoMatchPreference(criteria,[matching]),undefined);
 await assert.rejects(prepareWhatsAppClassMessage(db,conversation,result,id,new Date(),{readClasses:async()=>[matching]}),/preference_invalid/);
});
test('an unchanged offer is not repeated; an explicit current request can ask for it again',async()=>{
 const first=await prepareWhatsAppClassMessage(db,conversation,result,id,new Date(),{readClasses:async()=>[]});
 const options={readClasses:async()=>[],history:[{direction:'out',data:first.data}]};
 assert.equal((await prepareWhatsAppClassMessage(db,conversation,result,id,new Date(),options)).kind,'text');
 assert.equal((await prepareWhatsAppClassMessage(db,conversation,{...result,courseDecision:{purpose:'recommend',repeat:'requested',evidence:'再发一次'}},id,new Date(),{...options,currentText:'请再发一次'})).kind,'interactive');
 assert.deepEqual(consultationOfferContractIssues({...result,courseDecision:{purpose:'answer',repeat:'none'}},'whatsapp'),['course_decision_required']);
});
test('unsafe URL budget/date input is not adopted as a valid preference note',()=>{
 const prefill=enrollmentDemandPrefill(new URLSearchParams({level:'2',maximumTotal:'Infinity',earliestDate:'2027-02-30'}));assert.equal(prefill.notes,'');
 const action=whatsAppNoMatchPreference(criteria,[])!;assert.ok(whatsAppPreferenceReply(action,'zh').includes('自行提交'));assert.ok(!whatsAppPreferenceReply(action,'zh').includes('已登记'));
});
