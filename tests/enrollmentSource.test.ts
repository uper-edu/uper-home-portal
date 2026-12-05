import assert from 'node:assert/strict';
import test from 'node:test';
import {enrollmentSourceAttribution,enrollmentSourceDisplay,enrollmentSourcesSummary,publicEnrollmentSource} from '../src/utils/enrollmentSource';
import {metaSource} from '../src/utils/metaConversions';
const query='utm_source=ig&utm_medium=paid_social&meta_campaign_id=111&meta_adset_id=222&meta_ad_id=333';
const raw=(q=query)=>({entry:'direct',verified:false,evidence:[...new URLSearchParams(q)].map(([key,value])=>({key,value}))});
test('direct entry does not hide a saved paid Instagram source; report match is a separate claim',()=>{
 const source=metaSource(query),a=enrollmentSourceAttribution(raw(),source,source)!;
 assert.equal(enrollmentSourceDisplay(a,'zh').label,'Instagram 广告');
 assert.equal(enrollmentSourceDisplay(a,'zh').status,'来源声明');
 a.advertising!.last={...source,status:'verified',verifiedAccountId:'1',verifiedAt:new Date().toISOString()};
 assert.equal(enrollmentSourceDisplay(a,'zh').status,'广告编号已匹配');
 assert.equal(enrollmentSourceDisplay(a,'en').label,'Instagram ad');
 assert.equal(enrollmentSourceDisplay(a,'id').label,'Instagram · iklan');
});
test('IDs do not prove Instagram or a paid click; browser matching data is never source evidence',()=>{
 assert.equal(enrollmentSourceDisplay(enrollmentSourceAttribution(raw('meta_ad_id=333')),'zh').label,'Meta');
 assert.equal(enrollmentSourceDisplay(enrollmentSourceAttribution(raw('fbclid=SECRET&fbc=SECRET&fbp=SECRET')),'zh').label,'未记录外部来源');
 assert.equal(enrollmentSourceDisplay(enrollmentSourceAttribution({entry:'website',verified:false}),'zh').label,'未记录外部来源');
 const projected=publicEnrollmentSource({...metaSource(query),payload:'secret',email:'person@example.com',evidence:[{key:'fbclid',value:'SECRET'},{key:'utm_source',value:'ig'}]});
 assert(!JSON.stringify(projected).includes('SECRET'));assert(!JSON.stringify(projected).includes('person@example.com'));
});
test('conflicting raw parameters cannot override a verified CRM promotion or inherit unrelated report matching',()=>{
 const a=enrollmentSourceAttribution({...raw(),verified:true,promotionId:'crm-1',promotionName:'Facebook official',source:'facebook'},null,metaSource(query))!;
 assert.equal(enrollmentSourceDisplay(a,'zh').label,'Facebook official');assert.equal(enrollmentSourceDisplay(a,'zh').status,'参数冲突');
 const duplicate=enrollmentSourceAttribution(raw(query+'&meta_ad_id=444'))!;
 assert.equal(enrollmentSourceDisplay(duplicate,'zh').status,'参数冲突');
 const other={...metaSource(query.replace('333','444')),status:'verified',verifiedAccountId:'1',verifiedAt:'2026-12-05'};
 assert.equal(enrollmentSourceDisplay(enrollmentSourceAttribution(raw(),null,other),'zh').status,'来源声明');
});
test('each enrollment keeps its own snapshot and multiple different sources remain visible',()=>{
 const a=enrollmentSourceAttribution(raw()),b=enrollmentSourceAttribution(raw('utm_source=google&utm_medium=cpc&meta_ad_id=444'));
 assert.equal(enrollmentSourcesSummary([a,b],'zh').label,'多个来源');
 assert.equal(enrollmentSourcesSummary([a,a],'zh').label,'Instagram 广告');
 assert.equal(enrollmentSourcesSummary([null],'zh').label,'未记录外部来源');
});
