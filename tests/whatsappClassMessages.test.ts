import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {prepareWhatsAppClassMessage,resolveWhatsAppClassSelection} from '../server/portal/whatsappClassMessages.ts';
import {sendWhatsApp} from '../server/portal/whatsappDelivery.ts';
import {attachWhatsAppEnrollment} from '../server/portal/whatsappEnrollment.ts';
import {emptyWhatsAppSettings} from '../src/utils/whatsapp.ts';
import {readWhatsAppInteractive,parseWhatsAppClassRowId,whatsAppClassRowId} from '../src/utils/whatsappInteractive.ts';
import {WhatsAppInteractiveMessage} from '../src/components/crm/WhatsAppInteractiveMessage.tsx';
import type {PublicEnrollmentClass} from '../src/utils/enrollmentCatalog.ts';
import type {WhatsAppConsultation} from '../server/portal/whatsappConsultation.ts';
const previousEnvironment=process.env.PORTAL_ENV;
before(()=>{process.env.PORTAL_ENV='dev';});after(()=>{if(previousEnvironment===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=previousEnvironment;});

const messageId='00000000-0000-4000-8000-000000000010',classA='00000000-0000-4000-8000-000000000001',classB='00000000-0000-4000-8000-000000000002';
const conversation={id:'synthetic-conversation',source:{first:{meta_campaign_id:'synthetic-campaign'},latest:{utm_source:'instagram'}}};
const clock=new Date('2026-12-07T18:00:00Z');
const classes:PublicEnrollmentClass[]=[classA,classB].map((id,index)=>({id,level:'HSK 1',format:index?'small':'standard',period:'weekend',firstLesson:'2027-01-09T19:00',timeZone:'Asia/Jakarta',schedule:'Sat, Sun 19:00–19:45 WIB',minutes:45,sessions:23,teacherType:'local',price:index?2760000:920000,standardPrice:index?3450000:1150000,classSize:{maximum:index?6:15},availability:'available',learningOutcomes:'',material:'',resources:'',teacher:''}));
const result=(ids:string[]=[classA,classB],language:'zh'|'en'|'id'='zh'):WhatsAppConsultation=>({reply:'这两个 HSK1 班都可考虑。标准班更经济，小班互动更多。',language,classIds:ids,courseEnquiry:true,humanRequested:false,stopContact:false,courseDecision:{purpose:'recommend',repeat:'none'},evidenceMessageIds:['synthetic-inbound']});
const readClasses=async()=>classes;

test('recommendation produces one native list, with distinguishable classes and no raw URLs or attribution tokens',async()=>{
  let contexts=0;
  const offer=await prepareWhatsAppClassMessage({},conversation,result(),messageId,clock,{readClasses,createContext:async()=>{contexts++;throw Error('No context before choice');}});
  assert.equal(offer.kind,'interactive');assert.equal(contexts,0);assert.equal(offer.data.interactive?.type,'list');
  const menu=offer.data.interactive!;assert.equal(menu.type,'list');if(menu.type!=='list')throw Error();
  assert.equal(menu.action.sections[0].rows.length,2);
  for(const [index,row] of menu.action.sections[0].rows.entries()){
    assert.ok(row.description.includes(index?'2.760.000':'920.000'));assert.ok(row.description.includes('HSK 1'));
    assert.ok(row.title.includes('2027-01-09'));assert.deepEqual(parseWhatsAppClassRowId(row.id),{messageId,classId:classes[index].id});
  }
  assert.equal(/https?:|wa_context/.test(JSON.stringify(offer)),false);
});

test('list selection resolves against this conversation, rechecks availability, and creates only the selected attributed CTA',async()=>{
  const offer=await prepareWhatsAppClassMessage({},conversation,result(),messageId,clock,{readClasses});let lookedUp=false;
  const db={query:async(sql:string,args:any[])=>{
    assert.ok(sql.includes("direction='out' AND kind='interactive'"));assert.equal(args[1],messageId);assert.equal(args[2],conversation.id);lookedUp=true;
    return {rows:[{id:messageId,provider_id:'wamid.synthetic-offer',state:'delivered',data:offer.data}]};
  }};
  const inbound={id:'synthetic-choice',data:{interactive:{type:'list_reply',list_reply:{id:whatsAppClassRowId(messageId,classB),title:'Untrusted title'}},replyTo:'wamid.synthetic-offer'}};
  const selected=await resolveWhatsAppClassSelection(db,conversation,inbound,readClasses);assert.ok(lookedUp);assert.deepEqual(selected?.classIds,[classB]);
  assert.ok(selected?.reply.includes('2.760.000'));assert.equal(selected?.reply.includes('Untrusted'),false);
  let created=0;
  const cta=await prepareWhatsAppClassMessage({},conversation,selected!,'next-message',clock,{readClasses,createContext:async(_db,thread,classId)=>{
    created++;assert.deepEqual(thread.source,conversation.source);assert.equal(classId,classB);
    return 'http://localhost:3000/enrollment/'+classId+'?enrollment_via=whatsapp&wa_context='+'a'.repeat(43);
  }});
  assert.equal(created,1);assert.equal(cta.data.interactive?.type,'cta_url');assert.equal(cta.data.selectedClassId,classB);assert.equal(cta.body.includes('http'),false);
  let payload:any;
  const outcome=await sendWhatsApp({...emptyWhatsAppSettings(),phoneNumberId:'synthetic',enrollmentOrigin:'http://localhost:3000'},
    {accessToken:'synthetic-only'},{waId:'628000001234'},{id:'synthetic-cta',...cta},async(_url,init)=>{payload=JSON.parse(String(init?.body));return Response.json({messages:[{id:'wamid.synthetic-cta'}]});});
  assert.equal(outcome.state,'accepted');assert.equal(payload.type,'interactive');assert.equal(payload.text,undefined);
  assert.equal(payload.interactive.action.parameters.display_text,'查看班次并报名');
  const url=new URL(payload.interactive.action.parameters.url);assert.equal(url.pathname,'/enrollment/'+classB);assert.equal(url.searchParams.get('enrollment_via'),'whatsapp');assert.equal(url.searchParams.get('wa_context'),'a'.repeat(43));
});

test('forged, cross-conversation, mismatched reply context and unsent menu selections never grant a class link',async()=>{
  const offer=await prepareWhatsAppClassMessage({},conversation,result(),messageId,clock,{readClasses});
  const base={id:'synthetic-choice',data:{interactive:{type:'list_reply',list_reply:{id:whatsAppClassRowId(messageId,classA)}},replyTo:'wamid.offer'}};
  const cases=[undefined,{state:'pending',provider_id:'wamid.offer',data:offer.data},{state:'read',provider_id:'wamid.different',data:offer.data},
    {state:'read',provider_id:'wamid.offer',data:{...offer.data,classChoices:[]}}];
  for(const row of cases){
    let reads=0;const selected=await resolveWhatsAppClassSelection({query:async()=>({rows:row?[row]:[]})},conversation,base,async()=>{reads++;return classes;});
    assert.deepEqual(selected?.classIds,[]);assert.equal(reads,0);
  }
  assert.deepEqual((await resolveWhatsAppClassSelection({},conversation,{id:'bad',data:{interactive:{type:'list_reply',list_reply:{id:'uper-class:bad'}}}},readClasses))?.classIds,[]);
  assert.equal(await resolveWhatsAppClassSelection({},conversation,{id:'text',data:{}},readClasses),null);
});

test('closed or full options receive an availability explanation instead of an enrollment link',async()=>{
  const offer=await prepareWhatsAppClassMessage({},conversation,result(),messageId,clock,{readClasses});
  for(const current of [[],classes.map(c=>({...c,availability:'full' as const}))]){
    const selection=await resolveWhatsAppClassSelection({query:async()=>({rows:[{state:'read',data:offer.data}]})},conversation,
      {id:'choice',data:{interactive:{type:'list_reply',list_reply:{id:whatsAppClassRowId(messageId,classA)}}}},async()=>current);
    assert.deepEqual(selection?.classIds,[]);assert.ok(selection?.reply.includes('无法报名'));
    const prepared=await prepareWhatsAppClassMessage({},conversation,result(),messageId,clock,{readClasses:async()=>current});
    assert.equal(prepared.kind,'text');assert.equal(prepared.data.interactive,undefined);
  }
});

test('all supported labels, long schedules and ten choices fit Meta limits; no course intent keeps plain text',async()=>{
  const ten=Array.from({length:10},(_,n)=>({...classes[n%2],id:'00000000-0000-4000-8000-'+String(n+1).padStart(12,'0'),schedule:'Very long schedule '.repeat(20)}));
  for(const language of ['zh','en','id'] as const){
    const offer=await prepareWhatsAppClassMessage({},conversation,result(ten.map(c=>c.id),language),messageId,clock,{readClasses:async()=>ten});
    assert.ok(readWhatsAppInteractive(offer.data.interactive));
    const cta=await prepareWhatsAppClassMessage({},conversation,result([classA],language),messageId,clock,{readClasses,createContext:async()=>`https://uperedu.com/enrollment/${classA}?enrollment_via=whatsapp&wa_context=${'x'.repeat(43)}`});
    assert.ok(readWhatsAppInteractive(cta.data.interactive));
  }
  const plain=await prepareWhatsAppClassMessage({},conversation,{...result([]),reply:'请告诉我你方便的上课时间。'},messageId,clock,{readClasses:async()=>{throw Error('Must not look up classes');}});
  assert.equal(plain.kind,'text');assert.equal(plain.body,'请告诉我你方便的上课时间。');
});

test('invalid native payloads fail before network; ambiguous send stays unknown and does not retry',async()=>{
  const offer=await prepareWhatsAppClassMessage({},conversation,result(),messageId,clock,{readClasses});let calls=0;
  const settings={...emptyWhatsAppSettings(),enrollmentOrigin:'http://localhost:3000'};
  const run=(message:any,request:typeof fetch)=>sendWhatsApp(settings,{accessToken:'synthetic'},{waId:'628000001234'},message,request);
  for(const message of [{...offer,kind:'text'},{...offer,body:'Different body'},{...offer,data:{interactive:{type:'list'}}}]){
    assert.equal((await run(message,async()=>{calls++;throw Error('Must not send');})).reason,'interactive_payload_invalid');
  }
  assert.equal(calls,0);
  const unknown=await run({id:messageId,...offer},async()=>{calls++;throw Error('Synthetic network loss');});
  assert.equal(unknown.state,'unknown');assert.equal(unknown.retryable,undefined);assert.equal(calls,1);
});

test('CRM shows the exact offered options and CTA label without displaying a raw tracking URL',async()=>{
  const menu=await prepareWhatsAppClassMessage({},conversation,result(),messageId,clock,{readClasses});
  const html=renderToStaticMarkup(createElement(WhatsAppInteractiveMessage,{value:menu.data.interactive}));
  assert.ok(html.includes('<details'));assert.ok(html.includes('选择班次'));assert.ok(html.includes('920.000'));assert.equal(html.includes('<button'),false);
  const url=`https://uperedu.com/enrollment/${classA}?enrollment_via=whatsapp&wa_context=${'a'.repeat(43)}`;
  const cta=await prepareWhatsAppClassMessage({},conversation,result([classA]),messageId,clock,{readClasses,createContext:async()=>url});
  const link=renderToStaticMarkup(createElement(WhatsAppInteractiveMessage,{value:cta.data.interactive}));
  assert.ok(link.includes('查看班次并报名'));assert.ok(link.includes('target="_blank"'));assert.ok(link.includes('rel="noopener noreferrer"'));assert.equal(link.includes('>https://'),false);
  assert.equal(renderToStaticMarkup(createElement(WhatsAppInteractiveMessage,{value:{type:'cta_url',body:{text:'x'},action:{name:'cta_url',parameters:{display_text:'x',url:'javascript:alert(1)'}}}})),'');
});

test('browsing all classes, HSK1 or HSK1 small groups gives a direct attributed catalogue button without forcing a class choice',async()=>{
  for(const language of ['zh','en','id'] as const)for(const browse of [{},{level:'1' as const},{level:'1' as const,format:'small' as const},{format:'standard' as const}]){
    const reply={...result([],language),reply:'可以，打开课程列表后，你可以自由筛选和比较。',enrollmentBrowse:browse};
    const prepared=await prepareWhatsAppClassMessage({query:async()=>({rows:[{value:{enrollmentOrigin:'http://localhost:3000'}}]})},conversation,reply,messageId,clock,{readClasses:async()=>{throw Error('No class selection required');}});
    const action=prepared.data.interactive!;assert.equal(action.type,'cta_url');if(action.type!=='cta_url')throw Error();
    const url=new URL(action.action.parameters.url);assert.equal(url.pathname,'/enrollment');assert.equal(url.searchParams.get('level'),browse.level??null);assert.equal(url.searchParams.get('format'),browse.format??null);
    assert.equal(url.searchParams.get('lang'),language);assert.deepEqual(prepared.data.enrollmentBrowseContext?.source,conversation.source);assert.equal(prepared.body.includes('http'),false);
    let sent:any;const outcome=await sendWhatsApp({...emptyWhatsAppSettings(),enrollmentOrigin:'http://localhost:3000'},{accessToken:'synthetic'},{waId:'628000001234'},{id:messageId,...prepared},async(_input,init)=>{sent=JSON.parse(String(init?.body));return Response.json({messages:[{id:'wamid.synthetic'}]});});
    assert.equal(outcome.state,'accepted');assert.equal(sent.type,'interactive');assert.equal(sent.interactive.action.parameters.url,action.action.parameters.url);
  }
});

test('catalogue attribution uses the outbound message and preserves source when a visitor changes filters before ordering',async(t)=>{
  t.mock.timers.enable({apis:['Date'],now:clock.getTime()+60_000});
  const prepared=await prepareWhatsAppClassMessage({query:async()=>({rows:[{value:{enrollmentOrigin:'https://uperedu.com'}}]})},conversation,{...result([]),enrollmentBrowse:{level:'1',format:'small'}},messageId,clock);
  const action=prepared.data.interactive!;if(action.type!=='cta_url')throw Error();const token=new URL(action.action.parameters.url).searchParams.get('wa_context');
  let links=0;let data=prepared.data,state='read';
  const db={query:async(sql:string,args:any[])=>{
    if(sql.includes('FROM whatsapp_messages')){assert.equal(args[1],messageId);return {rows:[{conversation_id:conversation.id,state,data}]};}
    if(sql.includes('SELECT class_id FROM enrollment_orders'))return {rows:[{class_id:classA}]};
    if(sql.includes('FROM enrollment_customer_records'))return {rows:[{lead_id:'synthetic-lead'}]};
    assert.ok(sql.startsWith('INSERT INTO whatsapp_enrollment_links'));links++;assert.equal(args[3],conversation.id);assert.equal(args[4],classA);assert.deepEqual(args[6],conversation.source);return {rows:[]};
  }};
  await attachWhatsAppEnrollment(db,token,'order','synthetic-order');assert.equal(links,1);
  state='pending';await attachWhatsAppEnrollment(db,token,'order','synthetic-order');assert.equal(links,1);
  state='read';data={...prepared.data,enrollmentBrowseContext:{...prepared.data.enrollmentBrowseContext!,expiresAt:'2000-01-01T00:00:00Z'}};await attachWhatsAppEnrollment(db,token,'order','synthetic-order');assert.equal(links,1);
  data=prepared.data;await attachWhatsAppEnrollment(db,token!.slice(0,-1)+(token!.endsWith('x')?'y':'x'),'order','synthetic-order');assert.equal(links,1);
  await attachWhatsAppEnrollment(db,token,'refund','synthetic-record');assert.equal(links,1);
  t.mock.timers.setTime(clock.getTime()+7*86_400_000-1);
  await attachWhatsAppEnrollment(db,token,'order','synthetic-order');assert.equal(links,2);
  t.mock.timers.setTime(clock.getTime()+7*86_400_000);
  await attachWhatsAppEnrollment(db,token,'order','synthetic-order');assert.equal(links,2);
});

test('assessment button uses the existing browser workspace, carries source and rejects changed destinations',async()=>{
 const {whatsAppNativeContent}=await import('../server/portal/whatsappDelivery.ts');
 const db={query:async()=>({rows:[]})};
 for(const language of ['zh','en','id'] as const){
  const out=await prepareWhatsAppClassMessage(db,conversation,{...result([],language),reply:'Open the existing free placement assessment.',workspaceEntry:{action:'assessment',language}},messageId,clock);
  assert.equal(out.kind,'interactive');assert.equal(out.data.interactive?.type,'cta_url');
  if(out.data.interactive?.type!=='cta_url')throw Error('Expected assessment CTA');
  const url=new URL(out.data.interactive.action.parameters.url);assert.equal(url.pathname,'/chat/session');assert.equal(url.searchParams.get('workspace'),'assessment');assert.equal(url.searchParams.get('lang'),language);assert.equal(url.searchParams.get('enrollment_via'),'whatsapp');assert.ok(url.searchParams.get('wa_context'));assert.ok(!url.searchParams.has('phone')&&!url.searchParams.has('email')&&!url.searchParams.has('assessmentId'));
  assert.deepEqual(out.data.enrollmentBrowseContext?.source,conversation.source);
  const message={...out,id:messageId};assert.ok(whatsAppNativeContent({enrollmentOrigin:url.origin},message));
  const tampered=structuredClone(message);if(tampered.data.interactive?.type==='cta_url')tampered.data.interactive.action.parameters.url+='&order=another-person';
  assert.throws(()=>whatsAppNativeContent({enrollmentOrigin:url.origin},tampered),/whatsapp_interactive_invalid/);
 }
});
