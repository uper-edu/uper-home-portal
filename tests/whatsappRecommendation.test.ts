import test,{before,after} from 'node:test';import assert from 'node:assert/strict';
import {prepareWhatsAppClassMessage} from '../server/portal/whatsappClassMessages.ts';
import {sendWhatsApp} from '../server/portal/whatsappDelivery.ts';
import {emptyWhatsAppSettings} from '../src/utils/whatsapp.ts';
import {readWhatsAppEnrollmentBrowse} from '../src/utils/whatsappInteractive.ts';
import {readEnrollmentLevelFilter} from '../src/utils/enrollmentLevelFilter.ts';
const env=process.env.PORTAL_ENV;before(()=>{process.env.PORTAL_ENV='dev';});after(()=>{if(env===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=env;});
const id='00000000-0000-4000-8000-000000000001',messageId='00000000-0000-4000-8000-000000000010',clock=new Date('2026-12-07T20:00:00Z');
const settings={...emptyWhatsAppSettings(),enrollmentOrigin:'http://localhost:3000'};
const db={query:async()=>({rows:[{value:settings}]})};
const answer:any={reply:'你可以先浏览这些课程，再按需要选择。',language:'zh',classIds:[],courseDecision:{purpose:'recommend',repeat:'none'},courseEnquiry:true,humanRequested:false,stopContact:false,evidenceMessageIds:['in']};
test('level, format and time-slot combinations survive the actual sender; multiple levels use the existing catalogue format',async()=>{
 for(const browse of [{level:'1',period:'weekend'},{level:'1',format:'small',period:'weekend'},{level:'1',format:'standard',period:'weekday-evening'},{period:'mixed'},{levels:['1','2'],format:'small',period:'weekend'}])for(const language of ['zh','en','id']){
   const message=await prepareWhatsAppClassMessage(db,{source:{}},{...answer,language,enrollmentBrowse:browse},messageId,clock);
   let sent:any;const result=await sendWhatsApp(settings,{accessToken:'synthetic'},{waId:'628000001234'},{id:messageId,...message},async(_url,init)=>{sent=JSON.parse(String(init?.body));return Response.json({messages:[{id:'wamid.synthetic'}]});});
   assert.equal(result.state,'accepted');const params=new URL(sent.interactive.action.parameters.url).searchParams;
   assert.equal(params.get('period'),browse.period);assert.equal(params.get('format'),browse.format??null);
   assert.deepEqual(readEnrollmentLevelFilter(params),browse.level?[browse.level]:browse.levels??[]);assert.ok([...sent.interactive.action.parameters.display_text].length<=20);
 }
 for(const value of [{period:'weekday-day'},{levels:['1','5']},{level:'1',levels:['2']},{format:'invented'}])assert.equal(readWhatsAppEnrollmentBrowse(value),undefined);
});
test('ordinary follow-up has one answer and no new menu, while an explicit request can re-open the same catalogue',async()=>{
 const first=await prepareWhatsAppClassMessage(db,{source:{}},{...answer,enrollmentBrowse:{level:'1'}},messageId,clock);
 const history=[{direction:'out',data:first.data}];
 const ordinary=await prepareWhatsAppClassMessage(db,{source:{}},{...answer,enrollmentBrowse:{level:'1'},courseDecision:{purpose:'answer',repeat:'none'}},messageId,clock,{history,currentText:'每节课多久？'});
 assert.equal(ordinary.kind,'text');assert.equal(ordinary.body,answer.reply);
 const repeated=await prepareWhatsAppClassMessage(db,{source:{}},{...answer,enrollmentBrowse:{level:'1'},courseDecision:{purpose:'browse',repeat:'none'}},messageId,clock,{history});assert.equal(repeated.kind,'text');
 const requested=await prepareWhatsAppClassMessage(db,{source:{}},{...answer,enrollmentBrowse:{level:'1'},courseDecision:{purpose:'browse',repeat:'requested',evidence:'再发一次'}},messageId,clock,{history,currentText:'请再发一次'});assert.equal(requested.kind,'interactive');
});
test('server verifies exact weekday, latest end, whole-course budget and date instead of relying on the broad weekend label',async()=>{
 const row:any={id,level:'HSK 1',format:'small',period:'weekend',timeZone:'Asia/Jakarta',firstLesson:'2027-01-09T19:00',weeklySchedule:{days:[6,7],start:'19:00',lessons:1},schedule:'Sat, Sun 19:00',sessions:23,minutes:45,price:920000,availability:'available'};
 const prepare=(criteria:any)=>prepareWhatsAppClassMessage(db,{source:{}},{...answer,classIds:[id],classCriteria:criteria},messageId,clock,{readClasses:async()=>[row],createContext:async()=>`http://localhost:3000/enrollment/${id}?enrollment_via=whatsapp&wa_context=${'a'.repeat(43)}`});
 assert.equal((await prepare({level:'HSK 1',days:[6,7],earliest:'19:00',latestEnd:'20:00',maximumTotal:1000000})).kind,'interactive');
 for(const criteria of [{days:[7]},{days:[6,7],earliest:'20:00'},{days:[6,7],latestEnd:'19:30'},{maximumTotal:800000},{earliestDate:'2027-02-01'},{level:'HSK 2'}])assert.equal((await prepare(criteria)).kind,'text');
});
