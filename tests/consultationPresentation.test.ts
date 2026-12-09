import test from 'node:test';import assert from 'node:assert/strict';
import {consultationFactText,consultationNextStepText} from '../src/utils/consultationPresentation';
import {customerEnrollmentProgress} from '../src/utils/crmEnrollmentProgress';
test('a monthly budget retains its amount and explicit unit in every presentation language',()=>{
 for(const [lang,unit]of [['zh','每月'],['en','per month'],['id','per bulan']]){const text=consultationFactText('budget',{maximum:800000,currency:'IDR',unit:'month'},lang);assert.ok(text.includes(unit));assert.match(text,/800[,.]000/);assert.match(text,/IDR/);assert.doesNotMatch(text,/whole course|全课程|seluruh kursus/);}
});
test('schedule presentation preserves the stated local clock and never invents a zone',()=>{
 const value={days:[6,7],earliest:'19:00',latestEnd:'20:00'};assert.equal(consultationFactText('schedule',value,'zh'),'周六/周日 · 19:00–20:00');assert.doesNotMatch(consultationFactText('schedule',value,'en'),/WIB|UTC|Jakarta/);assert.equal(consultationFactText('start','after my holiday','en'),'after my holiday');
});
test('a confirmed enrolment replaces an older generic enquiry suggestion without hiding current unpaid work',()=>{
 const paid={id:'paid',kind:'order',state:'paid'},unpaid={id:'new',kind:'order',state:'awaiting_payment'};
 const before=JSON.stringify(paid),value={nextAction:'continue'};
 for(const lang of ['zh','en','id']){
  const confirmed=consultationNextStepText(value,customerEnrollmentProgress([paid],[]),lang);
  assert.ok(confirmed);assert.notEqual(confirmed,consultationNextStepText(value,null,lang));
  assert.notEqual(confirmed,consultationNextStepText(value,customerEnrollmentProgress([paid,unpaid],[]),lang));
 }
 assert.match(consultationNextStepText(value,customerEnrollmentProgress([paid],[]),'zh')!,/报名已确认/);
 assert.match(consultationNextStepText(value,customerEnrollmentProgress([paid,unpaid],[]),'zh')!,/付款/);
 assert.equal(JSON.stringify(paid),before);
});
test('contact restriction, specific unresolved questions and historical orders retain their own meaning',()=>{
 const progress=customerEnrollmentProgress([{id:'paid',kind:'order',state:'paid'}],[]);
 assert.match(consultationNextStepText({nextAction:'continue',invitation:{state:'stopped'}},progress,'zh')!,/停止联系/);
 assert.match(consultationNextStepText({nextAction:'confirm_answer'},progress,'zh')!,/具体问题/);
 assert.equal(consultationNextStepText({nextAction:'compare'},customerEnrollmentProgress([{id:'old',kind:'order',state:'ended'}],[]),'zh'),'帮助比较班次');
});
