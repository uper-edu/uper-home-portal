import {test} from 'node:test';
import assert from 'node:assert/strict';
import {conversionCustomTimeRange,conversionPresetTimeRange,conversionWibTimeInput,conversionStage,conversionConversationThreads,conversionDisplayIdentity,conversionDisplayOrder,conversionScatterPoints,boundConversionRange,conversionPointDiameter,conversionPointTime,consultationStatedLevels,confirmedConversionOutbound,uniqueConversionOrigins,conversionDayMs,conversionWindowMs,
  type ConversionEvidenceInput,type ConversionOrder,type ConversionThread} from '../src/utils/consultationConversion.ts';
const first=Date.parse('2026-12-01T16:59:59Z'),now=first+11*conversionDayMs;
const order=(extra:Partial<ConversionOrder>={}):ConversionOrder=>({
  id:'test-order',created:first+1000,currentPaid:true,closed:false,paid:first+conversionWindowMs,...extra,
});
const evidence=(extra:Partial<ConversionEvidenceInput>={}):ConversionEvidenceInput=>({
  first,now,qualified:first+500,identity:true,linkedAt:first+800,finance:true,orders:[order()],...extra,
});

test('168 hours is inclusive and payment after the window changes only current progress',()=>{
  assert.equal(conversionStage(evidence(),'seven'),'paid');
  const late=evidence({orders:[order({paid:first+conversionWindowMs+1})]});
  assert.equal(conversionStage(late,'seven'),'order');
  assert.equal(conversionStage(late,'current'),'paid');
});
test('pre-enquiry orders never convert a cohort and a verified payment before a refund stays historic',()=>{
  assert.equal(conversionStage(evidence({orders:[order({created:first-1})]}),'current'),'linked');
  const refunded=evidence({orders:[order({closed:true,currentPaid:false})]});
  assert.equal(conversionStage(refunded,'current'),'closed');
  assert.equal(conversionStage(refunded,'seven'),'paid');
});
test('unknown historic evidence and restricted finances do not become assumed conversions',()=>{
  assert.equal(conversionStage(evidence({orders:[order({paid:undefined})]}),'seven'),'unknown');
  assert.equal(conversionStage(evidence({orders:[],linkedAt:undefined}),'seven'),'unknown');
  assert.equal(conversionStage(evidence({orders:[],linkedAt:first+conversionWindowMs+1}),'seven'),'anonymous');
  assert.equal(conversionStage(evidence({finance:false}),'current'),'order');
  assert.equal(conversionStage(evidence({finance:false}),'seven'),'order');
});
test('missing V3, explicit negative, and pending are distinct without hiding known orders or backdating decisions',()=>{
  const pending=evidence({orders:[],qualified:undefined});
  assert.equal(conversionStage({...pending,v3State:'missing'},'current'),'missing_v3');
  assert.equal(conversionStage({...pending,v3State:'missing'},'seven'),'missing_v3');
  assert.equal(conversionStage(pending,'current'),'unqualified');
  const negative={...pending,v3State:'not_qualified' as const,v3DecisionAt:first+500};
  assert.equal(conversionStage(negative,'current'),'not_qualified');
  assert.equal(conversionStage(negative,'seven'),'not_qualified');
  assert.equal(conversionStage({...negative,v3DecisionAt:first+conversionWindowMs+1},'seven'),'unqualified');
  assert.equal(conversionStage(evidence({v3State:'missing',qualified:undefined}),'current'),'paid');
  assert.equal(conversionStage(evidence({v3State:'missing',qualified:undefined}),'seven'),'paid');
  const statuses=['missing_v3','not_qualified','unqualified'] as const;
  const threads=statuses.map((stage):ConversionThread=>({id:stage,channel:'web',group:'same-verified-customer',day:'2026-12-01',
    first,last:first,recent:1,stages:{current:stage,seven:stage},source:'organic',observing:false,risk:'normal'}));
  const points=conversionScatterPoints(threads,threads,'current');
  assert.deepEqual(points.map(point=>point.stage),statuses);
  assert.ok(points.every(point=>!point.isLead&&point.threads.length===1&&point.recent===1));
});
test('deduplicates only a confirmed customer group, retains both conversations and never guesses using the source',()=>{
  const row=(id:string,channel:'web'|'whatsapp',group:string):ConversionThread=>({id,channel,group,day:'2026-12-01',first,last:first,
    recent:2,stages:{current:'linked',seven:'linked'},source:'unknown',observing:false,risk:'normal'});
  const unassessed={...row('old','web','confirmed'),stages:{current:'missing_v3',seven:'missing_v3'} as const};
  const threads=[row('a','web','confirmed'),row('b','whatsapp','confirmed'),row('c','web','web/c'),row('c','whatsapp','wa/c'),unassessed];
  const points=conversionScatterPoints(threads,threads,'current');
  assert.equal(points.filter(point=>point.isLead).length,3);
  assert.equal(points.length,4);
  assert.deepEqual(points.find(point=>point.id==='web/old')?.threads,[unassessed]);
  assert.deepEqual(points.find(p=>p.id==='confirmed')?.threads.map(t=>t.id),['a','b']);
  assert.equal(points[0].shape,'both');
  assert.equal(conversionScatterPoints(threads.slice(0,1),threads,'current')[0].shape,'both');
});
test('an order has at most one origin and conflicting origins are withheld',()=>{
  assert.deepEqual(uniqueConversionOrigins([{order:'one',thread:'web/a'},{order:'one',thread:'web/a'},
    {order:'two',thread:'web/a'},{order:'two',thread:'whatsapp/a'}]),[{order:'one',thread:'web/a'}]);
});



test('the two time axes diverge only when a later display or delivery is confirmed',()=>{
  const latest=first+100;
  for(const out of [undefined,latest,latest-1,now+1,NaN])assert.equal(confirmedConversionOutbound(latest,now,out),undefined);
  assert.equal(confirmedConversionOutbound(latest,now,latest+1),latest+1);
  assert.deepEqual(conversionPointTime({latest,outbound:latest+1},'inbound'),{at:latest,actor:'customer'});
  assert.deepEqual(conversionPointTime({latest,outbound:latest+1},'conversation'),{at:latest+1,actor:'uper'});
  assert.deepEqual(conversionPointTime({latest,outbound:0},'conversation'),{at:latest,actor:'customer'});
});

test('point area increases on each distinct message count and remains bounded',()=>{
  assert.equal(conversionPointDiameter(0),6);
  let prior=0;
  for(let count=0;count<=120;count++){
    const current=conversionPointDiameter(count);
    assert.ok(current>prior && current<23);
    prior=current;
  }
});

test('a confirmed peer outside the selected cohort enriches time and level without becoming a selected row',()=>{
  const base:ConversionThread={id:'a',channel:'web',group:'confirmed',first,last:first+2,day:'2026-12-01',
    recent:1,levels:['HSK 1'],risk:'support',stages:{current:'linked',seven:'linked'},source:'organic',observing:false};
  const peer={...base,id:'b',channel:'whatsapp' as const,first:first-500,last:first+10,outbound:first+20,recent:3,
    levels:consultationStatedLevels({fact:{certainty:'stated',value:['HSK 2','HSK 2','Other']}})};
  const [point]=conversionScatterPoints([base],[base,peer],'current');
  assert.deepEqual(point.threads,[base]);
  assert.equal(point.first,peer.first);
  assert.equal(point.latest,peer.last);
  assert.equal(point.outbound,peer.outbound);
  assert.equal(point.shape,'both');
  assert.equal(point.recent,4);
  assert.equal(point.risk,'support');
  assert.equal(point.levelGroup,'multiple');
  assert.deepEqual(point.levels,['HSK 1','HSK 2']);
  assert.deepEqual(consultationStatedLevels({fact:{certainty:'recommended',value:['HSK 1']}}),[]);
});

test('panning clamps to the data range without changing the visible span',()=>{
  const day=conversionDayMs,limits=[0,7*day] as const;
  assert.deepEqual(boundConversionRange([-day,day],limits),[0,2*day]);
  assert.deepEqual(boundConversionRange([6*day,8*day],limits),[5*day,7*day]);
  assert.deepEqual(boundConversionRange([day,3*day],limits),[day,3*day]);
});

test('a narrow time selection still has a readable range and stays within its axis',()=>{
  const minute=60_000;
  assert.deepEqual(boundConversionRange([29*minute,30*minute],[0,30*minute]),[15*minute,30*minute]);
  assert.deepEqual(boundConversionRange([0,minute],[0,4*minute]),[0,4*minute]);
});

test('preview and evidence select the order relevant to the displayed payment window',()=>{
  const paidInSeven=order({id:'verified-in-window',closed:true,currentPaid:false,amounts:{due:920_000,received:920_000}});
  const paidLater=order({id:'verified-after-window',created:first+2*conversionDayMs,paid:first+8*conversionDayMs,
    amounts:{due:2_376_000,received:2_376_000}});
  const unpaid=order({id:'waiting-payment',created:first+5*conversionDayMs,currentPaid:false,paid:undefined,
    amounts:{due:2_760_000,received:0}});
  const orders=[paidInSeven,paidLater,unpaid];
  assert.equal(conversionDisplayOrder(orders,first,now,'seven',true).order?.id,paidInSeven.id);
  assert.deepEqual(conversionDisplayOrder(orders,first,now,'current',true).amounts,paidLater.amounts);
  assert.deepEqual(conversionDisplayOrder([unpaid],first,now,'current',true).amounts,unpaid.amounts);
  assert.equal(conversionDisplayOrder(orders,first,now,'current',false).amounts,undefined);
});

test('an order created after seven days is labelled separately without changing the seven-day stage',()=>{
  const newOrder=order({created:first+8*conversionDayMs,currentPaid:false,paid:undefined,amounts:{due:920_000,received:460_000}});
  const caseData=evidence({orders:[newOrder]});
  assert.equal(conversionStage(caseData,'seven'),'linked');
  assert.deepEqual(conversionDisplayOrder([newOrder],first,now,'seven',true).amounts,{due:920_000,received:460_000,afterWindow:true});
  assert.equal(conversionDisplayOrder([newOrder],first,now,'seven',false).order,undefined);
});

test('a cross-channel point uses the order on the conversation responsible for its displayed stage',()=>{
  const linked:ConversionThread={id:'a',channel:'web',group:'confirmed',first,last:first+2,day:'2026-12-01',
    recent:1,risk:'support',stages:{current:'order',seven:'order'},source:'organic',observing:false,
    orderAmounts:{current:{due:2_760_000,received:0}}};
  const paid:ConversionThread={...linked,id:'b',channel:'whatsapp',stages:{current:'paid',seven:'paid'},
    orderAmounts:{current:{due:920_000,received:920_000}}};
  const [point]=conversionScatterPoints([linked,paid],[linked,paid],'current');
  assert.equal(point.shape,'both');
  assert.equal(point.stage,'paid');
  assert.equal(point.orderThread,'whatsapp/b');
  assert.deepEqual(point.orderAmounts,paid.orderAmounts?.current);
  const [restricted]=conversionScatterPoints([linked],[linked,paid],'current');
  assert.equal(restricted.orderThread,'web/a');
  assert.deepEqual(restricted.orderAmounts,linked.orderAmounts?.current);
});

test('only confirmed identities provide names or masked contacts to the overview',()=>{
  const phone='+1 415-555-0132', email='nadia@example.test';
  assert.equal(conversionDisplayIdentity({confirmed:false,name:'Nadia',phone,email}),undefined);
  assert.deepEqual(conversionDisplayIdentity({confirmed:true,name:'Nadia',phone,email}),{name:'Nadia',contact:'WhatsApp ····0132'});
  assert.deepEqual(conversionDisplayIdentity({confirmed:true,name:'Anonymous visitor',email}),{name:undefined,contact:'n•••@example.test'});
  assert.deepEqual(conversionDisplayIdentity({confirmed:true,name:phone}),{name:undefined,contact:'WhatsApp ····0132'});
  assert.deepEqual(conversionDisplayIdentity({confirmed:true,name:email}),{name:undefined,contact:'n•••@example.test'});
});

test('conversation shortcuts select the latest visible thread independently for each available channel',()=>{
  const selected:ConversionThread={id:'recent-web',channel:'web',group:'confirmed',first,last:first+20,day:'2026-12-01',
    recent:1,risk:'normal',stages:{current:'linked',seven:'linked'},source:'organic',observing:false};
  const earlier={...selected,id:'older-web',last:first};
  const whatsapp={...selected,id:'recent-wa',channel:'whatsapp' as const};
  assert.deepEqual(conversionConversationThreads([earlier,whatsapp,selected]).map(row=>row.id),[selected.id,whatsapp.id]);
  const [point]=conversionScatterPoints([selected],[selected,whatsapp],'current');
  assert.equal(point.shape,'both');
  assert.deepEqual(conversionConversationThreads(point.threads),[selected]);
});


test('hourly presets use WIB midnight and preserve the moving six-hour window across midnight',()=>{
  const now=Date.parse('2026-12-12T02:10:00+07:00');
  const extent=[Date.parse('2026-12-09T00:00:00+07:00'),now] as const;
  assert.deepEqual(conversionPresetTimeRange('today',now,extent),[Date.parse('2026-12-12T00:00:00+07:00'),now]);
  assert.deepEqual(conversionPresetTimeRange('six_hours',now,extent),[Date.parse('2026-12-11T20:10:00+07:00'),now]);
  assert.deepEqual(conversionPresetTimeRange('six_hours',now,[now-3_600_000,now]),[now-3_600_000,now]);
  const midnight=Date.parse('2026-12-12T00:00:00+07:00');
  assert.deepEqual(conversionPresetTimeRange('today',midnight+1,extent),[midnight,midnight+1]);
});

test('custom chart range accepts exact WIB minutes and rejects incomplete or invalid windows',()=>{
  const from='2026-12-12T09:00',to='2026-12-12T11:30';
  const start=Date.parse(from+'+07:00'),end=Date.parse(to+'+07:00');
  const extent=[start-3_600_000,end+3_600_000] as const;
  assert.equal(conversionWibTimeInput(start),from);
  assert.deepEqual(conversionCustomTimeRange(from,to,extent),{range:[start,end]});
  assert.deepEqual(conversionCustomTimeRange(to,from,extent),{issue:'reversed'});
  assert.deepEqual(conversionCustomTimeRange(from,'2026-12-12T09:01',extent),{issue:'too_short'});
  assert.deepEqual(conversionCustomTimeRange(from,'2026-12-12T13:00',extent),{issue:'outside'});
  assert.deepEqual(conversionCustomTimeRange('2026-02-30T09:00',to,extent),{issue:'incomplete'});
});
