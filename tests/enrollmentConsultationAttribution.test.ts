import test from 'node:test';
import assert from 'node:assert/strict';
import {createEnrollmentConsultation,findEnrollmentConsultation,issueEnrollmentSalesLink,readEnrollmentOrderSalesAssistance,recordEnrollmentAttribution} from '../server/portal/enrollmentAttribution';
import {metaAdAttribution,promotionJourneyUrl} from '../src/utils/promotionNavigation';
import {enrollmentConsultationMessage} from '../src/utils/enrollmentConsultationCopy';
import type {Express,Request,Response} from 'express';

function database() {
  const rows=new Map<string,any>();
  const promotions=[
    {id:'paid-chat',landingPath:'/chat',name:'Chat ads',source:'instagram',medium:'paid_social'},
    {id:'paid-enrollment',landingPath:'/enrollment',name:'Enrollment ads',source:'instagram',medium:'paid_social'},
    {id:'paid-link',landingPath:'/link',name:'Link ads',source:'instagram',medium:'paid_social'},
    {id:'hsk-12-recruitment',landingPath:'/enrollment',name:'HSK 1 + 2',source:'instagram',medium:'paid_social',enrollmentLevels:['1','2']},
    {id:'natural',landingPath:'/enrollment',name:'Natural',source:'instagram',medium:'social'},
  ];
  return {rows,promotions,async query(sql:string,args:unknown[]=[]){
    const [first,second,third]=args;
    // These attribution fixtures have no CRM customer, so no first touch is recorded.
    if(sql.includes('FROM enrollment_customer_records r'))return {rows:[]};
    if(sql.startsWith('SELECT campaign_id FROM campaign_promotion_index')){
      return {rows:promotions.some(item=>item.id===first)?[{campaign_id:'campaign'}]:[]};
    }
    if(sql.startsWith('SELECT id,code,config FROM trial_campaigns')){
      return {rows:[{id:'campaign',code:'hsk',config:{name:'HSK 1–4',promotionLinks:promotions}}]};
    }
    if(sql.startsWith('INSERT INTO enrollment_record_attribution')){
      const [key,value]=args.length===2?['consultation:'+first,second]:[first+':'+second,third];
      if(!rows.has(key))rows.set(key,value);
      return {rows:[]};
    }
    if(sql.startsWith('UPDATE enrollment_record_attribution')){
      assert.ok(rows.has('consultation:'+first));
      rows.set('consultation:'+first,second);
      return {rows:[]};
    }
    if(sql.includes('record_id LIKE :p1')){
      const prefix='consultation:'+String(first).slice(0,-1);
      return {rows:[...rows].filter(([key])=>key.startsWith(prefix)).map(([key,attribution])=>({
        record_id:key.slice('consultation:'.length),attribution,
      }))};
    }
    if(sql.includes("kind='consultation' AND record_id=:p1")){
      return {rows:[{attribution:rows.get('consultation:'+first)}]};
    }
    if(sql.includes('WHERE kind=:p1 AND record_id=:p2')){
      return {rows:[{attribution:rows.get(first+':'+second)}]};
    }
    assert.fail('Unexpected query: '+sql);
  }};
}

test('Chat to course catalogue keeps Meta IDs as strings without replacing the original promotion',()=>{
  const source=new URLSearchParams('p=paid-chat&meta_campaign_id=120000000000000003&meta_adset_id=21&meta_ad_id=22');
  const destination=new URL(promotionJourneyUrl('/enrollment?level=all',source),'https://example.invalid');
  assert.equal(destination.searchParams.get('level'),'all');
  assert.equal(destination.searchParams.get('p'),'paid-chat');
  assert.deepEqual(metaAdAttribution(destination.searchParams),{
    meta_campaign_id:'120000000000000003',meta_adset_id:'21',meta_ad_id:'22',
  });
  assert.deepEqual(metaAdAttribution(new URLSearchParams('meta_ad_id=22&meta_ad_id=23&meta_adset_id=%7B%7Badset.id%7D%7D')),{});
});

test('One consultation supports separate reusable sales links without changing the original ad group',async()=>{
  const db=database();
  const chat=await createEnrollmentConsultation(db,'p=paid-chat&meta_campaign_id=20&meta_adset_id=21&meta_ad_id=22','visitor');
  const direct=await createEnrollmentConsultation(db,'p=paid-enrollment&meta_ad_id=23','visitor');
  assert.ok(chat&&direct);
  const consultation=await findEnrollmentConsultation(db,chat.code);
  const other=await findEnrollmentConsultation(db,direct.code);
  assert.ok(consultation&&other);
  const alice={id:'alice',displayName:'Alice'};
  const budi={id:'budi',displayName:'Budi'};
  const first=await issueEnrollmentSalesLink(db,consultation.reference,alice);
  const second=await issueEnrollmentSalesLink(db,consultation.reference,budi);
  assert.ok(first&&second&&first.salesReference!==second.salesReference);
  assert.deepEqual(await issueEnrollmentSalesLink(db,consultation.reference,alice),first);
  assert.deepEqual(await findEnrollmentConsultation(db,chat.code),consultation);
  assert.equal(await issueEnrollmentSalesLink(db,consultation.reference,budi,Date.now()+31*86400_000),null);
  const source=(reference:string,salesRef:string)=>new URLSearchParams({consult_ref:reference,sales_ref:salesRef});
  const destination=promotionJourneyUrl('/enrollment/apply',source(consultation.reference,second.salesReference));
  await recordEnrollmentAttribution(db,'order','assisted',new URL(destination,'https://example.invalid').search);
  await recordEnrollmentAttribution(db,'order','assisted',source(consultation.reference,first.salesReference).toString());
  const order=db.rows.get('order:assisted');
  assert.deepEqual(order.salesAssistance,{employeeId:'budi',displayName:'Budi'});
  assert.deepEqual(order.metaAds,{meta_campaign_id:'20',meta_adset_id:'21',meta_ad_id:'22'});
  assert.equal(order.promotionId,'paid-chat');
  assert.equal(order.landingPath,'/chat');
  assert.equal(order.evidence.some(({key}:{key:string})=>key==='sales_ref'),false);
  assert.equal(order.salesLinks,undefined);
  assert.deepEqual(await readEnrollmentOrderSalesAssistance(db,'assisted'),
    {displayName:'Budi',landingPath:'/chat',promotionName:'Chat ads',campaign:'HSK 1–4'});
  const cases=[
    ['mismatched',source(other.reference,second.salesReference).toString(),'paid-enrollment'],
    ['duplicate',source(consultation.reference,first.salesReference)+'&sales_ref='+second.salesReference,'paid-chat'],
    ['sales-ref-only','p=paid-enrollment&sales_ref='+second.salesReference,'paid-enrollment'],
    ['legacy','consult_ref='+consultation.reference,'paid-chat'],
  ];
  for(const [id,query,promotionId] of cases){
    await recordEnrollmentAttribution(db,'order',id,query);
    assert.equal(db.rows.get('order:'+id).promotionId,promotionId);
    assert.equal(await readEnrollmentOrderSalesAssistance(db,id),undefined);
  }
  await recordEnrollmentAttribution(db,'waitlist','interested',source(consultation.reference,first.salesReference).toString());
  assert.equal(db.rows.get('waitlist:interested').salesAssistance,undefined);
});

test('CRM issuance takes its sales identity from the session and the report requires all-record operations access',async()=>{
  await import('./helpers/mockPortalDatabase.mjs');
  const {mountEnrollmentApplication}=await import('../server/portal/enrollmentApplication.ts');
  const {operationContext}=await import('../server/portal/operationContext.ts');
  const previous=process.env;
  try{
    const host='sales.example.invalid';
    process.env={...previous,PORTAL_ENV:'test',PORTAL_DEPLOYMENT:'company-trial',
      UPER_PORTAL_PUBLIC_ORIGIN:'https://'+host};
    type Handler=(q:Request,r:Response)=>Promise<unknown>;
    const gets=new Map<string,Handler>(),posts=new Map<string,Handler>();
    const app={get:(path:string,fn:Handler)=>gets.set(path,fn),post:(path:string,fn:Handler)=>posts.set(path,fn)} as unknown as Express;
    let actor={id:'sales',displayName:'Consultant',teams:[],active:true,scope:'own' as 'own'|'all',permissions:['crm.read','crm.followup']};
    mountEnrollmentApplication(app,{wrap:fn=>fn,staff:async(_q,permission)=>{
      if(!actor.permissions.includes(permission))throw Object.assign(new Error('denied'),{status:403});
      return actor;
    },visitor:async()=>assert.fail('CRM route must not use a learner session')});
    const db=database();
    const unknown=await createEnrollmentConsultation(db,'','visitor',Date.now(),'/chat');
    const consultation=await findEnrollmentConsultation(db,unknown?.code);
    assert.ok(consultation);
    const client={transactionIsolation:'READ COMMITTED',query:async(sql:string,args?:unknown[])=>{
      if(sql.startsWith('SELECT employee_id AS employeeId')){
        assert.match(sql,/MIN\(paid.occurred_at\).*crm_payment_analytics/s);
        assert.match(sql,/paid.kind='purchase'/);
        assert.doesNotMatch(sql,/enrollment_notification_receipts/);
        return {rows:[{employeeId:'sales',displayName:'Consultant',applications:'3',fullyPaid:'2'}]};
      }
      return db.query(sql,args);
    }};
    let payload:any;
    const res={set:()=>res,json:(data:unknown)=>{payload=data;}} as unknown as Response;
    const request=(origin='https://'+host)=>({
      body:{reference:consultation.reference,employeeId:'forged-name'},headers:{origin},protocol:'https',
      get:(name:string)=>name==='host'?host:undefined,is:()=>true,
    } as unknown as Request);
    const issue=posts.get('/api/crm/enrollment/consultation/link')!;
    const report=gets.get('/api/crm/enrollment/sales-assistance')!;
    const call=(handler:Handler,q=request())=>operationContext.run(client,()=>handler(q,res));
    await assert.rejects(call(issue,request('https://different.example.invalid')),{status:403});
    const permissions=actor.permissions;
    actor={...actor,permissions:['crm.read']};
    await assert.rejects(call(issue),{status:403});
    actor={...actor,permissions};
    await call(issue);
    assert.deepEqual(Object.keys(payload),['salesReference']);
    await recordEnrollmentAttribution(db,'order','unknown','consult_ref='+consultation.reference+'&sales_ref='+payload.salesReference);
    assert.equal(db.rows.get('order:unknown').salesAssistance.employeeId,'sales');
    assert.equal(db.rows.get('order:unknown').promotionId,undefined);
    assert.equal(db.rows.get('order:unknown').via,'whatsapp');
    await assert.rejects(call(report),{status:403});
    actor={...actor,permissions:[...permissions,'crm.operations.manage']};
    await assert.rejects(call(report),{status:403});
    actor={...actor,scope:'all'};
    await call(report);
    assert.deepEqual(payload,{rows:[{employeeId:'sales',displayName:'Consultant',applications:3,fullyPaid:2}]});
  }finally{
    process.env=previous;
  }
});

test('No customer is needed to preserve separate landing groups through a sales-assisted booking',async()=>{
  const db=database();
  const chat=await createEnrollmentConsultation(db,'p=paid-chat&meta_ad_id=22','visitor');
  const enrollment=await createEnrollmentConsultation(db,'p=paid-enrollment&meta_ad_id=23','visitor');
  assert.ok(chat&&enrollment&&chat.code!==enrollment.code);
  const differentAd=await createEnrollmentConsultation(db,'p=paid-chat&meta_ad_id=99','visitor');
  assert.notEqual(differentAd?.code,chat.code);
  assert.deepEqual(await createEnrollmentConsultation(db,'p=paid-chat&meta_ad_id=99','visitor'),differentAd);
  assert.equal(db.rows.size,3);
  const reference=await findEnrollmentConsultation(db,chat.code.toLowerCase());
  assert.equal(reference?.landingPath,'/chat');
  const link=promotionJourneyUrl('/enrollment?apply=1',new URLSearchParams('consult_ref='+reference?.reference));
  await recordEnrollmentAttribution(db,'order','booked',new URL(link,'https://example.invalid').search);
  const booked=db.rows.get('order:booked');
  assert.equal(booked.promotionId,'paid-chat');
  assert.equal(booked.landingPath,'/chat');
  assert.equal(booked.via,'whatsapp');
  assert.equal(booked.metaAds.meta_ad_id,'22');
  await recordEnrollmentAttribution(db,'order','direct','p=paid-enrollment&meta_ad_id=23');
  assert.equal(db.rows.get('order:direct').landingPath,'/enrollment');
});

test('Unknown, expired, conflicting, and organic sources cannot create false paid attribution',async()=>{
  const db=database();
  assert.equal(await createEnrollmentConsultation(db,'meta_ad_id=22','visitor'),null);
  assert.equal(await createEnrollmentConsultation(db,'p=missing&meta_ad_id=22','visitor'),null);
  assert.equal(await createEnrollmentConsultation(db,'p=paid-chat&p=natural','visitor'),null);
  const old=await createEnrollmentConsultation(db,'p=paid-chat&meta_ad_id=22','visitor',1);
  assert.ok(old);
  assert.equal(await findEnrollmentConsultation(db,old.code),null);
  const live=await createEnrollmentConsultation(db,'p=paid-chat&meta_ad_id=22','visitor');
  assert.ok(live);
  const lookup=await findEnrollmentConsultation(db,live.code);
  assert.ok(lookup);
  await recordEnrollmentAttribution(db,'order','conflict',
    'consult_ref='+lookup.reference+'&consult_ref=untrusted&p=natural&meta_ad_id=22');
  assert.equal(db.rows.get('order:conflict').promotionId,'natural');
  assert.equal(db.rows.get('order:conflict').metaAds,undefined);
  await recordEnrollmentAttribution(db,'order','unknown','consult_ref=untrusted');
  assert.equal(db.rows.get('order:unknown').promotionId,undefined);
  db.promotions.splice(0,1);
  assert.equal(await findEnrollmentConsultation(db,live.code),null);
  await recordEnrollmentAttribution(db,'order','removed','consult_ref='+lookup.reference);
  assert.equal(db.rows.get('order:removed').promotionId,undefined);
});

test('A linked WhatsApp handoff keeps the original landing page and all three ad levels',async()=>{
  const db=database();
  const now=Date.now();
  const session=await createEnrollmentConsultation(db,'p=paid-link&meta_campaign_id=20&meta_adset_id=21&meta_ad_id=22',
    'visitor',now,'/enrollment');
  assert.ok(session);
  const lookup=await findEnrollmentConsultation(db,session.code,now);
  assert.equal(lookup?.landingPath,'/link');
  assert.equal(lookup?.consultationSurface,'/enrollment');
  assert.equal(lookup?.verified,true);
  const copiedSource='consult_ref='+lookup?.reference;
  const next=await createEnrollmentConsultation(db,copiedSource+'&p=paid-chat','other-visitor',now,'/chat');
  assert.ok(next&&next.code!==session.code);
  const changed=db.rows.get('consultation:'+next.reference);assert.equal(changed.priorConsultationReference,lookup?.reference);assert.equal(changed.firstReportedSource.parameters.meta_ad_id,'22');
  assert.equal(db.rows.get('consultation:'+session.reference).promotionId,'paid-link');
  await recordEnrollmentAttribution(db,'order','assisted',copiedSource);
  const order=db.rows.get('order:assisted');
  assert.equal(order.promotionId,'paid-link');
  assert.equal(order.landingPath,'/link');
  assert.deepEqual(order.metaAds,{meta_campaign_id:'20',meta_adset_id:'21',meta_ad_id:'22'});
});

test('a targeted enrollment consultation retains the original promotion, default HSK levels and Meta Ad Set through sales handoff',async()=>{
  const db=database();
  const source='p=hsk-12-recruitment&level=1%2C2&meta_adset_id=120000000000000002';
  const session=await createEnrollmentConsultation(db,source,'visitor',Date.now(),'/enrollment');
  const consultation=await findEnrollmentConsultation(db,session?.code);
  assert.ok(consultation);
  assert.deepEqual(consultation.enrollmentLevels,['1','2']);
  const issued=await issueEnrollmentSalesLink(db,consultation.reference,{id:'alice',displayName:'Alice'});
  assert.ok(issued);
  await recordEnrollmentAttribution(db,'order','direct',source);
  await recordEnrollmentAttribution(db,'order','assisted','consult_ref='+consultation.reference+'&sales_ref='+issued.salesReference);
  for(const key of ['direct','assisted']){
    const order=db.rows.get('order:'+key);
    assert.equal(order.promotionId,'hsk-12-recruitment');
    assert.deepEqual(order.enrollmentLevels,['1','2']);
    assert.equal(order.metaAds.meta_adset_id,'120000000000000002');
    assert.equal(order.landingPath,'/enrollment');
  }
});

test('Unknown consultations remain searchable without inventing a channel, campaign or ad group',async()=>{
  const db=database();
  const now=Date.now();
  const noSource=await createEnrollmentConsultation(db,'','visitor',now,'/link');
  const conflicting=await createEnrollmentConsultation(db,'p=paid-chat&p=natural&meta_adset_id=42','visitor',now,'/enrollment');
  assert.ok(noSource&&conflicting&&noSource.code!==conflicting.code);
  const declared=await createEnrollmentConsultation(db,'p=unverified&meta_ad_id=22','visitor',now,'/link');
  assert.ok(declared&&declared.code!==noSource.code);assert.equal(db.rows.get('consultation:'+declared.reference).reportedSource.parameters.meta_ad_id,'22');
  for(const [code,surface] of [[noSource.code,'/link'],[conflicting.code,'/enrollment']] as const){
    const lookup=await findEnrollmentConsultation(db,code,now);
    assert.ok(lookup);
    assert.equal(lookup.verified,false);
    assert.equal(lookup.consultationSurface,surface);
    assert.equal(lookup.landingPath,undefined);
    await recordEnrollmentAttribution(db,'order',code,'consult_ref='+lookup.reference);
    const order=db.rows.get('order:'+code);
    assert.equal(order.via,'whatsapp');
    assert.equal(order.metaAds,undefined);
    assert.equal(order.campaignId,undefined);
    assert.equal(order.promotionId,undefined);
    assert.equal(order.verified,false);
    assert.equal(order.source,undefined);
    assert.equal(order.medium,undefined);
  }
});

test('Prefill distinguishes each entry and uses the class time zone',()=>{
  assert.match(enrollmentConsultationMessage('zh',{kind:'link'}),/怎么开始/);
  assert.match(enrollmentConsultationMessage('zh',{kind:'catalog',filters:[]}),/时间和学费/);
  assert.match(enrollmentConsultationMessage('zh',{kind:'catalog',filters:['HSK 2','周末','小班']}),/HSK 2 · 周末 · 小班/);
  assert.match(enrollmentConsultationMessage('zh',{kind:'class',row:{level:'HSK 2',period:'weekend',batchNumber:2,
    firstLesson:'2031-01-03T19:00',timeZone:'Africa/Lagos'}}),/HSK2 · 1月3日.*2031年1月3日 19:00 WAT/);
  assert.match(enrollmentConsultationMessage('zh',{kind:'chat',followingUp:true}),/AI 顾问聊过/);
  assert.match(enrollmentConsultationMessage('zh',{kind:'chat',followingUp:false}),/帮我选一门/);
});
