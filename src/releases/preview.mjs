import {readFileSync, mkdirSync, writeFileSync, copyFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const folder=fileURLToPath(new URL('.',import.meta.url));
const output=process.argv[2] ? join(process.argv[2],'releases') : join(folder,'../../build/dev/web/releases');
const notes=JSON.parse(readFileSync(join(folder,'notes.json'),'utf8')).sort((left,right)=>right.id.localeCompare(left.id));
const escape=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const seen=new Set();
const announcementHeadings={zh:'UPER 系统更新',en:'UPER Production Release',id:'Pembaruan Sistem UPER'};
const announcementLinks={
  zh:'更多操作说明和使用示例，请查看本次更新详情。',
  en:'For step-by-step instructions and examples, see the full release notes.',
  id:'Baca catatan rilis lengkap untuk melihat langkah-langkah dan contoh penggunaan.',
};

function readAnnouncement(stamp,locale){
  const file=join(folder,stamp,'announcement.'+locale+'.md');
  const body=readFileSync(file,'utf8').replaceAll('\r\n','\n').trim();
  const sections=body.split(/^### /m);
  const introduction=sections.shift().trim();
  const summary=sections.at(-1)?.split(/^---$/m).at(1)?.trim();
  if(!introduction || /^# /m.test(body) || !summary || sections.some((section,index)=>
    !section.startsWith((index+1)+'. ') || !/^- \S/m.test(section)
  ))throw Error('Expected an introduction, numbered sections with bullets and a closing summary in '+file);
  return body;
}

for(const note of notes){
  const stamp=note.id;
  const instant=new Date(stamp.replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)$/,'$1-$2-$3T$4:$5:$6Z'));
  if(seen.has(stamp)||!/^\d{14}$/.test(stamp)||!Number.isFinite(+instant)||instant.toISOString().replace(/\D/g,'').slice(0,14)!==stamp)throw Error(`Invalid or duplicate timestamp: ${stamp}`);
  seen.add(stamp);
  if(note.fullAnnouncement===true){
    note.announcements=Object.fromEntries(Object.keys(announcementHeadings).map(locale=>[locale,readAnnouncement(stamp,locale)]));
  }
  for(const [locale,content] of Object.entries({zh:note.zh,en:note.en,id:note.indonesian})){
    const article=readFileSync(join(folder,stamp,locale+'.md'),'utf8').trim();
    if(!article.startsWith('# ')||content?.length!==2||content.some(value=>!value.trim()))throw Error(`Incomplete translation: ${stamp}`);
    content.push(article);
  }
}
mkdirSync(output,{recursive:true});
for(const file of ['style.css','controls.js'])copyFileSync(join(folder,file),join(output,file));
for(const language of ['zh','en','id']){
  const languages={en:'EN',id:'ID',zh:'中文'};
  const localized=(note,locale=language)=>locale==='id'?note.indonesian:note[locale];
  const text=(chinese,translation,indonesian)=>({zh:chinese,en:translation,id:indonesian})[language];
  const url=(stamp='index',locale=language)=>stamp+(locale==='zh'?'':'-'+locale)+'.html';
  const date=id=>id.replace(/^(....)(..)(..)(..)(..)(..)$/, '$1.$2.$3　$4:$5:$6');
  const heading=text('更新中心','Release notes','Catatan rilis');
  const archive=notes.map((note,index)=>{
    const title=escape(localized(note)[0]);
    const items=note.notice[language].map(point=>`<li>${escape(point)}</li>`).join('');
    return `<a class="entry" href="${url(note.id)}" data-search="${escape(localized(note).flat().join(' '))}">
      <time>${date(note.id)}</time><div>${index===0?`<div class="tags"><b>${text('最新','Latest','Terbaru')}</b></div>`:''}<h2>${title}</h2><ol>${items}</ol></div><i>↗</i></a>`;
  }).join('');
  const home=`<section class="cover"><small>UPER　/　RELEASE NOTES</small><h1>${text('系统更新记录','Product updates','Pembaruan produk')}</h1><p>${text('了解每次更新对你工作的影响。','See what changed and what to do next.','Lihat perubahan dan langkah yang perlu Anda lakukan.')}</p></section>
    <div class="tools"><input type="search" aria-label="${text('搜索更新','Search updates','Cari pembaruan')}" placeholder="${text('搜索更新内容…','Search updates…','Cari pembaruan…')}"></div>
    ${archive}<p hidden id="empty">${text('没有找到相关更新，请更换关键词。','No matches. Try another keyword.','Tidak ada hasil. Coba kata kunci lain.')}</p>`;
  for(const note of [null,...notes]){
    const [title,summary,article]=note?localized(note):[heading,'UPER'];
    const notice=note&&Object.keys(languages).map(locale=>{
      const points=note.notice[locale];
      if(!points.length||points.length!==note.notice.zh.length||points.some(point=>!point.trim()))throw Error(`Incomplete notice: ${note.id} ${locale}`);
      const brief=points.map((point,index)=>`${index+1}. ${point}`).join('\n');
      const guide={zh:'各部门的操作步骤和注意事项，请点击下方链接查看：',en:'For team instructions and important reminders, open the full notice below:',id:'Untuk panduan tiap tim dan hal yang perlu diperhatikan, buka tautan berikut:'};
      const day=new Date(Date.UTC(Number(note.id.slice(0,4)),Number(note.id.slice(4,6))-1,Number(note.id.slice(6,8))));
      const stamp=locale==='zh'?`${day.getUTCFullYear()} 年 ${day.getUTCMonth()+1} 月 ${day.getUTCDate()} 日`:day.toLocaleDateString({en:'en-US',id:'id-ID'}[locale],{dateStyle:'long',timeZone:'UTC'});
      if(note.fullAnnouncement===true){
        const heading='# '+announcementHeadings[locale]+' · '+stamp;
        return {brief:[heading,note.announcements[locale],announcementLinks[locale]].join('\n\n'),path:url(note.id,locale)};
      }
      const name={zh:'UPER 系统更新',en:'UPER System Update',id:'Pembaruan Sistem UPER'}[locale];
      return {brief:'📣 **'+name+' · '+stamp+'**\n\n'+brief+'\n\n'+guide[locale],path:url(note.id,locale)};
    });
    const body=!note?home:`<article><a class="back" href="${url()}">←　${text('全部更新','All updates','Semua pembaruan')}</a>
      <div class="actions"><button id="notice" data-notice="${escape(JSON.stringify(notice))}">${text('复制通告','Copy notice','Salin pengumuman')}</button><button id="link">${text('复制链接','Copy link','Salin tautan')}</button><output></output></div>
      <div class="full-notice">${renderToStaticMarkup(createElement(Markdown,{remarkPlugins:[remarkGfm],skipHtml:true},article))}</div></article>`;
    writeFileSync(join(output,url(note?.id)),`<!doctype html><html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${escape(title)} · UPER</title><meta property="og:title" content="${escape(title)}"><meta property="og:description" content="${escape(summary)}"><link rel="stylesheet" href="style.css"><script defer src="controls.js"></script></head>
    <body><header><nav><a href="${url()}"><strong>UPER</strong> ${heading}</a><div class="languages">${Object.entries(languages).map(([code,label])=>`<a lang="${code}" class="lang" href="${url(note?.id,code)}" ${code===language?'aria-current="page"':''}>${label}</a>`).join('')}</div></nav></header><main>${body}</main><footer>UPER Education　 /　 ${text('通告时间','Notice time','Waktu pengumuman')} UTC+8</footer></body></html>`);
  }
}
