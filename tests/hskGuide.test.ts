import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveSiteLanguage} from '../src/utils/siteLanguagePreference.ts';
import {publicFacultyIntro,publicFacultyName} from '../src/utils/crmFaculty.ts';
import {metadataWords,publicPages} from '../src/utils/siteMetadata.ts';
import {enrollmentCourseTitle} from '../src/utils/enrollmentCatalog.ts';
import {hskGuide,hskLearningTools} from '../src/data/hskGuide.ts';
import {courseEnrollmentPath,coursePath,publicCourseLevel,publicCourseLevels} from '../src/utils/publicDiscovery.ts';
import {promotionJourneyUrl} from '../src/utils/promotionNavigation.ts';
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

test('HSK shows the assessment release separately from planned tools and keeps the BLCU introduction',async()=>{
  const {readFileSync}=await import('node:fs');
  const copy=JSON.parse(readFileSync(new URL('../src/i18n/locales/routes/hsk.json',import.meta.url),'utf8'));
  assert.deepEqual(hskLearningTools.map(item=>[item.key,item.month,item.status]),[
    ['assessment','2026-09','released'],['path','2027-01','planned'],['tutor','2027-04','planned'],
  ]);
  assert.equal(copy.zh.team.title,'北语教研体系支持');
  assert.equal(copy.zh.methodology.title,'我们的教学方法');
  assert.equal(copy.zh.vision.title1+copy.zh.vision.title2,'语言AI的未来');
  assert.equal(copy.en.methodology.title,'Our Teaching Methods');
  assert.equal(copy.en.vision.title1+' '+copy.en.vision.title2,'The Future of AI in Language Learning');
  assert.equal(copy.en.team.title,'How BLCU shapes our courses');
  assert.equal(copy.id.methodology.title,'Metode Pengajaran Kami');
  assert.equal(copy.id.vision.title1+' '+copy.id.vision.title2,'Masa Depan AI dalam Pembelajaran Bahasa');
  assert.equal(copy.id.team.title,'Peran BLCU dalam Kursus Kami');
  for(const lang of ['zh','id','en']){
    const {team,vision,methodology}=copy[lang];
    assert.equal(new Set(methodology.items).size,4);
    assert.ok(vision.tag && vision.title1 && vision.title2 && vision.desc);
    assert.doesNotMatch(JSON.stringify(vision), /2025/);
    assert.match(team.desc,/BLCU/);
    assert.ok(team.label && team.partner && team.school);
    for(const {key,status} of hskLearningTools){
      assert.ok(vision[key].title && vision[key].desc);
      assert.match(vision[status],/\{\{month\}\}/);
    }
  }
});

test('HSK A1–B6 preserve language-specific wording and separate expertise from available levels',()=>{
  for(const language of ['zh','en','id'] as const){
    const guide=hskGuide[language];
    assert.equal(guide.intro.length,2);
    assert.match(guide.history,/1984.*1988.*1992/);
    assert.deepEqual(Object.keys(guide.levels),['1','2','3','4']);
    assert.equal(guide.uses.length,3);
    assert.equal(guide.strengths.length,3);
    assert.deepEqual(
      guide.people.map(([name])=>name),
      language==='zh'?['牟世荣教授','吴双教授','刘冰老师']:['Prof. Mou Shirong','Prof. Wu Shuang','Liu Bing'],
    );
    assert.match(hskFaqsByLang[language].find(item=>item.id==='hsk_q6')!.answer,/HSK 1.*4/);
    const seo=publicPages['/hsk'];
    const title=metadataWords(seo.title,language);
    assert.match(title,/HSK 1–4/);
    const publicClaims=[title,metadataWords(seo.description,language),guide.trust,guide.banner,...guide.strengths.flat(),...guide.people.flat()].join(' ');
    assert.doesNotMatch(publicClaims,/\bAI\b|智能|标准制定|制定.*考试标准|pakar standar|exam standard experts/i);
    for(const text of [guide.trust,guide.strengths[1][1],guide.banner]){
      assert.match(text,/北京语言大学|BLCU/);
      assert.match(text,/教学方法|metode pengajaran|teaching methods/);
    }
    assert.match(guide.banner,/HSK 1.*HSK 4/);
    for(const [index,years] of ['38','40','20'].entries()){
      assert.match(guide.people[index][1],new RegExp(years));
    }
    assert.match(guide.people[0][1],/副院长|Wakil Dekan|vice dean/i);
    assert.match(guide.people[1][1],/硕士生导师|mahasiswa magister|master’s supervisor/i);
    assert.match(guide.people[2][1],/HSK/);
    assert.match(guide.strip,/北语前教师|Former BLCU instructor|Mantan Pengajar BLCU/);
    assert.ok(guide.people.every(([name,role])=>name&&role));
  }
  for(const [,bio] of hskGuide.id.people.slice(0,2)) assert.match(bio,/profesor madya/i);
  for(const language of ['zh','id'] as const){
    const faq=hskFaqsByLang[language].find(item=>item.id==='hsk_q6')!;
    assert.match(faq.answer,/九级|sembilan level/);
    assert.match(faq.answer,/https:\/\/www\.chinesetest\.cn\/hsk/);
    assert.match(hskGuide[language].strengths[0][1],/HSK 1.*HSK 2–4/);
  }
  assert.match(hskGuide.en.levels[1],/^Very basic\./);
  assert.match(hskGuide.en.levels[2],/familiar topics/);
  assert.match(hskGuide.en.proof,/clear, easy-to-understand.*common benchmark/);
  assert.match(hskGuide.en.uses[0][1],/Requirements vary by program/);
});

test('public class titles include the explicit private format without guessing from other fields',()=>{
  const row={level:'HSK 3',format:'one-on-one'};
  assert.equal(enrollmentCourseTitle(row,'zh'),'HSK3 · 一对一');
  assert.equal(enrollmentCourseTitle(row,'id'),'HSK3 · Kelas privat');
  assert.equal(enrollmentCourseTitle({level:row.level},'zh'),'HSK3');
});

test('HSK detail and mobile enrollment links keep the selected level and source without filtering the general catalog',()=>{
  const incoming=new URLSearchParams('utm_source=demo&level=3&lang=en');
  for(const lang of ['zh','id'] as const){
    for(const level of publicCourseLevels){
      const path=courseEnrollmentPath(lang,publicCourseLevel(coursePath(level)));
      const target=new URL(promotionJourneyUrl(path,incoming,'website'),'https://example.test');
      assert.equal(target.pathname,'/enrollment');
      assert.deepEqual(target.searchParams.getAll('level'),[level]);
      assert.equal(target.searchParams.get('lang'),lang);
      assert.equal(target.searchParams.get('utm_source'),'demo');
    }
    for(const path of ['/','/hsk','/hsk/5','/about']){
      assert.equal(courseEnrollmentPath(lang,publicCourseLevel(path)),'/enrollment?lang='+lang);
    }
  }
});
