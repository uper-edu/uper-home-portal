import test from 'node:test';import assert from 'node:assert/strict';
import {consultationFactText,consultationNextStepText,consultationServiceStatusText} from '../src/utils/consultationPresentation';
import {customerEnrollmentProgress} from '../src/utils/crmEnrollmentProgress';
test('optional services report their actual state without claiming delivery',()=>{
 assert.match(consultationServiceStatusText('simulated','zh')!,/仅模拟.*未实际发送/);
 assert.match(consultationServiceStatusText('requested','zh')!,/待处理.*尚未发送/);
 for(const kind of ['answer','class_watch']){
  const current={kind,channel:'current'};
  assert.equal(consultationServiceStatusText('requested','zh',current,true),'已收到请求，顾问会在这里回复。');
  for(const state of ['requested','reply_saved','delivered'])assert.equal(consultationServiceStatusText(state,'zh',current),undefined);
  assert.match(consultationServiceStatusText('requested','zh',{kind,channel:'email'})!,/尚未发送/);
 }
 assert.match(consultationServiceStatusText('queued','zh')!,/排队/);
 assert.match(consultationServiceStatusText('accepted','zh')!,/已受理.*尚未确认送达/);
 assert.match(consultationServiceStatusText('unknown','zh')!,/无法确认.*不要重复提交/);
 assert.match(consultationServiceStatusText('confirm_pending','zh')!,/未启用/);
 assert.match(consultationServiceStatusText('completed','zh')!,/此对话.*无需站外发送/);
 assert.match(consultationServiceStatusText('failed','zh')!,/失败/);
 for(const language of ['zh','en','id']){
  assert.equal(new Set(['simulated','requested','queued','sending','accepted','unknown','confirm_pending','confirmed','completed','failed','cancelled'].map(state=>consultationServiceStatusText(state,language))).size,11);
  for(const state of ['offered','declined','stopped','unknown_future_state'])assert.equal(consultationServiceStatusText(state,language),undefined);
 }
});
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
