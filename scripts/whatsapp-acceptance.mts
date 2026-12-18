/** Explicitly authorized disposable-fixture acceptance. No default DB, credentials or external traffic. */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readPrivateFile} from '../server/privateFile.mjs';
const root=process.argv[2];
if(!root||!path.isAbsolute(root))throw Error('Supply the approved private fixture directory');
const env=JSON.parse(readPrivateFile(path.join(root,'env.json')).toString());
if(env.PORTAL_DEPLOYMENT!=='local-acceptance'||env.PORTAL_ENV!=='test'||env.PORT!=='5001'||
  !/^uper_trial_whatsapp_acceptance_\d{14}$/.test(new URL(env.MYSQL_TRIAL_URL).pathname.slice(1)))
  throw Error('Only the approved isolated WhatsApp local5001 fixture is allowed');
// Preserve OS runtime paths only. Never inherit real provider credentials or export endpoints.
const osEnvironment=new Set(['PATH','HOME','USERPROFILE','SystemRoot','WINDIR','TEMP','TMP','TMPDIR','LANG','LC_ALL','TZ','NODE_PATH']);
for(const key of Object.keys(process.env))if(!osEnvironment.has(key))delete process.env[key];
Object.assign(process.env,env);
// A missing injected mock must fail closed. These tests never need a real Meta/AI/mail request.
globalThis.fetch=async()=>{throw Error('External requests blocked by WhatsApp acceptance');};
const {pool,tx}=await import('../server/portal/store.ts');
const {receiveWhatsApp}=await import('../server/portal/whatsappWebhook.ts');
const {emptyWhatsAppSettings,customerWindow}=await import('../src/utils/whatsapp.ts');
const {saveWhatsAppSettings,waCredentialTarget,readWhatsAppSettings}=await import('../server/portal/whatsappSettings.ts');
const {whatsappAction,whatsappReply}=await import('../server/portal/whatsappConversations.ts');
const {processWhatsApp}=await import('../server/portal/whatsappWorker.ts');
const {dispatchWhatsApp}=await import('../server/portal/whatsappDelivery.ts');
const {dispatchWhatsAppConversions,queueWhatsAppLead}=await import('../server/portal/whatsappConversions.ts');
const {credentialSlot,makeCredentialVersion,credentialState,storeCredentialState}=await import('../server/portal/integrationCredentials.ts');
const {queueMetaEvent,openMetaData}=await import('../server/portal/metaConversions.ts');
const fixture=JSON.parse(readPrivateFile(path.join(root,'fixture.json')).toString());
const expected=path.resolve(root,'mysql-data');
const native=await import('mysql2/promise');
const connection=await native.createConnection(JSON.parse(readPrivateFile(path.join(root,'client.json')).toString()));
const [[guard]]=await connection.query('SELECT DATABASE() AS db,@@datadir AS dir,@@socket AS socket,@@skip_networking AS disabled') as any;
assert.equal(guard.db,fixture.database);assert.equal(path.resolve(guard.dir),expected);assert.equal(guard.socket,fixture.socket);assert.equal(guard.disabled,1);
await connection.end();
const results:{name:string;passed:boolean}[]=[];
const test=async(name:string,work:()=>Promise<void>)=>{await work();results.push({name,passed:true});console.log('PASS '+name);};
const actor=(id:string)=>({id,active:true,roles:['sales'],permissions:['crm.read','crm.followup','crm.claim','crm.own'],teams:['sales'],scope:'all' as const});
const count=async(table:string)=>(await pool.query('SELECT COUNT(*) AS n FROM '+table)).rows[0].n;
const payload=(id:string,sender='ID.synthetic-'+id,time=Date.now())=>({object:'whatsapp_business_account',entry:[{id:'456',changes:[{field:'messages',value:{
  metadata:{phone_number_id:'789'},contacts:[{user_id:sender,profile:{name:'TEST WhatsApp learner'}}],
  messages:[{id:'wamid.synthetic-'+id,from_user_id:sender,timestamp:String(Math.floor(time/1000)),type:'text',text:{body:'I would like an HSK 1 weekend course.'},
    referral:{source_type:'ad',source_id:'987654321',ctwa_clid:'SYNTHETIC_CLICK_'+id}}],
}}]}]});
// Synthetic customers ask for a course, with no opt-out or new follow-up permission.
const contactReview=async()=>({stop:'none' as const,service:false,followup:'none' as const,evidence:[]});
async function reviewBeforeReply(conversationId:string){
  const review=await processWhatsApp({transaction:work=>tx(work),conversationId,contactReview});
  assert.equal(review?.state,'contact_reviewed');
}
let main:any;
try{
  await test('connection settings default to simulation; no real credentials copied',async()=>{
    await pool.query("UPDATE whatsapp_jobs SET state='done' WHERE state IN ('pending','processing')");
    await pool.query("UPDATE whatsapp_messages SET state='cancelled' WHERE state='pending'");
    await pool.query("UPDATE meta_conversion_events SET state='cancelled' WHERE state='pending'");
    const existing=await readWhatsAppSettings(pool);
    const settings=await tx(db=>saveWhatsAppSettings(db,{...emptyWhatsAppSettings(),revision:existing.revision,businessId:'123',appId:'321',wabaId:'456',phoneNumberId:'789',messagingDatasetId:'1234567891',enrollmentOrigin:'http://localhost:5001',messagingTestCode:'TEST_SYNTHETIC'},'synthetic-fixture'));
    assert.equal(settings.mode,'simulation');
    await tx(async db=>{
      const slot=credentialSlot('whatsapp','default'),state=await credentialState(db,slot,true);
      await storeCredentialState(db,slot,{...state,managed:true,active:makeCredentialVersion(slot,waCredentialTarget(settings),{accessToken:'synthetic-token-not-real-000000',appSecret:'synthetic-app-secret-0000',verifyToken:'synthetic-verify-token-0000'})});
    });
  });
  await test('concurrent duplicate inbound messages create one customer and conversation',async()=>{
    const p=payload(randomUUID()),before=Number(await count('portal_leads'));
    await Promise.all([tx(db=>receiveWhatsApp(db,p)),tx(db=>receiveWhatsApp(db,p))]);
    assert.equal(Number(await count('portal_leads')),before+1);
    main=(await pool.query('SELECT * FROM whatsapp_conversations ORDER BY updated_at DESC LIMIT 1')).rows[0];
    const rows=(await pool.query("SELECT * FROM whatsapp_messages WHERE conversation_id=:p1 AND direction='in'",[main.id])).rows;
    assert.equal(rows.length,1);
  });
  await test('wrong account rolls back without a customer',async()=>{
    const before=await count('portal_leads'),p=payload(randomUUID());p.entry[0].id='999';
    await assert.rejects(tx(db=>receiveWhatsApp(db,p)),/waba_mismatch/);assert.equal(await count('portal_leads'),before);
  });
  await test('competing employees cannot both take over or send',async()=>{
    const outcomes=await Promise.allSettled(['agent-a','agent-b'].map(id=>tx(db=>whatsappAction(db,actor(id),main.id,{requestId:randomUUID(),revision:main.revision,action:'claim'}))));
    assert.equal(outcomes.filter(o=>o.status==='fulfilled').length,1);
    main=(await pool.query('SELECT * FROM whatsapp_conversations WHERE id=:p1',[main.id])).rows[0];
    await assert.rejects(tx(db=>whatsappReply(db,actor(main.owner_id==='agent-a'?'agent-b':'agent-a'),main.id,{requestId:randomUUID(),revision:main.revision,text:'Not allowed'})),/claim_required/);
  });
  await test('human send is idempotent and simulation does not call the provider',async()=>{
    const input={requestId:randomUUID(),revision:main.revision,text:'TEST human reply'};
    await assert.rejects(tx(db=>whatsappReply(db,actor(main.owner_id),main.id,{...input,requestId:randomUUID()})),/contact_review_required/);
    await reviewBeforeReply(main.id);
    const a=await tx(db=>whatsappReply(db,actor(main.owner_id),main.id,input));
    const b=await tx(db=>whatsappReply(db,actor(main.owner_id),main.id,input));
    assert.equal(a.messageId,b.messageId);
    const delivered=await dispatchWhatsApp({transaction:work=>tx(work),request:async()=>{throw Error('Must not call provider');}});
    assert.equal(delivered?.state,'simulated');
  });
  await test('internal note never enters the outbound queue',async()=>{
    const before=(await pool.query("SELECT COUNT(*) AS n FROM whatsapp_messages WHERE direction='out'")).rows[0].n;
    await tx(db=>whatsappReply(db,actor(main.owner_id),main.id,{requestId:randomUUID(),revision:main.revision,text:'TEST private sales note',kind:'note'}));
    assert.equal((await pool.query("SELECT COUNT(*) AS n FROM whatsapp_messages WHERE direction='out'")).rows[0].n,before);
  });
  await test('delayed first message cannot reopen the 24-hour service window',async()=>{
    const p=payload(randomUUID(),undefined,Date.now()-2*86400000);
    await tx(db=>receiveWhatsApp(db,p));
    const row=(await pool.query('SELECT c.* FROM whatsapp_conversations c JOIN whatsapp_messages m ON m.conversation_id=c.id WHERE m.provider_id=:p1',[p.entry[0].changes[0].value.messages[0].id])).rows[0];
    assert.equal(customerWindow(row.last_inbound_at),false);
  });
  await test('AI completion is cancelled if a human takes over during generation',async()=>{
    // Drain existing human/expired work deterministically without making model calls.
    await pool.query("UPDATE whatsapp_jobs SET state='done'");
    const p=payload(randomUUID());await tx(db=>receiveWhatsApp(db,p));
    const row=(await pool.query('SELECT * FROM whatsapp_conversations ORDER BY updated_at DESC LIMIT 1')).rows[0];
    let release!:(value:any)=>void,entered!:(value?:unknown)=>void;
    const ready=new Promise(r=>entered=r),waiting=new Promise<any>(r=>release=r);
    const processing=processWhatsApp({transaction:work=>tx(work),contactReview,consult:async()=>{entered();return waiting;}});
    await ready;
    await tx(db=>whatsappAction(db,actor('agent-a'),row.id,{requestId:randomUUID(),revision:row.revision,action:'claim'}));
    release({reply:'TEST stale AI answer',humanRequested:false,courseEnquiry:false,stopContact:false,classIds:[],evidenceMessageIds:[]});
    assert.equal((await processing)?.state,'superseded');
    assert.equal(Number((await pool.query("SELECT COUNT(*) AS n FROM whatsapp_messages WHERE conversation_id=:p1 AND direction='out'",[row.id])).rows[0].n),0);
  });
  await test('configuration changes serialize with inbound, AI finalization and delivery claims',async()=>{
    await pool.query("UPDATE whatsapp_jobs SET state='done' WHERE state IN ('pending','processing')");
    for(let round=0;round<6;round++){
      const inbound=payload(randomUUID());await tx(db=>receiveWhatsApp(db,inbound));
      const outcomes=await Promise.allSettled([
        tx(async db=>{const current=await readWhatsAppSettings(db,true);await saveWhatsAppSettings(db,{...current,mode:round%2?'simulation':'test',testRecipients:[inbound.entry[0].changes[0].value.messages[0].from_user_id]},'synthetic-fixture');}),
        processWhatsApp({transaction:work=>tx(work),contactReview,consult:async()=>({reply:'TEST concurrent finalization',humanRequested:false,courseEnquiry:true,stopContact:false,classIds:[],evidenceMessageIds:[]})}),
        dispatchWhatsApp({transaction:work=>tx(work),request:async()=>{throw Error('No provider while configuration changes');}}),
      ]);
      for(const outcome of outcomes)if(outcome.status==='rejected')throw outcome.reason;
    }
    await tx(async db=>{const current=await readWhatsAppSettings(db,true);await saveWhatsAppSettings(db,{...current,mode:'simulation'},'synthetic-fixture');});
  });
  await test('qualified messaging lead is encrypted, channel-correct and deduplicates website Lead',async()=>{
    await tx(db=>queueWhatsAppLead(db,main.lead_id,main));
    const row=(await pool.query("SELECT * FROM meta_conversion_events WHERE event_name='LeadSubmitted' AND business_key=:p1",['lead:'+main.lead_id])).rows[0];
    assert.ok(row);const body=JSON.parse(openMetaData('test',row.id,row.payload).event);
    assert.equal(body.action_source,'business_messaging');assert.equal(body.messaging_channel,'whatsapp');
    assert.equal(body.user_data.client_ip_address,undefined);assert.equal(body.user_data.fbc,undefined);
    await tx(db=>queueMetaEvent(db,'Lead','lead:'+main.lead_id,null));
    assert.equal(Number((await pool.query('SELECT COUNT(*) AS n FROM meta_conversion_events WHERE business_key=:p1',['lead:'+main.lead_id])).rows[0].n),1);
    const outcome=await dispatchWhatsAppConversions({transaction:work=>tx(work),request:async()=>{throw Error('No provider in simulation');}});
    assert.equal(outcome?.state,'simulated');
  });
  await test('database rollback leaves no orphan customer, message or job',async()=>{
    const before=await Promise.all(['portal_leads','whatsapp_messages','whatsapp_jobs'].map(count));
    await assert.rejects(tx(async db=>{await receiveWhatsApp(db,payload(randomUUID()));throw Error('Synthetic rollback');}),/Synthetic rollback/);
    assert.deepEqual(await Promise.all(['portal_leads','whatsapp_messages','whatsapp_jobs'].map(count)),before);
  });

  await test('permission filtering happens before pagination and metrics',async()=>{
    const {listWhatsAppConversations}=await import('../server/portal/whatsappRoutes.ts');
    const denied={...actor('not-sales'),permissions:[],scope:'own' as const,grants:[]};
    const list=await listWhatsAppConversations(pool,denied);
    assert.equal(list.total,0);assert.equal(list.metrics.orders,0);assert.equal(list.metrics.contacts,0);
    const permitted=await listWhatsAppConversations(pool,actor('agent-a'));
    assert.ok(permitted.total>0);assert.equal(permitted.items.length,Math.min(50,permitted.total));
    assert.equal(typeof permitted.metrics.aiTokens,'number');
  });
  await test('same BSUID reuses contact; a different BSUID never inherits a shared phone identity',async()=>{
    const phone='628000'+String(Date.now()).slice(-8),first=payload(randomUUID());
    const value=first.entry[0].changes[0].value as any;value.messages[0].from=phone;value.contacts[0].wa_id=phone;
    const before=Number(await count('portal_leads'));await tx(db=>receiveWhatsApp(db,first));
    const again=structuredClone(first);again.entry[0].changes[0].value.messages[0].id='wamid.again-'+randomUUID();
    await tx(db=>receiveWhatsApp(db,again));assert.equal(Number(await count('portal_leads')),before+1);
    const other=payload(randomUUID());const otherValue=other.entry[0].changes[0].value as any;otherValue.messages[0].from=phone;otherValue.contacts[0].wa_id=phone;
    await tx(db=>receiveWhatsApp(db,other));assert.equal(Number(await count('portal_leads')),before+2);
  });
  await test('a forwarded source code is attribution evidence, not identity proof',async()=>{
    const {createWhatsAppEntry,resolveWhatsAppEntry}=await import('../server/portal/whatsappEntry.ts');
    await tx(async db=>{
      const settings=await readWhatsAppSettings(db);await saveWhatsAppSettings(db,{...settings,displayNumber:'628000001234'},'synthetic-fixture');
      const href=await createWhatsAppEntry(db,new URLSearchParams('utm_source=google&gclid=SYNTHETIC_CLICK'),randomUUID());
      const text=new URL(href).searchParams.get('text')!;
      const first=await resolveWhatsAppEntry(db,text,'ID.synthetic-first','789');assert.equal(first.parameters.utm_source,'google');assert.ok(first.clicks);
      const other=await resolveWhatsAppEntry(db,text,'ID.synthetic-other','789');assert.equal(other.status,'conflict');assert.equal(other.parameters,undefined);
    });
  });
  await test('complete template sync replaces stale availability; partial sync rolls back',async()=>{
    const {syncWhatsAppTemplates}=await import('../server/portal/whatsappTemplates.ts');
    await pool.query("INSERT INTO whatsapp_templates(environment,name,language,status,category,data,updated_at) VALUES('test','synthetic_old','en','APPROVED','UTILITY',:p1,UTC_TIMESTAMP(6)) ON DUPLICATE KEY UPDATE status='APPROVED'",[{components:[{type:'BODY',text:'Old'}]}]);
    await assert.rejects(tx(db=>syncWhatsAppTemplates(db,'synthetic-fixture',async()=>new Response(JSON.stringify({data:[],paging:{next:'https://untrusted.invalid'}})))),/snapshot_incomplete/);
    assert.equal((await pool.query("SELECT status FROM whatsapp_templates WHERE name='synthetic_old'")).rows[0].status,'APPROVED');
    await tx(db=>syncWhatsAppTemplates(db,'synthetic-fixture',async()=>new Response(JSON.stringify({data:[{name:'synthetic_help',language:'en',status:'APPROVED',category:'UTILITY',components:[{type:'BODY',text:'Hello {{1}}'}]}]}))));
    assert.equal((await pool.query("SELECT status FROM whatsapp_templates WHERE name='synthetic_old'")).rows[0].status,'UNAVAILABLE');
  });
  await test('expired service window rejects free text and templates without explicit permission',async()=>{
    const p=payload(randomUUID(),undefined,Date.now()-2*86400000);await tx(db=>receiveWhatsApp(db,p));
    const row=(await pool.query('SELECT * FROM whatsapp_conversations ORDER BY updated_at DESC LIMIT 1')).rows[0];
    const claimed=await tx(db=>whatsappAction(db,actor('agent-a'),row.id,{requestId:randomUUID(),revision:row.revision,action:'claim'}));
    const input={requestId:randomUUID(),revision:claimed.revision,text:'TEST'};
    await reviewBeforeReply(row.id);
    await assert.rejects(tx(db=>whatsappReply(db,actor('agent-a'),row.id,input)),/template_required/);
    await assert.rejects(tx(db=>whatsappReply(db,actor('agent-a'),row.id,{...input,requestId:randomUUID(),template:{name:'synthetic_help',language:'en',purpose:'answer',parameters:['TEST']}})),/customer_request_required/);
  });
  await test('unknown delivery is never replayed and a delayed receipt can reconcile it',async()=>{
    await pool.query("UPDATE whatsapp_jobs SET state='done'");await pool.query("UPDATE whatsapp_messages SET state='cancelled' WHERE state='pending'");
    const p=payload(randomUUID());const sender=p.entry[0].changes[0].value.messages[0].from_user_id;
    await tx(async db=>{const settings=await readWhatsAppSettings(db);await saveWhatsAppSettings(db,{...settings,mode:'test',testRecipients:[sender]},'synthetic-fixture');});
    await tx(db=>receiveWhatsApp(db,p));
    const row=(await pool.query('SELECT * FROM whatsapp_conversations ORDER BY updated_at DESC LIMIT 1')).rows[0];
    const current=(await pool.query('SELECT revision FROM whatsapp_conversations WHERE id=:p1',[row.id])).rows[0];
    const claimed=await tx(db=>whatsappAction(db,actor('agent-a'),row.id,{requestId:randomUUID(),revision:current.revision,action:'claim'}));
    await reviewBeforeReply(row.id);
    const message=await tx(db=>whatsappReply(db,actor('agent-a'),row.id,{requestId:randomUUID(),revision:claimed.revision,text:'TEST mock timeout'}));
    let calls=0;const request:typeof fetch=async()=>{calls++;throw Error('Synthetic network loss');};
    assert.equal((await dispatchWhatsApp({transaction:work=>tx(work),request}))?.state,'unknown');
    await dispatchWhatsApp({transaction:work=>tx(work),request});assert.equal(calls,1);
    const receipt=structuredClone(p) as any;receipt.entry[0].changes[0].value.messages=[];
    const statuses=receipt.entry[0].changes[0].value;
    statuses.statuses=[{id:'wamid.mock-receipt-'+message.messageId,biz_opaque_callback_data:message.messageId,status:'read',timestamp:String(Math.floor(Date.now()/1000))}];
    await tx(db=>receiveWhatsApp(db,receipt));statuses.statuses[0].status='sent';await tx(db=>receiveWhatsApp(db,receipt));
    assert.equal((await pool.query('SELECT state FROM whatsapp_messages WHERE id=:p1',[message.messageId])).rows[0].state,'read');
    await tx(async db=>{const settings=await readWhatsAppSettings(db);await saveWhatsAppSettings(db,{...settings,mode:'simulation'},'synthetic-fixture');});
  });

  await test('enrollment source binds only its actual class and never grants another customer access',async()=>{
    const {attachWhatsAppEnrollment,waContextHash}=await import('../server/portal/whatsappEnrollment.ts');
    const {whatsAppEnrollmentLinks}=await import('../server/portal/whatsappMetrics.ts');
    const token=Buffer.from(randomUUID()+randomUUID()).toString('base64url').slice(0,43),order=randomUUID(),person=randomUUID();
    await tx(async db=>{
      await db.query('INSERT INTO portal_leads(id,profile) VALUES(:p1,:p2)',[person,{id:person,owner:'different-agent',team:'private',fullName:'TEST separate person'}]);
      await db.query("INSERT INTO enrollment_orders(id,class_id,email,request_id,fingerprint,state,price,payment_due_at,created_at,data) VALUES(:p1,'synthetic-class-b','synthetic@example.invalid',:p2,:p3,'awaiting_payment',100000,UTC_TIMESTAMP(6),UTC_TIMESTAMP(6),:p4)",[order,randomUUID(),'a'.repeat(64),{}]);
      await db.query("INSERT INTO enrollment_customer_records(kind,record_id,lead_id,created_at) VALUES('order',:p1,:p2,UTC_TIMESTAMP(6))",[order,person]);
      await db.query("INSERT INTO whatsapp_enrollment_contexts(environment,id,token_hash,conversation_id,class_id,source,expires_at,created_at) VALUES('test',:p1,:p2,:p3,'synthetic-class-a',:p4,TIMESTAMPADD(DAY,7,UTC_TIMESTAMP(6)),UTC_TIMESTAMP(6))",[randomUUID(),waContextHash(token),main.id,{}]);
      await attachWhatsAppEnrollment(db,token,'order',order);
      const links=(await db.query('SELECT class_id,conversation_id FROM whatsapp_enrollment_links WHERE record_id=:p1',[order])).rows;
      assert.deepEqual(links,[{class_id:'synthetic-class-b',conversation_id:main.id}]);
      const {recordEnrollmentAttribution}=await import('../server/portal/enrollmentAttribution.ts');
      // Exercise the real order caller, including SAVEPOINT on MySQL's prepared protocol.
      await recordEnrollmentAttribution(db,'order',order,'wa_context='+encodeURIComponent(token));
      await recordEnrollmentAttribution(db,'order',order,'wa_context='+encodeURIComponent(token));
      assert.equal(Number((await db.query('SELECT COUNT(*) AS n FROM whatsapp_enrollment_links WHERE record_id=:p1',[order])).rows[0].n),1);
      const scoped={...actor('agent-a'),scope:'own' as const};
      assert.equal((await whatsAppEnrollmentLinks(db,scoped,[main.id])).length,0);
    });
  });
  await test('identity resolution releases exactly one captured messaging qualification',async()=>{
    const {releaseWhatsAppLead}=await import('../server/portal/whatsappConversions.ts');
    const p=payload(randomUUID());const [messageId]=await tx(db=>receiveWhatsApp(db,p));
    const c=(await pool.query('SELECT * FROM whatsapp_conversations ORDER BY updated_at DESC LIMIT 1')).rows[0];
    const {recordConsultationDecision}=await import('../server/portal/consultationRecords.ts');
    const quote=p.entry[0].changes[0].value.messages[0].text.body;
    await tx(db=>recordConsultationDecision(db,{channel:'whatsapp',conversationId:c.id,currentMessageIds:[messageId],
      value:{version:'consultation-v3',qualification:'qualified',subject:'contact',subjectChanged:false,
        summary:quote,evidence:[{messageId,quote}],facts:[],nextAction:'continue',contactInvitation:'none'}}));
    await pool.query("UPDATE portal_leads SET profile=JSON_SET(profile,'$.identityLifecycle','pending','$.whatsappQualification','pending_identity','$.whatsappEnquiryEvidence',JSON_OBJECT('conversationId',:p2,'messageIds',JSON_ARRAY(:p3))) WHERE id=:p1",[c.lead_id,c.id,messageId]);
    await tx(db=>queueWhatsAppLead(db,c.lead_id,c));
    assert.equal(Number((await pool.query('SELECT COUNT(*) AS n FROM meta_conversion_events WHERE business_key=:p1',['lead:'+c.lead_id])).rows[0].n),0);
    await pool.query("UPDATE portal_leads SET profile=JSON_SET(profile,'$.identityLifecycle','independent') WHERE id=:p1",[c.lead_id]);
    await tx(db=>releaseWhatsAppLead(db,c.lead_id));await tx(db=>releaseWhatsAppLead(db,c.lead_id));
    assert.equal(Number((await pool.query('SELECT COUNT(*) AS n FROM meta_conversion_events WHERE business_key=:p1',['lead:'+c.lead_id])).rows[0].n),1);
  });
  await test('messaging CAPI sends the original click, test code and stable event ID once to a mock',async()=>{
    await pool.query("UPDATE meta_conversion_events SET state='cancelled' WHERE state='pending'");
    const p=payload(randomUUID());await tx(db=>receiveWhatsApp(db,p));
    const c=(await pool.query('SELECT * FROM whatsapp_conversations ORDER BY updated_at DESC LIMIT 1')).rows[0];
    await tx(async db=>{const settings=await readWhatsAppSettings(db);await saveWhatsAppSettings(db,{...settings,mode:'test',testRecipients:[p.entry[0].changes[0].value.messages[0].from_user_id]},'synthetic-fixture');await queueWhatsAppLead(db,c.lead_id,c);});
    let calls=0;
    const request:typeof fetch=async(_url,init)=>{calls++;const body=JSON.parse(String(init?.body));assert.equal(body.test_event_code,'TEST_SYNTHETIC');assert.equal(body.data[0].user_data.ctwa_clid,p.entry[0].changes[0].value.messages[0].referral.ctwa_clid);assert.equal(body.data[0].event_name,'LeadSubmitted');assert.equal(body.data[0].action_source,'business_messaging');assert.equal(body.data[0].user_data.client_ip_address,undefined);return Response.json({events_received:1,fbtrace_id:'mock-ack-only'});};
    assert.equal((await dispatchWhatsAppConversions({transaction:work=>tx(work),request}))?.state,'accepted');
    await dispatchWhatsAppConversions({transaction:work=>tx(work),request});assert.equal(calls,1);
    await tx(async db=>{const settings=await readWhatsAppSettings(db);await saveWhatsAppSettings(db,{...settings,mode:'simulation'},'synthetic-fixture');});
  });

  await test('shared AI provider engine validates three-language channel contracts and rejects fabricated classes',async()=>{
    const {aiCredentialTarget}=await import('../server/portal/integrationCredentialTargets.ts');
    const {whatsappConsultation}=await import('../server/portal/whatsappConsultation.ts');
    await tx(async db=>{
      const slot=credentialSlot('ai','openai'),state=await credentialState(db,slot,true);
      await storeCredentialState(db,slot,{...state,managed:true,active:makeCredentialVersion(slot,aiCredentialTarget('openai'),{key:'synthetic-model-key-not-real'})});
      await db.query("INSERT INTO portal_settings(id,value) VALUES('ai_service',:p1) ON DUPLICATE KEY UPDATE value=:p1",[{revision:1,current:{primary:'gpt-6-luna',fallback:'deepseek-v4-pro'},previous:null,checks:[],history:[]}]);
    });
    for(const text of ['请介绍HSK 1课程','Please explain the HSK 1 course','Tolong jelaskan kursus HSK 1']){
      const mid=randomUUID();let calls=0;
      const request:typeof fetch=async(_url,init)=>{calls++;const input=JSON.parse(String(init?.body));assert.match(input.messages[0].content,/Channel: WhatsApp/);assert.match(input.messages[0].content,/publishedClasses/);return Response.json({model:'gpt-6-luna',choices:[{message:{content:JSON.stringify({reply:'TEST UPER AI adviser',humanRequested:false,courseEnquiry:false,stopContact:false,classIds:[],evidenceMessageIds:[mid],
        consultation:{version:'consultation-v3',qualification:'qualified',subject:'contact',subjectChanged:false,
          summary:text,evidence:[{messageId:mid,quote:text}],facts:[],nextAction:'continue',contactInvitation:'none'}})},finish_reason:'stop'}],usage:{prompt_tokens:100,completion_tokens:20}});};
      const result=await whatsappConsultation(pool,[{id:mid,direction:'in',kind:'text',body:text}],request);assert.equal(result.courseEnquiry,true);assert.equal(calls,1);assert.equal(result.usage?.[0].input,100);
      await assert.rejects(whatsappConsultation(pool,[{id:mid,direction:'in',kind:'text',body:text}],async()=>Response.json({model:'gpt-6-luna',choices:[{message:{content:JSON.stringify({...result,classIds:['invented-unpublished-class']})},finish_reason:'stop'}]})),/ai_unavailable/);
    }
  });
  await test('missing no-click matching context is suppressed; configured Page ID is included with contact hashes',async()=>{
    const p=payload(randomUUID());delete (p.entry[0].changes[0].value.messages[0] as any).referral;await tx(db=>receiveWhatsApp(db,p));
    const c=(await pool.query('SELECT * FROM whatsapp_conversations ORDER BY updated_at DESC LIMIT 1')).rows[0];
    await pool.query("UPDATE portal_leads SET profile=JSON_SET(profile,'$.email','synthetic@example.invalid') WHERE id=:p1",[c.lead_id]);
    await tx(db=>queueWhatsAppLead(db,c.lead_id,c));
    assert.equal((await pool.query('SELECT reason FROM meta_conversion_events WHERE business_key=:p1',['lead:'+c.lead_id])).rows[0].reason,'whatsapp_page_id_missing');
    const second=payload(randomUUID());delete (second.entry[0].changes[0].value.messages[0] as any).referral;await tx(db=>receiveWhatsApp(db,second));
    const next=(await pool.query('SELECT * FROM whatsapp_conversations ORDER BY updated_at DESC LIMIT 1')).rows[0];
    await tx(async db=>{const settings=await readWhatsAppSettings(db);await saveWhatsAppSettings(db,{...settings,pageId:'1234567892'},'synthetic-fixture');await db.query("UPDATE portal_leads SET profile=JSON_SET(profile,'$.email','other-synthetic@example.invalid') WHERE id=:p1",[next.lead_id]);await queueWhatsAppLead(db,next.lead_id,next);});
    const event=(await pool.query('SELECT * FROM meta_conversion_events WHERE business_key=:p1',['lead:'+next.lead_id])).rows[0],data=JSON.parse(openMetaData('test',event.id,event.payload).event);
    assert.equal(data.user_data.page_id,'1234567892');assert.match(data.user_data.em,/^[a-f0-9]{64}$/);assert.equal(data.user_data.ctwa_clid,undefined);
  });
  await test('advertising identifiers expire after 180 days without deleting customer or source dimensions',async()=>{
    const {maintainWhatsAppEvidence}=await import('../server/portal/whatsappPrivacy.ts');
    const old=new Date(Date.now()-181*86400000).toISOString();
    await pool.query('UPDATE whatsapp_conversations SET source=:p2 WHERE id=:p1',[main.id,{first:{observedAt:old,ctwa_clid:'SYNTHETIC_OLD',parameters:{utm_source:'meta'}},last:{observedAt:old,ctwa_clid:'SYNTHETIC_OLD'}}]);
    const before=Number(await count('portal_leads'));await tx(db=>maintainWhatsAppEvidence(db));
    const source=(await pool.query('SELECT source FROM whatsapp_conversations WHERE id=:p1',[main.id])).rows[0].source;
    assert.equal(source.first.ctwa_clid,undefined);assert.equal(source.first.parameters.utm_source,'meta');assert.equal(Number(await count('portal_leads')),before);
  });

  await test('ordinary scoped staff can be assigned an unassigned conversation but lose control after permission removal',async()=>{
    const {assignmentDirectory}=await import('../server/portal/autoAssignment.ts');
    const people=await assignmentDirectory(pool),manager=people.find((e:any)=>e.id==='wa-admin'),staff=people.find((e:any)=>e.id==='wa-agent');
    const p=payload(randomUUID());await tx(db=>receiveWhatsApp(db,p));
    const c=(await pool.query('SELECT * FROM whatsapp_conversations ORDER BY updated_at DESC LIMIT 1')).rows[0];
    const assigned=await tx(db=>whatsappAction(db,manager,c.id,{requestId:randomUUID(),revision:c.revision,action:'assign',ownerId:staff.id}));
    assert.equal(assigned.ownerId,staff.id);
    await reviewBeforeReply(c.id);
    await tx(db=>whatsappReply(db,staff,c.id,{requestId:randomUUID(),revision:assigned.revision,text:'TEST scoped staff reply'}));
    const revoked={...staff,permissions:['crm.read'],grants:{'crm.read':['all']}};
    await assert.rejects(tx(db=>whatsappAction(db,revoked,c.id,{requestId:randomUUID(),revision:assigned.revision,action:'resume_ai'})),/control_forbidden/);
  });
  await test('a new inbound after closure reopens AI without a stale human owner',async()=>{
    const p=payload(randomUUID());await tx(db=>receiveWhatsApp(db,p));
    const c=(await pool.query('SELECT * FROM whatsapp_conversations ORDER BY updated_at DESC LIMIT 1')).rows[0];
    const claim=await tx(db=>whatsappAction(db,actor('agent-a'),c.id,{requestId:randomUUID(),revision:c.revision,action:'claim'}));
    await tx(db=>whatsappAction(db,actor('agent-a'),c.id,{requestId:randomUUID(),revision:claim.revision,action:'close'}));
    p.entry[0].changes[0].value.messages[0].id='wamid.reopened-'+randomUUID();await tx(db=>receiveWhatsApp(db,p));
    const current=(await pool.query('SELECT control,owner_id FROM whatsapp_conversations WHERE id=:p1',[c.id])).rows[0];assert.equal(current.control,'ai');assert.equal(current.owner_id,null);
  });

  await test('private attachment is encrypted, cached and denies an untrusted download origin',async()=>{
    const {readWhatsAppMedia}=await import('../server/portal/whatsappMedia.ts');
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jWKkAAAAASUVORK5CYII=','base64');
    const p=payload(randomUUID()) as any;p.entry[0].changes[0].value.messages[0].type='image';p.entry[0].changes[0].value.messages[0].image={id:'111222333',mime_type:'image/png'};
    const [id]=await tx(db=>receiveWhatsApp(db,p));let calls=0;
    const request:typeof fetch=async()=>++calls===1?Response.json({mime_type:'image/png',file_size:png.length,url:'https://lookaside.fbsbx.com/synthetic'}):new Response(png);
    const media=await tx(db=>readWhatsAppMedia(db,id,request));assert.deepEqual(media.bytes,png);assert.equal(calls,2);
    const stored=(await pool.query('SELECT content FROM whatsapp_media WHERE message_id=:p1',[id])).rows[0].content;assert.ok(!stored.includes(png.toString('base64')));
    assert.deepEqual((await readWhatsAppMedia(pool,id,async()=>{throw Error('Cached media must not fetch');})).bytes,png);
    p.entry[0].changes[0].value.messages[0].id='wamid.bad-origin-'+randomUUID();const [other]=await tx(db=>receiveWhatsApp(db,p));
    await assert.rejects(tx(db=>readWhatsAppMedia(db,other,async()=>Response.json({mime_type:'image/png',file_size:png.length,url:'http://127.0.0.1/private'}))),/origin_rejected/);
  });
  await test('explicit rate rejection retries at most three times; no accepted or unknown send is replayed',async()=>{
    await pool.query("UPDATE whatsapp_messages SET state='cancelled' WHERE state='pending'");
    const p=payload(randomUUID());const sender=p.entry[0].changes[0].value.messages[0].from_user_id;
    await tx(async db=>{const settings=await readWhatsAppSettings(db);await saveWhatsAppSettings(db,{...settings,mode:'test',testRecipients:[sender]},'synthetic-fixture');});
    await tx(db=>receiveWhatsApp(db,p));
    const c=(await pool.query('SELECT * FROM whatsapp_conversations ORDER BY updated_at DESC LIMIT 1')).rows[0];
    const current=(await pool.query('SELECT revision FROM whatsapp_conversations WHERE id=:p1',[c.id])).rows[0];
    const claim=await tx(db=>whatsappAction(db,actor('agent-a'),c.id,{requestId:randomUUID(),revision:current.revision,action:'claim'}));
    await reviewBeforeReply(c.id);
    await tx(db=>whatsappReply(db,actor('agent-a'),c.id,{requestId:randomUUID(),revision:claim.revision,text:'TEST rate-limited reply'}));
    let calls=0;const request:typeof fetch=async()=>{calls++;return Response.json({error:{code:130429}},{status:429});};
    const start=Date.now();for(let n=0;n<4;n++)await dispatchWhatsApp({transaction:work=>tx(work),request,clock:new Date(start+n*600000)});
    assert.equal(calls,3);
    await tx(async db=>{const settings=await readWhatsAppSettings(db);await saveWhatsAppSettings(db,{...settings,mode:'simulation'},'synthetic-fixture');});
  });
}finally{
  fs.writeFileSync(path.join(root,'functional-results.json'),JSON.stringify({results,externalSends:0,environment:'isolated local5001',database:fixture.database},null,2));
  // The caller owns fixture lifecycle; this script never shuts down a database or changes a service.
  const runtime=await import('../cloud/mysql/runtime.mjs');await runtime.pool.end();
}
