import test from 'node:test';
import assert from 'node:assert/strict';
import {createEnrollmentConsultation,findEnrollmentConsultation,recordEnrollmentAttribution} from '../server/portal/enrollmentAttribution';
import {metaAdAttribution,promotionJourneyUrl} from '../src/utils/promotionNavigation';
import {enrollmentConsultationMessage} from '../src/utils/enrollmentConsultationCopy';

function database() {
  const rows=new Map<string,any>();
  const promotions=[
    {id:'paid-chat',landingPath:'/chat',name:'Chat ads',source:'instagram',medium:'paid_social'},
    {id:'paid-enrollment',landingPath:'/enrollment',name:'Enrollment ads',source:'instagram',medium:'paid_social'},
    {id:'paid-link',landingPath:'/link',name:'Link ads',source:'instagram',medium:'paid_social'},
    {id:'natural',landingPath:'/enrollment',name:'Natural',source:'instagram',medium:'social'},
  ];
  return {rows,promotions,async query(sql:string,args:unknown[]=[]){
    const [first,second,third]=args;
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
    if(sql.includes('record_id LIKE :p1')){
      const prefix='consultation:'+String(first).slice(0,-1);
      return {rows:[...rows].filter(([key])=>key.startsWith(prefix)).map(([key,attribution])=>({
        record_id:key.slice('consultation:'.length),attribution,
      }))};
    }
    if(sql.includes("kind='consultation' AND record_id=:p1")){
      return {rows:[{attribution:rows.get('consultation:'+first)}]};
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

test('No customer is needed to preserve separate landing groups through a sales-assisted booking',async()=>{
  const db=database();
  const chat=await createEnrollmentConsultation(db,'p=paid-chat&meta_ad_id=22','visitor');
  const enrollment=await createEnrollmentConsultation(db,'p=paid-enrollment&meta_ad_id=23','visitor');
  assert.ok(chat&&enrollment&&chat.code!==enrollment.code);
  assert.deepEqual(await createEnrollmentConsultation(db,'p=paid-chat&meta_ad_id=99','visitor'),chat);
  assert.equal(db.rows.size,2);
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
  assert.deepEqual(await createEnrollmentConsultation(db,copiedSource+'&p=paid-chat','other-visitor',now,'/chat'),session);
  await recordEnrollmentAttribution(db,'order','assisted',copiedSource);
  const order=db.rows.get('order:assisted');
  assert.equal(order.promotionId,'paid-link');
  assert.equal(order.landingPath,'/link');
  assert.deepEqual(order.metaAds,{meta_campaign_id:'20',meta_adset_id:'21',meta_ad_id:'22'});
});

test('Unknown consultations remain searchable without inventing a channel, campaign or ad group',async()=>{
  const db=database();
  const now=Date.now();
  const noSource=await createEnrollmentConsultation(db,'','visitor',now,'/link');
  const conflicting=await createEnrollmentConsultation(db,'p=paid-chat&p=natural&meta_adset_id=42','visitor',now,'/enrollment');
  assert.ok(noSource&&conflicting&&noSource.code!==conflicting.code);
  assert.deepEqual(await createEnrollmentConsultation(db,'p=unverified&meta_ad_id=22','visitor',now,'/link'),noSource);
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
    firstLesson:'2031-01-03T19:00',timeZone:'Africa/Lagos'}}),/第 2 期.*19:00 WAT/);
  assert.match(enrollmentConsultationMessage('zh',{kind:'chat',followingUp:true}),/AI 顾问聊过/);
  assert.match(enrollmentConsultationMessage('zh',{kind:'chat',followingUp:false}),/帮我选一门/);
});
