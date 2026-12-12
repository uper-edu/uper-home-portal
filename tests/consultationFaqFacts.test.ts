import test from 'node:test';
import assert from 'node:assert/strict';
import {hskFaqsByLang} from '../src/data/hskFaqs';
import {publicPromotionJourneyUrl} from '../src/utils/promotionNavigation';
import {enrollmentConsultationPolicy} from '../server/portal/enrollmentConsultationPolicy';
import {UPER_KNOWLEDGE_BASE} from '../src/data/knowledgeBase';
test('FAQ class and teacher explanation links to current tuition instead of maintaining a second price table',()=>{
 for(const lang of ['zh','en','id']){const faq=hskFaqsByLang[lang].find(r=>r.id==='hsk_q53')!;assert.ok(faq.answer.includes('](/enrollment)'));assert.ok(faq.answer.includes('](/hsk)'));assert.ok(!faq.answer.includes('|')&&!/1[,.]150[,.]000|2[,.]100[,.]000|50[,.]000/.test(faq.answer));const assessment=hskFaqsByLang[lang].find(r=>r.id==='hsk_q23')!;assert.ok(assessment.answer.includes('/chat/session?workspace=assessment'));assert.ok(hskFaqsByLang[lang].find(r=>r.id==='hsk_q54')!.answer.includes('id=51336724'));}
});
test('FAQ course and assessment links keep the current campaign without manufacturing another source',()=>{
 const params=new URLSearchParams('utm_source=meta&utm_medium=paid_social&utm_campaign=SYNTHETIC&meta_ad_id=123&lang=zh');
 for(const path of ['/enrollment','/hsk','/chat/session?workspace=assessment']){const target=new URL(publicPromotionJourneyUrl(path,params),'https://uperedu.com');assert.equal(target.searchParams.get('utm_campaign'),'SYNTHETIC');assert.equal(target.searchParams.get('meta_ad_id'),'123');if(path.includes('workspace'))assert.equal(target.searchParams.get('workspace'),'assessment');}
});
test('enrollment advice separates new guest submissions, contact prefill and authorized old records',()=>{
 assert.ok(enrollmentConsultationPolicy.includes('without first verifying email'));assert.ok(enrollmentConsultationPolicy.includes('does not verify ownership'));assert.ok(enrollmentConsultationPolicy.includes('completeness aid'));assert.ok(enrollmentConsultationPolicy.includes('not another payment'));assert.ok(!enrollmentConsultationPolicy.includes('Email verification is required before using the applicable form'));
 assert.ok(!UPER_KNOWLEDGE_BASE.includes('Officially implemented globally on 31 January 2026'));assert.ok(!UPER_KNOWLEDGE_BASE.includes('Standard packages secure complete tuition'));
});

 test('FAQ and shared consultation guidance carry the confirmed teacher commitment without inventing qualifications',async()=>{
 const {readFileSync}=await import('node:fs');const chatCourseContentInstruction=readFileSync(new URL('../server/portal/chatCourseContent.ts',import.meta.url),'utf8');
 const expected={zh:['HSK1由本土印尼双语教师授课','HSK2及以上由中国教师授课'],en:['HSK 1 is taught by local Indonesian bilingual teachers','HSK 2 and above are taught by teachers from China'],id:['HSK 1 diajar oleh guru bilingual lokal Indonesia','HSK 2 dan seterusnya diajar oleh guru dari Tiongkok']};
 for(const lang of ['zh','en','id'] as const){const faq=hskFaqsByLang[lang].find(f=>f.id==='hsk_q53')!;for(const phrase of expected[lang])assert.ok(faq.answer.includes(phrase));assert.ok(faq.answer.includes('10–15')&&faq.answer.includes('4–6'));assert.ok(!faq.answer.includes('BLCU'));const timing={zh:['工作日晚间班','周末班'],en:['weekday evening','weekend classes'],id:['malam pada hari kerja','akhir pekan']};for(const phrase of timing[lang])assert.ok(faq.answer.includes(phrase));}
 for(const phrase of expected.en){assert.ok(chatCourseContentInstruction.includes(phrase));assert.ok(UPER_KNOWLEDGE_BASE.includes(phrase));}
});
