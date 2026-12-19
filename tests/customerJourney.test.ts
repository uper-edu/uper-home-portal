import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createPrivateFile} from '../server/privateFile.mjs';
import {credentialSlot,makeCredentialVersion,type CredentialClient} from '../server/portal/integrationCredentials.ts';
import {metaAdsCredentialTarget} from '../server/portal/metaAdsCredential.ts';
import {journeyAdBreakdown,journeyCreative,journeyCreativePreview} from '../server/portal/metaAdsPerformance.ts';
import {bindSql} from '../cloud/mysql/sql.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {journeySource,matchJourneyAd,receptionEntry} from '../src/utils/customerJourney.ts';
import {metaSource,metaAdLink} from '../src/utils/metaConversions.ts';
import {promotionJourneyUrl} from '../src/utils/promotionNavigation.ts';
import {inboundSource,loadJourneyAsset,referralAsset} from '../server/portal/journeyMedia.ts';
import {publicOrderSource,readCustomerJourney,matchRecordedAds} from '../server/portal/customerJourney.ts';
import {projectJourneyReport,readJourneyReport,readChannelReview} from '../server/portal/journeyReport.ts';
import {whatsAppPublicSource} from '../server/portal/whatsappAttribution.ts';
import {JourneyTimeline,ReceptionJourney} from '../src/components/crm/CustomerJourney.tsx';
import {AdminCountRate,adminCountRate} from '../src/components/admin/AdminCountRate.tsx';
import {layoutJourney,traceJourney} from '../src/utils/journeyMap.ts';
import {journeySlice} from '../server/portal/journeyReport.ts';
import {pathPopulations,matchesSlice,populationLinks,adPopulations,sumPopulation} from '../src/utils/journeyFlow.ts';
import {JourneyTable,SelectedAd} from '../src/components/crm/JourneyReport.tsx';
import {metaPerformanceMoney,type MetaPerformanceSnapshot} from '../src/utils/metaAdsPerformance.ts';
import {journeySegments} from '../src/utils/journeyReport.ts';

const day=86400000,base=Date.parse('2026-11-30T17:00:00Z'),at=(d:number)=>new Date(base+day*d).toISOString();
const ad={adId:'1209000000000000001',adsetId:'200001',campaignId:'300001',adName:'HSK 1',spend:100000*metaPerformanceMoney};
const second={...ad,adId:'1209000000000000002',adName:'HSK 4'};
const snapshot={from:'2026-12-01',to:'2026-12-02',accountId:'123456',currency:'IDR',ads:[ad,second]} as MetaPerformanceSnapshot;
const native={source_type:'ad',source_id:ad.adId,media_type:'image',image_url:'https://scontent.test.fbcdn.net/image?private',headline:'HSK 1',body:'Kelas malam',ctwa_clid:'private',source_url:'https://facebook.com/private'};
const source=journeySource(native);
const next=journeySource({parameters:{meta_ad_id:second.adId,utm_source:'ig',ad_placement:'Instagram_Stories'}});
const locale={lang:'zh' as const,isLight:true};
const entry=(customer:string,newCustomer=true,s=source,time=0)=>({customer,at:at(time),source:s,newCustomer});
const order=(customer:string,order:string,time:number,paid:number,net:number,s=source)=>({customer,order,at:at(time),paid:at(paid),net,source:s});

test('native referral preserves long IDs and private media only behind the scoped path, never infers a placement',()=>{
  const s=inboundSource(native,'thread/1','m/2');
  assert.equal(s.adId,ad.adId);assert.equal(s.site,undefined);assert.equal(s.placement,undefined);
  assert.equal(s.preview,'/api/crm/reception/whatsapp/thread%2F1/journey-media/m%2F2/image');
  assert.doesNotMatch(JSON.stringify([s,whatsAppPublicSource({first:native,last:native})]),/private|ctwa_clid|image_url/);
  assert.equal(journeySource({...native,source_type:'post'}).adId,undefined);
  assert.equal(journeySource({ctwa_clid:'private'}).kind,'unknown');
  assert.equal(matchJourneyAd(s,second).status,'reported');
  assert.equal(matchJourneyAd(s,ad).status,'matched');
  assert.equal(matchJourneyAd({...s,adsetId:'66666'},ad).status,'conflict');
});
test('chat landing, handoff and a fresh campaign preserve only their own delivery evidence',()=>{
  assert.match(metaAdLink('/chat','zh'),/ad_placement=\{\{placement\}\}/);
  const params=new URLSearchParams('meta_ad_id='+ad.adId+'&utm_source=ig&ad_placement=Instagram_Stories&fbclid=private');
  const page=promotionJourneyUrl('/chat',params);
  const s=journeySource({page});
  assert.equal(s.site,'Instagram');assert.equal(s.adId,ad.adId);assert.equal(s.placement,'instagram_stories');
  assert.doesNotMatch(JSON.stringify(s),/private/);
  assert.doesNotMatch(promotionJourneyUrl('/enrollment?p=new',params),/meta_ad|placement|utm_source/);
  assert.equal(journeySource({page:'//evil.invalid/chat?meta_ad_id=2'}).kind,'unknown');
  for(const extra of ['&ad_placement=instagram_feed','&ad_site=facebook','&meta_ad_id=2','&meta_adset_id={{adset.id}}']){
    assert.equal(journeySource(metaSource(params.toString()+extra)).status,'conflict');
  }
  assert.equal(metaSource('utm_source=fb&ad_placement=instagram_feed').status,'conflict');
  assert.equal(metaSource('utm_source=ig&ad_placement={{placement}}').status,'conflict');
});
test('a later organic message does not reuse the ad, reaction and staff reply do not replace the customer turn',()=>{
  const thread={channel:'whatsapp',source:{first:native,last:native}},messages:any[]=[{direction:'in',id:'entry',data:{journey:source},created_at:at(0)},{direction:'out'},{direction:'in',kind:'reaction'}];
  assert.equal(receptionEntry(thread,messages).message,'entry');
  messages.push({direction:'in',id:'latest',kind:'text'});
  const result=receptionEntry(thread,messages);
  assert.equal(result.source.kind,'unknown');assert.equal(result.previous?.message,'entry');
  const html=renderToStaticMarkup(createElement(ReceptionJourney,{...locale,onLocate:()=>{},detail:{thread,messages,customerId:'c'}}));
  assert.match(html,/来源未确认/);assert.match(html,/历史入口/);assert.match(html,/查看客户路径/);
  assert.doesNotMatch(html,/private/);
});
test('media rejects redirects, user-controlled origins, oversize streams, HTML, and missing bytes',async()=>{
  for(const url of ['http://a.fbcdn.net/img','https://a.fbcdn.net.bad.example/','https://a.fbcdn.net:8443/','https://v@a.fbcdn.net/','http://127.0.0.1/','data:image/png;base64,xxx'])
    assert.equal(referralAsset({...native,image_url:url},'image'),undefined);
  for(const response of [new Response('x',{status:302}),new Response('x',{headers:{'Content-Type':'text/html'}}),
    new Response('',{headers:{'Content-Type':'image/jpeg'}}),new Response(new Uint8Array(5242881),{headers:{'Content-Type':'image/jpeg'}}),
    new Response('x',{headers:{'Content-Type':'image/jpeg','Content-Length':'7000000'}})]){
    assert.equal(await loadJourneyAsset(native,'image',async()=>response),undefined);
  }
  const video={...native,media_type:'video',video_url:'https://a.whatsapp.net/v',thumbnail_url:'https://b.cdninstagram.com/t'};
  assert.ok(inboundSource(video,'a','b').video);
  assert.equal(referralAsset(video,'image'),undefined);
  const loaded=await loadJourneyAsset(video,'video',async(_url,init)=>{
    assert.equal(init?.redirect,'error');assert.equal(init?.credentials,'omit');
    return new Response('mp4',{headers:{'Content-Type':'video/mp4'}});
  });
  assert.equal(loaded?.body.toString(),'mp4');
});
test('order source only accepts current evidence and distinguishes assisted, historical and conflicting ads',()=>{
  const prior={metaAds:{meta_ad_id:ad.adId}};
  assert.equal(publicOrderSource({attribution:{firstReportedSource:prior,salesAssistance:{}}}).source.kind,'unknown');
  assert.equal(publicOrderSource({attribution:{crmAssistance:{acquisition:prior}}}).via,'assisted');
  assert.equal(publicOrderSource({attribution:{crmAssistance:{registration:{status:'conflicting'}}}}).source.status,'conflict');
  assert.equal(publicOrderSource({attribution:{...prior,reportedSource:{meta_ad_id:second.adId}}}).source.status,'conflict');
  assert.equal(publicOrderSource({wa_source:{first:native}}).source.kind,'unknown');
  assert.equal(publicOrderSource({wa_source:{last:native}}).source.adId,ad.adId);
});
test('pending or absent customers cannot expand to a different customer, and saved reports never cross accounts',async()=>{
  const view=await readCustomerJourney({async query(){throw Error('no reads allowed')}},'dev',{id:'p',profile:{identityLifecycle:'pending'}});
  assert.equal(view.limited,true);assert.equal(view.events.length,1);
  const absent=await readCustomerJourney({async query(){return {rows:[{id:'other'}]}}},'dev',{id:'p',profile:{}});
  assert.equal(absent.events.length,0);
  const s={...source};
  await matchRecordedAds({async query(sql){return {rows:sql.includes('integration_credentials')?[{account:'345678'}]:[{value:snapshot}]}}},'dev',[s]);
  assert.equal(s.status,'reported');
});
test('a scoped timeline orders web, WhatsApp, opportunity, order, purchase and refund without exposing raw evidence',async()=>{
  const db={async query(sql:string,args:any[]=[]){
    bindSql(sql,args);assert.match(sql,/^SELECT/);
    if(sql.includes('SELECT id FROM portal_leads'))return {rows:[{id:'l'}]};
    if(sql.includes('FROM whatsapp_conversations c'))return {rows:[{lead_id:'l',initial_ad:1,created_at:at(0),referral:native,thread:'t',id:'m'}]};
    if(sql.includes('FROM meta_conversion_touches'))return {rows:[{business_kind:'visitor_source',updated_at:at(-1),first_source:metaSource('utm_source=google')}]};
    if(sql.includes('FROM conversations c'))return {rows:[{id:'web',attribution:{page:'/chat?p=link'},received_at:at(1)}]};
    if(sql.includes('FROM consultation_records'))return {rows:[{kind:'opportunity',at_time:at(2)}]};
    if(sql.includes('FROM enrollment_customer_records')){assert.match(sql,/own.lead_id=w.lead_id/);assert.deepEqual(args[1],['l']);return {rows:[{id:'o',created_at:at(3),paid_at:at(4)}]};}
    if(sql.includes('FROM enrollment_refund_payments'))return {rows:[{order_id:'o',created_at:at(5)}]};
    if(sql.includes('integration_credentials'))return {rows:[{account:snapshot.accountId}]};
    if(sql.includes('portal_settings'))return {rows:[{value:snapshot}]};
    throw Error(sql);
  }};
  const view=await readCustomerJourney(db,'dev',{id:'l',created_at:at(0),profile:{entryPoint:'whatsapp'}});
  assert.deepEqual(view.events.map(e=>e.kind),['visit','registered','whatsapp','web','opportunity','order','paid','refund']);
  assert.equal(view.first?.status,'matched');
  assert.doesNotMatch(JSON.stringify(view),/ctwa|private|fbcdn/);
  const html=renderToStaticMarkup(createElement(JourneyTimeline,{...locale,data:view}));
  assert.match(html,/WhatsApp 来信/);assert.match(html,/退款支付/);assert.match(html,/whatsapp%2Ft/);
  assert.doesNotMatch(html,/private/);
});

test('WIB cohort windows, refunds, replays, cross-ad returns and old purchases reconcile to every drilldown',()=>{
  const entries=[entry('a'),entry('a'),entry('a',false),entry('a',false,next,1),entry('a',false,next,1),entry('b'),entry('c'),entry('old',false),entry('early',true,source,-1),entry('late',true,source,2),
    entry('unknown',true,journeySource({})),entry('missing',true,{...source,adId:'1234'}),entry('bad',true,{...source,campaignId:'666'})];
  const orders=[order('a','one',1,1,800,next),order('a','one',1,1,800,next),order('a','two',3,4,200),order('b','three',7,7,900),order('c','past',-10,-10,50),order('c','four',4,4,0)];
  const outcomes=[{customer:'a',qualified:at(6)},{customer:'b',qualified:at(7)}];
  const report=projectJourneyReport(snapshot,{days:7,finance:true},entries,orders,outcomes,base+10*day);
  assert.equal(report.mature,true);
  const restricted=projectJourneyReport(snapshot,{days:7},entries,orders,outcomes,base+10*day);
  assert.ok(restricted.ads.every(a=>a.net===null));
  assert.deepEqual(report.evidence,{matched:8,conflicts:1,unmatched:1,unknown:1,withMedia:6,withPlacement:2});
  assert.deepEqual(report.ads.map(a=>journeySegments.map(k=>a[k])),[[3,1,1,2,1,0],[0,1,0,0,0,1]]);
  assert.equal(report.ads[0].net,1000);assert.equal(report.ads[1].linkedPaid,1);
  for(const row of report.ads)for(const segment of journeySegments){
    const detail=projectJourneyReport(snapshot,{days:7,adId:row.adId,segment},entries,orders,outcomes,base+10*day);
    assert.equal(detail.total,row[segment]);assert.equal(new Set(detail.members?.map(m=>m.id)).size,row[segment]);
  }
  const longer=projectJourneyReport(snapshot,{days:30,finance:true},entries,orders,outcomes,base+10*day);
  assert.equal(longer.mature,false);assert.equal(longer.ads[0].buyers,2);assert.equal(longer.ads[0].net,1900);
  const props={...locale,data:snapshot as any,rows:snapshot.ads as any,onSelect:()=>{}};
  const html=renderToStaticMarkup(createElement(JourneyTable,{...props,report}));
  assert.match(html,/0.01×/);
  assert.doesNotMatch(html,/版位汇总|广告详情/);
  assert.equal(html.match(/<table/g)?.length,1);
  const details=renderToStaticMarkup(createElement(SelectedAd,{...locale,row:second as any,match:report.ads[1],onSelect:()=>{}}));
  assert.match(details,/HSK 4 回访 1/);assert.match(details,/版位汇总/);
  const repeating={...report,ads:[{...report.ads[0],buyers:3,registeredBuyers:2},report.ads[1]]};
  const cost=renderToStaticMarkup(createElement(JourneyTable,{...props,report:repeating}));
  assert.match(cost,/Rp 33,333<\/td>/);
  assert.doesNotMatch(cost,/33,333\.3/);
  const usd=renderToStaticMarkup(createElement(JourneyTable,{...props,data:{...props.data,currency:'USD'},report:repeating}));
  assert.match(usd,/USD 33,333\.33<\/td>/);
  assert.doesNotMatch(usd,/×/);
  const interim=renderToStaticMarkup(createElement(JourneyTable,{...props,report:longer}));
  assert.match(interim,/暂不计算/);assert.doesNotMatch(interim,/×/);
});
test('same-time customer pages have stable boundaries, oversized reports fail closed',async()=>{
  const entries=Array.from({length:65},(_,i)=>entry(String(i)));
  const pages=[0,1,2].map(page=>projectJourneyReport(snapshot,{days:7,segment:'acquired',adId:ad.adId,page},entries,[],[],base+day));
  assert.deepEqual(pages.map(p=>p.members?.length),[30,30,5]);
  assert.equal(new Set(pages.flatMap(p=>p.members?.map(m=>m.id))).size,65);
  await assert.rejects(readJourneyReport({async query(){return {rows:Array(25001)}}},'dev',snapshot,{days:7,finance:true},base),{status:413});
});
test('report read limits order and qualified data to confirmed IDs and uses order facts independently of ad entries',async()=>{
  const db={async query(sql:string,args:any[]=[]){
    bindSql(sql,args);assert.match(sql,/^SELECT/);assert.match(sql,/identityLifecycle/);assert.equal(args[0],'dev');
    if(sql.includes('FROM whatsapp_messages'))return {rows:[{customer:'a',at_time:at(0),new_customer:1,referral:native,owner_name:'Ana',target_level:'HSK 1'}]};
    if(sql.includes('FROM meta_conversion_touches'))return {rows:[]};
    if(sql.includes('FROM enrollment_orders')){
      assert.match(sql,/own.lead_id=w.lead_id/);assert.match(sql,/enrollment_refund_returns/);
      assert.equal(args[3],'["a"]');return {rows:[{customer:'a',id:'o',created_at:at(1),paid_at:at(1),net:'25000',attribution:{reportedSource:{meta_ad_id:second.adId}}}]};
    }
    if(sql.includes('FROM consultation_records'))return {rows:[{customer:'a',qualified:at(1)}]};
    throw Error(sql);
  }};
  const report=await readJourneyReport(db,'dev',snapshot,{days:7,finance:true},base+10*day);
  assert.equal(report.ads[0].net,25000);assert.equal(report.ads[0].buyers,1);
  assert.equal(report.ads[0].qualified,1);assert.equal(report.ads[1].linkedPaid,1);
  const read=(operations:boolean)=>readJourneyReport(db,'dev',snapshot,{days:7,finance:true,operations,adId:ad.adId,segment:'buyers'},base+10*day);
  assert.doesNotMatch(JSON.stringify((await read(false)).members),/ownerName|targetLevel|Ana/);
  const [member]=(await read(true)).members!;
  assert.equal(member.ownerName,'Ana');assert.equal(member.targetLevel,'HSK 1');
});

test('explicit Graph read pins the account, dates, ad and creative, hides credentials and signed URLs, and never assigns placement to individuals',async t=>{
  const accountId=snapshot.accountId,token='synthetic-meta-journey';
  const directory=mkdtempSync(join(tmpdir(),'uper-meta-performance-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const file=join(directory,'keyring');
  createPrivateFile(file,JSON.stringify({environment:'dev',active:'test',keys:{test:randomBytes(32).toString('hex')}}));
  const previous=process.env;process.env={...previous,PORTAL_ENV:'dev',PORTAL_CREDENTIAL_KEYRING_FILE:file};
  t.after(()=>{process.env=previous;});
  const slot=credentialSlot('meta-ads','default');
  const version={...makeCredentialVersion(slot,metaAdsCredentialTarget(),{accountId,key:token}),metaAds:{accountId}};
  const db:CredentialClient={async query(sql){
    assert.match(sql,/SELECT state FROM integration_credentials/);
    return {rows:[{state:{revision:1,managed:true,active:version}}]};
  }};
  const row={account_id:accountId,ad_id:ad.adId,date_start:snapshot.from,date_stop:snapshot.to,
    publisher_platform:'instagram',platform_position:'story',spend:'12300',impressions:20,inline_link_clicks:'3'};
  let downloads=0;
  const request:typeof fetch=async (input,init)=>{
    const url=new URL(String(input));
    assert.equal(init?.redirect,'error');
    assert.ok(!url.href.includes(token));
    if(url.hostname==='scontent.test.fbcdn.net'){
      downloads++;assert.equal(init?.headers,undefined);
      return new Response('img',{headers:{'Content-Type':'image/jpeg'}});
    }
    assert.equal(url.hostname,'graph.facebook.com');assert.equal(init?.method,'GET');
    assert.equal((init?.headers as Record<string,string>).Authorization,'Bearer '+token);
    if(url.pathname.endsWith('/insights')){
      assert.equal(url.searchParams.get('breakdowns'),'publisher_platform,platform_position');
      return Response.json({data:[row]});
    }
    return Response.json({account_id:accountId,id:ad.adId,creative:{id:'1234567890',image_url:native.image_url,
      asset_feed_spec:{},object_story_spec:{video_data:{message:'Mandarin'}}}});
  };
  const parts=await journeyAdBreakdown(db,'dev',snapshot,ad.adId,request);
  assert.equal(parts[0].spend,12300*metaPerformanceMoney);assert.equal(parts[0].clicks,3);
  assert.equal(source.placement,undefined);
  const cr=await journeyCreative(db,'dev',snapshot,ad.adId,request);
  assert.ok(cr.hasPreview&&cr.multiple&&cr.video);assert.equal(cr.body,'Mandarin');
  assert.doesNotMatch(JSON.stringify(cr),/private|fbcdn|token/);
  assert.equal(await journeyCreativePreview(db,'dev',snapshot,ad.adId,'changed',request),undefined);
  assert.equal(downloads,0);
  assert.equal((await journeyCreativePreview(db,'dev',snapshot,ad.adId,cr.creativeId,request))?.body.toString(),'img');
  assert.equal(downloads,1);
  await assert.rejects(journeyCreative(db,'dev',{...snapshot,accountId:'1234567'},ad.adId,request),/report_invalid/);
  await assert.rejects(journeyCreative(db,'dev',snapshot,'999999',request),/report_invalid/);
  row.account_id='555555';
  await assert.rejects(journeyAdBreakdown(db,'dev',snapshot,ad.adId,request),/report_invalid/);
  row.account_id=accountId;row.date_start=snapshot.to;
  await assert.rejects(journeyAdBreakdown(db,'dev',snapshot,ad.adId,request),/report_invalid/);
  await assert.rejects(journeyCreative(db,'dev',snapshot,ad.adId,async()=>Response.json({error:{code:190}})),/token_rejected/);
});
test('historical account conflicts are excluded even if the ad ID is present',()=>{
  const s=journeySource({verifiedAccountId:'999999',parameters:{meta_ad_id:ad.adId}});
  const report=projectJourneyReport(snapshot,{days:7,finance:true},[entry('p',true,s)],[order('p','o',0,1,500,s)],[],base+day);
  assert.equal(report.evidence.conflicts,1);
  assert.equal(report.ads[0].linkedOrders,0);
  assert.equal(report.ads[0].acquired,0);
});
test('paid short links preserve the delivery platform without replacing the configured UTM, ambiguous placement fails closed',async()=>{
  const {campaignPromotionPath}=await import('../src/utils/campaignPromotion.ts');
  const link={id:'hsk1',source:'meta',medium:'paid_social',landingPath:'/chat',language:'zh'} as any;
  const path=(extra:string)=>new URL(campaignPromotionPath(link,'HSK',new URLSearchParams('utm_source=ig&meta_ad_id=12345&ad_placement=instagram_feed'+extra)),'https://portal.invalid');
  assert.equal(path('').searchParams.get('utm_source'),'meta');
  assert.equal(path('').searchParams.get('ad_site'),'ig');
  assert.equal(path('&ad_placement=facebook_feed').searchParams.has('meta_ad_id'),false);
});
test('scoped WhatsApp history generates its own media path and removes all ad evidence on transcript-only access',async t=>{
  const previous=process.env;process.env={...previous,PORTAL_ENV:'dev'};
  t.after(()=>{process.env=previous;});
  await import('./helpers/mockPortalDatabase.mjs');
  const {readReceptionHistory,restrictJourneyEvidence}=await import('../server/portal/receptionHistory.ts');
  const db={async query(sql:string,args:any[]=[]){
    bindSql(sql,args);
    if(sql.includes('whatsapp_billing_messages'))return {rows:[]};
    assert.ok(args.includes('thread'));
    return {rows:[{id:'m',direction:'in',kind:'text',data:{journeyNew:true,journey:{preview:'https://bad.example'},referral:native,
      enrollmentBrowseContext:{source:{first:native}}},body:'hello',sort_key:'m:m'}]};
  }};
  const {messages}=await readReceptionHistory(db,'whatsapp','thread');
  assert.match(messages[0].data.journey.preview,/^\/api\/crm\/reception\/whatsapp\/thread\/journey-media\/m\/image$/);
  assert.doesNotMatch(JSON.stringify(messages),/bad.example|private|journeyNew/);
  restrictJourneyEvidence(messages);
  assert.doesNotMatch(JSON.stringify(messages),/journey|referral|enrollmentBrowseContext|HSK 1/);
  assert.equal(messages[0].body,'hello');
});

test('follow-up lists use customer histories, exclude later progress and keep the original window intact',()=>{
  const entries=['ask','lateOrder','open','latePaid','direct','buyer','prior'].map((id,i)=>({...entry(id),businessNumber:'UP-'+i}));
  const outcomes=['ask','lateOrder','open','latePaid','buyer','prior'].map(customer=>({customer,qualified:at(1)}));
  const unpaid=(id:string,time:number)=>({...order(id,id,time,time,0),paid:''});
  const orders=[unpaid('open',3),unpaid('direct',2),unpaid('lateOrder',8),order('latePaid','late',1,9,1000),
    order('buyer','paid',1,2,800),order('prior','old',-1,-1,800)];
  const drill=(segment:'consultedOnly'|'orderedOnly',days=11)=>projectJourneyReport(snapshot,
    {days:7,adId:ad.adId,segment},entries,orders,outcomes,base+days*day);
  const ask=drill('consultedOnly'),open=drill('orderedOnly');
  assert.equal(ask.ads[0].qualified,6);
  assert.equal(ask.ads[0].registered,4);
  assert.equal(ask.ads[0].buyers,1);
  assert.deepEqual(ask.members?.map(m=>m.businessNumber),['UP-0']);
  assert.deepEqual(open.members?.map(m=>m.id),['direct','open']);
  assert.equal(ask.ads[0].consultedOnly,ask.total);
  assert.equal(open.ads[0].orderedOnly,open.total);
  assert.equal(drill('consultedOnly',6).total,2);
  assert.equal(drill('orderedOnly',6).total,3);
  const {from,to,days,asOf}=open;
  const report={from,to,days,asOf,channels:[{...open.ads[0],channel:'whatsapp'}]};
  const html=renderToStaticMarkup(createElement(JourneyTable,{...locale,report,dimension:'channel',onSelect:()=>{}}));
  assert.match(html,/全部新客 咨询未报名 1/);
  assert.match(html,/WhatsApp 咨询未报名 1"[^>]*>1<\/button> <span class="admin-count-rate-share">16.7%/);
  assert.match(html,/WhatsApp 报名未首购 2"[^>]*>2<\/button> <span class="admin-count-rate-share">50.0%/);
  assert.match(html,/占有效咨询/);assert.match(html,/占报名/);
  assert.match(html,/咨询未报名 1"[^>]*>.*?<strong>1<\/strong> <span class="admin-count-rate-share">16.7%/);
  assert.match(html,/报名未首购 2"[^>]*>.*?<strong>2<\/strong> <span class="admin-count-rate-share">50.0%/);
  assert.match(html,/报名 4"[^>]*>4<\/button> <span class="admin-count-rate-share">57.1%/);
  assert.match(html,/全部新客 报名未首购 2/);
  assert.doesNotMatch(html,/ROAS|净实收|首购成本|广告信息/);
});

test('operations review includes non-ad entries once, oldest first and discloses no financial or ad details',async()=>{
  const db={async query(sql:string,args:any[]=[]){
    bindSql(sql,args);if(!sql.includes('FROM portal_leads c'))assert.equal(args[0],'dev');assert.doesNotMatch(sql,/enrollment_refund_returns/);
    const row=(customer:string,d:number)=>({customer,business_number:'UP-'+customer,at_time:at(d),new_customer:1});
    if(sql.includes('FROM portal_leads c'))return {rows:[]};
    if(sql.includes('FROM whatsapp_messages'))return {rows:[row('one',0),row('two',0),{...row('old',1),new_customer:0}]};
    if(sql.includes('FROM meta_conversion_touches'))return {rows:[row('two',1),{...row('three',0),entry_data:native}]};
    if(sql.includes('FROM enrollment_orders'))return {rows:[{customer:'three',id:'o',created_at:at(1),paid_at:null}]};
    if(sql.includes('FROM consultation_records'))return {rows:[{customer:'one',qualified:at(2)},{customer:'two',qualified:at(1)}]};
    throw Error(sql);
  }};
  const result=await readChannelReview(db,'dev',{from:snapshot.from,to:snapshot.to},
    {days:7,channel:'whatsapp',segment:'consultedOnly',page:0},base+12*day);
  assert.deepEqual(result.channels.map(row=>row.acquired),[2,1]);
  assert.equal(result.channels[0].consultedOnly,2);assert.equal(result.channels[1].orderedOnly,1);
  assert.equal(result.total,2);assert.deepEqual(result.members?.map(m=>m.businessNumber),['UP-two','UP-one']);
  assert.doesNotMatch(JSON.stringify(result),/creative|net|adId|headline|source_id|spend|accountId/);
});

test('shared conversion cells distinguish missing data from zero and preserve the count action',()=>{
  assert.equal(adminCountRate(0,6),'0.0%');
  assert.equal(adminCountRate(6,6),'100.0%');
  assert.equal(adminCountRate(5,15),'33.3%');
  for(const base of [0,undefined,null,NaN,Infinity,-1])assert.equal(adminCountRate(0,base),'—');
  assert.equal(adminCountRate(9,2),'—');
  assert.equal(renderToStaticMarkup(createElement(AdminCountRate,{count:null,base:8})),'—');
  assert.match(renderToStaticMarkup(createElement(AdminCountRate,{count:0,base:0})),/>0 <span[^>]*>—/);
});

test('advertising rates share a cell with each count and totals use filtered new customers',()=>{
  const entries=[entry('one'),entry('two'),entry('three'),entry('four',true,next)];
  const report=projectJourneyReport(snapshot,{days:7},entries,[order('one','o',1,1,50)],[],base+12*day);
  const props={...locale,report,data:snapshot as any,onSelect:()=>{}};
  const render=(rows:any)=>renderToStaticMarkup(createElement(JourneyTable,{...props,rows}));
  const html=render(snapshot.ads);
  assert.match(html,/首购<\/span><div><strong>1<\/strong><small>25.0%/);
  assert.match(html,/data-segment="buyers"[^>]*><span class="admin-count-rate"><button[^>]+>1<\/button> <span class="admin-count-rate-share">33.3%<\/span><\/span><\/td>/);
  assert.match(html,/data-segment="buyers"[^>]*><span class="admin-count-rate">0 <span class="admin-count-rate-share">0.0%/);
  assert.match(render([ad]),/首购<\/span><div><strong>1<\/strong><small>33.3%/);
  assert.doesNotMatch(html,/净实收 · IDR|<th>ROAS/);
});

test('flow bands conserve identities even when registration skips an enquiry and first payment has no in-window order',()=>{
  const row={acquired:9,qualified:4,registered:5,buyers:3,qualifiedRegistered:2,registeredBuyers:2,consultedOnly:2,orderedOnly:3};
  const links=populationLinks(row);
  const stages=[9,4,5,3];
  for(let step=0;step<3;step++){
    const here=links.filter(l=>l.step===step);
    assert.equal(here.reduce((n,l)=>n+l.count,0),row.acquired);
    assert.equal(here.reduce((n,l)=>n+(l.from?l.count:0),0),stages[step]);
    assert.equal(here.reduce((n,l)=>n+(l.to?l.count:0),0),stages[step+1]);
    for(const endpoint of ['start','end'] as const){
      let upto=0;
      for(const link of [...here].sort((a,b)=>a[endpoint]-b[endpoint])){
        assert.equal(link[endpoint],upto);
        upto+=link.count;
      }
    }
  }
  assert.deepEqual(links.filter(l=>!l.from&&l.to).map(l=>l.count),[3,1]);
  assert.deepEqual(populationLinks({...row,registeredBuyers:4}),[]);
  assert.deepEqual(populationLinks(sumPopulation([])),[]);
});

test('ad groups and filtered member lists agree, including multiple visits, returns and a later registration',()=>{
  const different={...second,adsetId:'200002'};
  const ads=[ad,different,{...second,adId:'1209000000000000003',campaignId:'300002',adsetId:'200003'}];
  const third=journeySource({source_type:'ad',source_id:ads[2].adId});
  const entries=[entry('a'),entry('b',true,next),entry('a',true,next,1),entry('c',true,third),entry('return',false,next)];
  const orders=[order('a','paid',1,2,500),order('b','late',8,9,400)];
  const outcomes=[{customer:'b',qualified:at(1)},{customer:'c',qualified:at(1)}];
  const run=(filter:Parameters<typeof projectJourneyReport>[1])=>projectJourneyReport({...snapshot,ads},filter,entries,orders,outcomes,base+15*day);
  const report=run({days:7,finance:true});
  const campaigns=adPopulations(report,ads as any,'campaign');
  assert.deepEqual(campaigns.map(r=>[r.acquired,r.registered,r.buyers,r.consultedOnly,r.net]),[[2,1,1,0,500],[1,0,0,1,0]]);
  assert.equal(campaigns[0].spend,200000*metaPerformanceMoney);
  assert.equal(sumPopulation(campaigns).acquired,3);
  assert.equal(sumPopulation(campaigns).qualifiedRegistered,0);
  assert.equal(sumPopulation(campaigns).registeredBuyers,1);
  for(const dim of ['campaign','adset'] as const){
    for(const row of adPopulations(report,ads as any,dim)){
      for(const segment of ['acquired','qualified','registered','buyers','consultedOnly','orderedOnly'] as const){
        const page=run({days:7,rollup:true,campaign:row.campaign,adset:row.adset,segment});
        assert.equal(page.total,row[segment]);
        assert.equal(page.total,new Set(page.members?.map(m=>m.id)).size);
      }
    }
  }
  assert.deepEqual(run({days:7,rollup:true,segment:'consultedOnly'}).members?.map(m=>m.id),['c']);
  assert.equal(run({days:7,rollup:true,segment:'acquired',adset:'200002',campaign:'300002'}).total,0);
  assert.equal(adPopulations(run({days:7}),ads as any,'campaign')[0].net,null);
});

test('customer intent and ownership are exclusive, keep unknowns and never expose ad or finance fields',async()=>{
  const db={async query(sql:string,args:any[]=[]){
    bindSql(sql,args);
    assert.doesNotMatch(sql,/enrollment_refund_returns|enrollment_record_attribution/);
    const row=(customer:string)=>({customer,new_customer:1,at_time:at(0)});
    if(sql.includes('FROM portal_leads c'))return {rows:[]};
    if(sql.includes('FROM whatsapp_messages'))return {rows:[{...row('a'),owner_id:'42',owner_name:'Ana'},row('b')]};
    if(sql.includes('FROM meta_conversion_touches'))return {rows:[{...row('a'),at_time:at(1)},{...row('c'),target_level:'HSK 3'}]};
    if(sql.includes('FROM enrollment_orders'))return {rows:[{customer:'a',id:'p',created_at:at(1),paid_at:at(2)}]};
    if(sql.includes('AS interest_level'))return {rows:[
      {customer:'a',interest_level:['HSK 2','HSK 1','HSK 1'],interest_format:'["small","standard"]'},
      {customer:'a',interest_level:['HSK 4']},{customer:'b',interest_level:['free text'],interest_format:['standard','small']}
    ]};
    if(sql.includes('FROM consultation_records'))return {rows:[{customer:'a',qualified:at(1)},{customer:'b',qualified:at(1)}]};
    throw Error(sql);
  }};
  const read=(dimension:'level'|'owner'|'format'|'channel',channel='all')=>readChannelReview(db,'dev',snapshot,
    {days:7,dimension,channel,segment:'acquired',page:0},base+12*day);
  for(const d of ['channel','level','format','owner'] as const){
    const result=await read(d);
    assert.equal(result.total,3);
    assert.deepEqual(result.members?.map(m=>m.id),['a','b','c']);
    assert.equal(sumPopulation(result.channels).acquired,3);
    assert.equal(sumPopulation(result.channels).qualifiedRegistered,1);
    assert.equal(sumPopulation(result.channels).registeredBuyers,1);
    assert.doesNotMatch(JSON.stringify(result),/accountId|creative|net|adId|spend|free text/);
    for(const row of result.channels)assert.equal((await read(d,row.channel)).total,row.acquired);
  }
  assert.deepEqual((await read('level')).channels.map(r=>r.channel),['HSK 1+HSK 2','unknown','HSK 3']);
  assert.deepEqual((await read('format')).channels.map(r=>[r.channel,r.acquired]),[['small+standard',2],['unknown',1]]);
  assert.deepEqual((await read('owner')).channels.map(r=>[r.label,r.acquired]),[['Ana',1],[undefined,2]]);
  assert.equal((await read('owner','owner:missing')).total,0);
  assert.deepEqual((await read('channel')).members?.map(m=>[m.ownerName,m.targetLevel]),[['Ana',undefined],[null,undefined],[null,'HSK 3']]);
});

test('the same path filters apply before member pagination, including unrecorded and combined interests',async()=>{
  const db={async query(sql:string,args:any[]=[]){
    bindSql(sql,args);
    const web=(customer:string,source:any)=>({customer,at_time:at(0),new_customer:1,entry_data:source});
    const ig={parameters:{utm_source:'ig',meta_ad_id:ad.adId}};
    if(sql.includes('FROM portal_leads c'))return {rows:[]};
    if(sql.includes('FROM whatsapp_messages'))return {rows:[]};
    if(sql.includes('FROM meta_conversion_touches'))return {rows:[
      ...Array.from({length:32},(_,i)=>web('buyer-'+i,ig)),web('buyer-0',ig),
      web('fb',{parameters:{utm_source:'fb',meta_ad_id:ad.adId}}),web('another',{parameters:{utm_source:'ig',meta_ad_id:second.adId}}),
      web('direct',{}),web('conflict',{parameters:{utm_source:'ig',ad_site:'fb',meta_ad_id:ad.adId}}),
      {...web('direct',ig),at_time:at(1)},web('missing',{parameters:{meta_ad_id:'9000000'}})
    ]};
    if(sql.includes('FROM enrollment_orders'))return {rows:[
      ...Array.from({length:32},(_,i)=>({customer:'buyer-'+i,id:String(i),created_at:at(1),paid_at:at(3)})),
      {customer:'fb',id:'fb-order',created_at:at(1),paid_at:at(8)},
      {customer:'direct',id:'other-order',created_at:at(1),paid_at:at(2)}
    ]};
    if(sql.includes('AS interest_level')){
      assert.doesNotMatch(sql,/recommendations/);
      return {rows:[...Array.from({length:32},(_,i)=>({customer:'buyer-'+i,interest_level:['HSK 1'],interest_format:['small']})),
        {customer:'fb',interest_level:['HSK 1'],interest_format:['small']},
        {customer:'another',interest_level:['HSK 2','HSK 1'],interest_format:['standard','small','small']},
        {customer:'direct',interest_level:['HSK 4'],interest_format:'invalid'},{customer:'direct',interest_format:['one-on-one']}]};
    }
    if(sql.includes('MIN(q.first_qualified_at)'))return {rows:[{customer:'another',qualified:at(1)}]};
    throw Error(sql);
  }};
  const slice={origin:'Instagram',advert:ad.adId,level:'HSK 1',format:'small'};
  const opts={days:7 as const,dimension:'channel' as const,page:0};
  const now=base+14*day;
  const review=await readChannelReview(db,'dev',snapshot,{...opts,snapshot},now);
  const paths=review.paths!;
  assert.deepEqual(sumPopulation([...pathPopulations(paths).values()]),sumPopulation(review.channels));
  assert.equal(paths.reduce((n,p)=>n+p.count,0),37);
  assert.equal(paths.filter(p=>p.advert==='unmatched').reduce((n,p)=>n+p.count,0),2);
  assert.equal(paths.find(p=>p.advert==='none')?.format,'unknown');
  assert.equal(paths.find(p=>p.advert===second.adId)?.level,'HSK 1+HSK 2');
  assert.equal(paths.find(p=>p.advert===second.adId)?.format,'small+standard');
  assert.equal(paths.find(p=>p.origin==='Facebook')?.orderedOnly,0);
  assert.equal(paths.find(p=>p.origin==='Facebook')?.paid,false);
  assert.doesNotMatch(JSON.stringify(paths),/buyer-|fb-order|direct|businessNumber/);
  const withoutAds=await readChannelReview(db,'dev',snapshot,opts,now);
  assert.ok(withoutAds.paths?.every(p=>!('advert' in p)));
  assert.doesNotMatch(JSON.stringify(withoutAds),new RegExp(ad.adId));
  const chart=renderToStaticMarkup(createElement(JourneyTable,{...locale,report:review,data:snapshot as any,
    dimension:'path',rows:snapshot.ads as any,onSelect:()=>{}}));
  assert.equal(chart.match(/class="journey-column"/g)?.length,6);
  assert.equal(chart.match(/<table/g)?.length,1);
  assert.match(chart,/Instagram · HSK 1 · HSK 1 · 小班/);
  const marketing=await readJourneyReport(db,'dev',snapshot,opts,now);
  assert.equal(marketing.paths!.reduce((n,p)=>n+p.count,0),34);
  assert.equal(marketing.paths!.find(p=>matchesSlice(p,slice))?.count,32);
  const ids=new Set<string>();
  for(const page of [0,1]){
    const row={...opts,segment:'buyers' as const,slice,page};
    const byAd=await readJourneyReport(db,'dev',snapshot,{...row,rollup:true,campaign:ad.campaignId},now);
    const bySource=await readChannelReview(db,'dev',snapshot,{...row,snapshot,channel:'all'},now);
    assert.equal(bySource.total,32);assert.equal(byAd.total,32);
    assert.deepEqual(bySource.members!.map(m=>m.id),byAd.members!.map(m=>m.id));
    for(const m of byAd.members!)ids.add(m.id);
    assert.equal(bySource.paths,undefined);
  }
  assert.equal(ids.size,32);
  const empty=await readChannelReview(db,'dev',snapshot,{...opts,channel:'all',segment:'buyers',snapshot,slice:{...slice,origin:'Facebook'}},now);
  assert.equal(empty.total,0);
  assert.deepEqual(journeySlice(new URLSearchParams({path_level:'HSK 1+HSK 2',path_format:'small+standard'})),{level:'HSK 1+HSK 2',format:'small+standard'});
});

test('ribbon totals and highlighted subsets conserve real customers, including the grouped tail',()=>{
  const paths=Array.from({length:39},(_,i)=>({
    group:'web',origin:i%3?'Instagram':'Facebook',advert:String(i%8),level:'HSK '+(1+i%9),
    format:i%3?'small':'standard',registered:i%2===0,paid:i%6===0,count:i+1,qualified:0,consultedOnly:0,orderedOnly:0
  }));
  const {columns,unit,height,total}=layoutJourney(paths);
  assert.equal(columns.length,6);assert.ok(unit>0);
  const trace=traceJourney(columns,paths,{origin:'Facebook',format:'standard'});
  const chosen=paths.filter(p=>p.origin==='Facebook').reduce((n,p)=>n+p.count,0);
  assert.equal(traceJourney(columns,paths,{origin:'Facebook',format:'small'}).bands.size,0);
  for(const [i,col] of columns.entries()){
    assert.ok(col.nodes.length<=5);
    assert.equal(col.nodes.reduce((n,node)=>n+node.count,0),total);
    assert.equal(col.nodes.reduce((n,node)=>n+(trace.nodes.get(node)?.count??0),0),chosen);
    if(col.extra.length)assert.equal(col.nodes.at(-1)?.count,col.extra.reduce((sum,n)=>sum+n.count,0));
    if(i===columns.length-1)continue;
    assert.equal(col.bands.reduce((n,b)=>n+b.count,0),total);
    assert.equal(col.bands.reduce((n,b)=>n+(trace.bands.get(b)??0),0),chosen);
    for(const band of col.bands){
      assert.ok(Math.min(band.y1,band.y2)>=-1e-7);
      assert.ok(Math.max(band.y1,band.y2)+band.count*unit<height+1e-7);
      assert.ok((trace.bands.get(band)??0)<=band.count);
    }
    for(const n of col.nodes)assert.equal(col.bands.filter(b=>b.from===n).reduce((sum,b)=>sum+b.count,0),n.count);
    for(const n of columns[i+1].nodes)assert.equal(col.bands.filter(b=>b.to===n).reduce((sum,b)=>sum+b.count,0),n.count);
  }
  assert.equal(layoutJourney([]).columns.length,0);
  assert.equal(layoutJourney(paths.map(p=>({...p,advert:undefined}))).columns.length,5);
  const single=layoutJourney([paths[0]]);
  assert.equal(single.columns.at(-1)?.nodes[0].buyers,1);
});

test('the CRM roster retains manual and historical customers, without crediting later ads or inventing class intent',async()=>{
  const db={async query(sql:string,args:any[]=[]){
    bindSql(sql,args);
    if(sql.includes('FROM portal_leads c')){
      assert.match(sql,/identityMergedInto/);
      assert.match(sql,/identityLifecycle/);
      assert.match(sql,/MIN\(o.level\)=MAX\(o.level\)/);
      assert.equal(args.length,2);
      const created=(customer:string,entry_point:string,opportunity_level?:string,target_level?:string)=>
        ({customer,entry_point,opportunity_level,target_level,business_number:'Lead-'+customer,at_time:at(0)});
      return {rows:[created('manual','sales_manual','HSK 2'),created('wa','whatsapp'),
        created('existing','enrollment','HSK 3'),created('unlisted','private-source','HSK 4A','HSK 1'),
        created('multi','sales_manual')]};
    }
    if(sql.includes('FROM whatsapp_messages'))return {rows:[]};
    if(sql.includes('FROM meta_conversion_touches'))return {rows:[
      {customer:'existing',new_customer:1,entry_data:native,at_time:at(0)},
      {customer:'manual',new_customer:0,entry_data:native,at_time:at(1)}
    ]};
    if(sql.includes('FROM enrollment_orders'))return {rows:[
      {customer:'manual',id:'due',created_at:at(1),paid_at:null},
      {customer:'existing',id:'paid',created_at:at(1),paid_at:at(2)}
    ]};
    if(sql.includes('AS interest_level'))return {rows:[{customer:'existing',interest_level:['HSK 4B'],interest_format:['standard']}]};
    if(sql.includes('MIN(q.first_qualified_at)'))return {rows:[{customer:'multi',qualified:at(1)}]};
    throw Error(sql);
  }};
  const opts={days:7 as const,page:0,snapshot};
  const now=base+12*day;
  const review=await readChannelReview(db,'dev',snapshot,opts,now);
  const summary=sumPopulation(review.channels);
  assert.deepEqual([summary.acquired,summary.registered,summary.buyers,summary.orderedOnly,summary.consultedOnly],[5,2,1,1,1]);
  assert.equal(review.paths?.find(p=>p.origin==='manual'&&p.registered)?.advert,'none');
  assert.equal(review.paths?.find(p=>p.origin==='whatsapp')?.count,1);
  assert.equal(review.paths?.find(p=>p.origin==='unknown')?.level,'HSK 1');
  assert.equal(review.paths?.find(p=>p.advert===ad.adId)?.level,'HSK 4B');
  assert.equal(review.paths?.filter(p=>p.advert===ad.adId).length,1);
  const due=await readChannelReview(db,'dev',snapshot,{...opts,segment:'orderedOnly',channel:'manual',
    slice:{origin:'manual',advert:'none',level:'opportunity_HSK 2',format:'unknown'}},now);
  assert.deepEqual(due.members?.map(m=>m.businessNumber),['Lead-manual']);
  assert.doesNotMatch(JSON.stringify(review),/private-source|lead-manual/i);
  const levels=await readChannelReview(db,'dev',snapshot,{...opts,dimension:'level'},now);
  assert.equal(levels.channels.find(c=>c.channel==='opportunity_HSK 2')?.orderedOnly,1);
  assert.equal(sumPopulation(levels.channels).acquired,5);
  const html=renderToStaticMarkup(createElement(JourneyTable,{...locale,report:review,dimension:'path',onSelect:()=>{}}));
  assert.match(html,/销售手工录入/);
  assert.match(html,/HSK 2 · 商机/);
  assert.doesNotMatch(html,/sales_manual|private-source/);
});
