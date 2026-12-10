// Generated CRM projection of the canonical Growth Bible; never a second editable policy.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=fileURLToPath(new URL('../',import.meta.url));
const sourcePath='docs/growth-bible.html',source=fs.readFileSync(path.join(root,sourcePath),'utf8').replace(/\r\n?/g,'\n');
const start=source.indexOf('<div class="gb27-policy" data-gb27-lang="0"');
const end=source.indexOf('<div class="gb27-policy" data-gb27-lang="1"',start);
if(start<0||end<0)throw Error('Growth Bible Chinese consultation chapter missing');
let body=source.slice(source.indexOf('>',start)+1,end).replace(/<\/div>\s*$/,'');
const prefix='crm-guide-marketing-playbook-consultation-';
const names=new Map([...body.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],prefix+m[1].replace(/^gb27-policy-/,'').replace(/^consultation-/,'').replace(/-0$/,'')]));
const headings=[...body.matchAll(/<h3 id="([^"]+)">([^<]+)<\/h3>/g)].map(m=>({id:names.get(m[1]),title:m[2]}));
if(headings.length<20||!names.has('gb27-policy-human-support-sop-0'))throw Error('Incomplete Growth Bible chapter');
body=body.replace(/\bid="([^"]+)"/g,(_m,id)=>'id="'+names.get(id)+'" tabindex="-1"')
 .replace(/href="#[^"]+"/g,m=>{const id=m.slice(7,-1);return 'href="#'+(names.get(id)??'crm-guide-marketing-playbook')+'"';})
 .replace(/href="(?!https:\/\/|#)[^"]+"/g,'href="#crm-guide-marketing-playbook"')
 .replace(/<h3\b/g,'<h5').replace(/<\/h3>/g,'</h5>').replace(/<h4\b/g,'<h6').replace(/<\/h4>/g,'</h6>')
 .replace(/class="scroll"/g,'class="table-wrap" tabindex="0" aria-label="可横向滚动的数据表"').replace(/<table>/g,'<table class="crm-doc-table">');
if(/<(?:script|iframe|form)\b/i.test(body)||/file:\/\//i.test(body))throw Error('Unsafe handbook projection');
const toc='<p><strong>本章内容：</strong>'+headings.map(h=>'<a href="#'+h.id+'">'+h.title+'</a>').join(' · ')+'</p>';
const chapter={key:'marketing-playbook-sec-14',title:'课程咨询、推荐与报名衔接规范',source:{path:sourcePath,sha256:createHash('sha256').update(source).digest('hex'),contractVersion:'consultation-v3',generator:'scripts/crm-consultation-policy.mjs'},html:toc+'\n'+body+'\n'};
const out=path.join(root,'src/components/crm/marketingPlaybook.json'),content=JSON.parse(fs.readFileSync(out,'utf8')),index=content.sections.findIndex(s=>s.key===chapter.key);
if(process.argv.includes('--check')){if(index<0||JSON.stringify(content.sections[index])!==JSON.stringify(chapter))throw Error('CRM consultation projection is stale; run node scripts/crm-consultation-policy.mjs');}
else {if(index<0)content.sections.push(chapter);else content.sections[index]=chapter;fs.writeFileSync(out,JSON.stringify(content,null,2)+'\n');}
console.log(JSON.stringify({source:sourcePath,chapter:14,sections:headings.length,check:process.argv.includes('--check')}));
