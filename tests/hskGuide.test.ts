import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveSiteLanguage} from '../src/utils/siteLanguagePreference.ts';
import {publicFacultyIntro,publicFacultyName} from '../src/utils/crmFaculty.ts';
import {hskGuide} from '../src/data/hskGuide.ts';
import {hskFaqsByLang} from '../src/data/hskFaqs.ts';

test('Indonesian is a scoped fallback below saved, promoted and explicit languages',()=>{
  for(const path of ['/','/hsk','/hsk/1','/hsk/2','/hsk/3','/hsk/4','/enrollment','/enrollment/class-id']){
    assert.equal(resolveSiteLanguage('',undefined,undefined,path),'id');
    assert.equal(resolveSiteLanguage('','zh',undefined,path),'zh');
    assert.equal(resolveSiteLanguage('','zh','en',path),'en');
    assert.equal(resolveSiteLanguage('?lang=id','zh','en',path),'id');
  }
  for(const path of ['/crm','/about','/hsk/5','/enrollment/mine','/enrollment/payment','/enrollment/assist','/enrollment/recover']){
    assert.equal(resolveSiteLanguage('',undefined,undefined,path),'en');
  }
  for(const query of ['?order=abc','?apply=1','?view=rules','?learnerPreview=1']){
    assert.equal(resolveSiteLanguage(query,undefined,undefined,'/enrollment/class-id'),'en');
  }
});

test('public display names combine only existing names, without duplicating Chinese',()=>{
  assert.equal(publicFacultyName({zh:'阮老师',id:'Ruan Laoshi'}),'Ruan Laoshi (阮老师)');
  assert.equal(publicFacultyName({zh:'阮老师'}),'阮老师');
  assert.equal(publicFacultyName({en:'Cindy'}),'Cindy');
  assert.equal(publicFacultyName({en:'Ruan Laoshi (阮老师)',zh:'阮老师'}),'Ruan Laoshi (阮老师)');
  assert.deepEqual(publicFacultyIntro({zh:'阮老师',id:'Ruan Laoshi'},12),{
    zh:'阮老师是北京语言大学（BLCU）前教师，有12年汉语教学经验。',
    en:'Ruan Laoshi (阮老师) is a former instructor at Beijing Language and Culture University (BLCU) with 12 years of experience teaching Mandarin.',
    id:'Ruan Laoshi (阮老师) adalah mantan pengajar Beijing Language and Culture University (BLCU) dengan pengalaman 12 tahun mengajar bahasa Mandarin.',
  });
  assert.equal(publicFacultyIntro({zh:'牟世荣教授',id:'Mou Shirong'},12).zh,
    '牟世荣教授是北京语言大学（BLCU）前教师，有12年汉语教学经验。');
  assert.deepEqual(publicFacultyIntro({zh:'阮老师',id:'Ruan Laoshi'},undefined),{});
});

test('HSK A1–B6 preserve language-specific wording and separate expertise from available levels',()=>{
  for(const language of ['zh','en','id'] as const){
    const guide=hskGuide[language];
    assert.equal(guide.intro.length,3);
    assert.match(guide.intro.join(' '),/1984.*1988.*1992/);
    assert.deepEqual(Object.keys(guide.levels),['1','2','3','4']);
    assert.equal(guide.uses.length,3);
    assert.equal(guide.strengths.length,3);
    assert.equal(guide.people.length,4);
    assert.match(hskFaqsByLang[language].find(item=>item.id==='hsk_q6')!.answer,/HSK 1.*4/);
    assert.ok(guide.seoTitle);
    assert.doesNotMatch(guide.seoTitle+' '+guide.seoDescription,/AI|智能/i);
  }
  assert.equal(hskGuide.zh.trust,'课程体系由北京语言大学（BLCU）研发。');
  assert.equal(hskGuide.id.trust,'Kurikulum dikembangkan oleh Beijing Language and Culture University (BLCU).');
  assert.equal(hskGuide.id.strip,'Kurikulum dikembangkan oleh BLCU. Beberapa kelas diajar oleh mantan pengajar BLCU.');
  assert.equal(hskGuide.zh.strip,hskGuide.zh.trust);
  assert.match(hskGuide.zh.strengths[2][1],/HSK 6各个级别。\n团队教师擅长听力/);
  assert.equal(hskGuide.id.strengths[2][0],'Pakar standar ujian HSK ikut mengembangkan kurikulum kami');
  assert.match(hskGuide.en.levels[1],/^Very basic\./);
  assert.match(hskGuide.en.levels[2],/familiar topics/);
  assert.match(hskGuide.en.proof,/clear, easy-to-understand.*common benchmark/);
  assert.match(hskGuide.en.uses[0][1],/Requirements vary by program/);
});
