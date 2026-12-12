import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyWhatsAppSettings} from '../src/utils/whatsapp.ts';
import {readEnrollmentWhatsAppTemplateStatus,templateFields} from '../server/portal/whatsappTemplates.ts';

test('template preview preserves raw copy values but not examples, credentials or button payloads',()=>{
 const text='  Halo {{1}}, 👋\n中文 & {{2}}  ';
 const url='https://example.org/{{1}}?a=%20&b={{2}}';
 const fields=templateFields({token:'private',components:[
  {type:'HEADER',text:'标题'},{type:'BODY',text,example:{body_text:['private']}},
  {type:'FOOTER',text:'Footer'},{type:'BUTTONS',buttons:[{type:'URL',text:'查看',url},{type:'QUICK_REPLY',text:'OK',payload:'private'}]}
 ]});
 assert.deepEqual(fields,[{kind:'HEADER',value:'标题'},{kind:'BODY',value:text},{kind:'FOOTER',value:'Footer'},
  {kind:'BUTTON',value:'查看'},{kind:'URL',value:url},{kind:'BUTTON',value:'OK'}]);
 assert.deepEqual(templateFields({components:[null,{type:'HEADER',example:'private'}]}),[]);
});

test('admin snapshot separates languages and excludes unavailable versions without approving rejected templates',async context=>{
 const prior=process.env.PORTAL_ENV;
 process.env.PORTAL_ENV='dev';
 context.after(()=>{if(prior===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=prior;});
 const rows=['APPROVED','PENDING','REJECTED','UNAVAILABLE','PENDING_DELETION','DELETED'].map((status,index)=>({
  status,name:'notice',language:['id','en','zh_CN','de','fr','es'][index],category:'MARKETING',data:{components:[{type:'BODY',text:status}]}
 }));
 const result=await readEnrollmentWhatsAppTemplateStatus({query:async()=>({rows})},emptyWhatsAppSettings());
 assert.deepEqual(result.map(item=>[item.language,item.status,item.compatible]),[['id','APPROVED',false],['en','PENDING',false],['zh_CN','REJECTED',false]]);
});
