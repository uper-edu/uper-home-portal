import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readPublicHomeContent, isEnrollmentProgram } from '../server/publicHomeContent.ts';
import { emptyPublicHomeContent, featuredHomeClasses } from '../src/utils/publicHomeContent.ts';
import type { PublicEnrollmentClass } from '../src/utils/enrollmentCatalog.ts';
import { renderPublicDocument } from '../server/publicPageRenderer.tsx';
import { mountMetadataHtml, mountMetadataHeaders } from '../server/siteMetadata.ts';
import { mountPublicDiscoveryRoutes } from '../server/publicDiscoveryRoutes.ts';

const row = (id:string, level:PublicEnrollmentClass['level'] = 'HSK 1'):PublicEnrollmentClass => ({
  id, level, format:'standard', period:'weekday-evening', firstLesson:'2026-12-18T19:00', timeZone:'Asia/Jakarta',
  schedule:'Fri 19:00', sessions:23, minutes:45, price:920000, standardPrice:1150000, opened:false,
  availability:'available', classSize:{maximum:15,usualMinimum:10}, teacherType:'foreign',
});
const collections = {
  campaigns:[{_id:'c',title:'Public campaign',subtitle:'Public invitation',slug:'event',image:{asset:{url:'https://assets.example/c.webp'}},_cmsVersion:5,internal:'SECRET'}, {title:'Hidden',isActive:false}],
  news:[{_id:'n',title:'Public news',slug:{current:'public-news'},publishedAt:'2026-12-01',images:['https://assets.example/n.webp'],internal:'SECRET'}, {title:'Unlinked'}],
  studentStories:[{_id:'s',name:'Public alumnus',school:'School',quote:'Published learning experience',image:'javascript:SECRET',internal:'SECRET'}],
  trendingPrograms:[{_id:'old',category:'📚 HSK',title:'OLD CLASS TITLE',link:'/hsk',price:'OLD PRICE'},
    {_id:'cs',category:'CSCA',title:'Public CSCA',link:'/csca',price:'Rp 123',image:'https://assets.example/p.webp'},
    {_id:'bad',title:'Invalid',link:'javascript:SECRET'}, {_id:'hidden',title:'Hidden program',link:'/csca',isActive:false}],
};
const native = {async execute(sql:string, params?:any[]) {
  assert.equal(sql,'SELECT items,items_text FROM cms_collections WHERE name=?');
  return [[{items_text:JSON.stringify(collections[params![0]])}]];
}};

test('homepage reader exposes published public fields and excludes stale Enrollment facts and unsafe links', async () => {
  const result=await readPublicHomeContent(native);
  assert.equal(result.campaigns.length,1);
  assert.equal(result.news.length,1);
  assert.deepEqual(result.news[0].slug,{current:'public-news'});
  assert.equal(result.campaigns[0].image,'https://assets.example/c.webp');
  assert.equal(result.stories[0].image,'');
  assert.equal(result.programs.length,1);
  assert.equal(result.programs[0].meta.price,'Rp 123');
  assert.doesNotMatch(JSON.stringify(result),/SECRET|_cmsVersion|OLD PRICE|OLD CLASS TITLE|Hidden/);
  for(const item of [{category:'HSK'}, {category:'📚 HSK'}, {link:'/hsk/4?lang=id'}, {link:'https://uperedu.com/enrollment?level=1'}]) assert.equal(isEnrollmentProgram(item),true);
  assert.equal(isEnrollmentProgram({category:'CSCA',link:'/csca'}),false);
  await assert.rejects(readPublicHomeContent({execute:async()=>[[{items_text:'broken'}]]}));
});

test('homepage initial HTML contains public news, campaign, story and canonical class facts with ordinary journey links',async()=>{
  const home={...await readPublicHomeContent(native),classes:[row('first'),row('later'),row('second','HSK 2'),row('four-a','HSK 4A'),row('four-b','HSK 4B')]};
  assert.deepEqual(featuredHomeClasses(home.classes).map(x=>x.id),['first','second','four-a']);
  const html=await renderPublicDocument({path:'/',lang:'zh',courses:[],home},'utm_source=instagram&meta_ad_id=123');
  for(const text of ['Public news','Public campaign','Published learning experience','Public CSCA','近期 HSK 在线班次','920,000']) assert.ok(html.includes(text),text);
  assert.match(html,/href="\/news\/public-news"/);
  assert.match(html,/href="\/campaign\/event"/);
  assert.match(html,/\/enrollment\/first\?lang=zh&amp;utm_source=instagram&amp;meta_ad_id=123/);
  assert.doesNotMatch(html,/OLD CLASS TITLE|OLD PRICE|enrollment\/later|Verified Student/);
  const paused=await renderPublicDocument({path:'/',lang:'zh',courses:[],home:{...home,classes:[]}});
  assert.doesNotMatch(paused,/近期 HSK 在线班次|enrollment-class-card|920,000|OLD PRICE/);
  assert.match(paused,/Public news/);
});

test('public homepage API and HTML do not vary by learner cookie; failures close without stale facts',async()=>{
  const dir=await fs.mkdtemp(join(tmpdir(),'uper-public-home-'));
  await fs.writeFile(join(dir,'index.html'),'<html><head><!-- UPER_METADATA_START --><!-- UPER_METADATA_END --></head><body><div id="root"></div></body></html>');
  const app=express();let fail=false;
  const home=async()=>{if(fail)throw Error('PRIVATE SQL SECRET');return {...emptyPublicHomeContent(),classes:[row('current')]};};
  const db={query:async()=>({rows:[]})};
  mountMetadataHeaders(app);
  mountPublicDiscoveryRoutes(app,db,native,{home});
  mountMetadataHtml(app,dir,native,{courses:async()=>[],catalog:async()=>[],home});
  const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+(server.address() as any).port;
  try{
    for(const path of ['/api/public/home','/?lang=zh']){
      const bodies=[];
      for(const customer of ['PRIVATE_A','PRIVATE_B']){
        const response=await fetch(base+path,{headers:{cookie:'uper_visitor='+customer}});
        assert.equal(response.status,200);assert.equal(response.headers.get('set-cookie'),null);
        assert.match(response.headers.get('cache-control')!,/no-store/);
        const body=await response.text();assert.doesNotMatch(body,/PRIVATE_A|PRIVATE_B/);bodies.push(body);
      }
      assert.equal(bodies[0],bodies[1]);
    }
    fail=true;
    for(const path of ['/api/public/home','/?lang=zh']){
      const response=await fetch(base+path);assert.equal(response.status,503);
      assert.doesNotMatch(await response.text(),/PRIVATE SQL|SECRET|920,000|enrollment-class-card/);
    }
  }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));await fs.rm(dir,{recursive:true,force:true});}
});
