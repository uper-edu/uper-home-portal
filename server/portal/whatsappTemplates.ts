import {readWhatsAppSettings,whatsAppCredential,waEnvironment} from './whatsappSettings.ts';
import {invalid} from './trustWorkflow.ts';
/** A complete snapshot replaces availability atomically; a partial/failed read changes nothing. */
export async function syncWhatsAppTemplates(db:any,actor:string,request:typeof fetch=fetch){
  const settings=await readWhatsAppSettings(db,true),key=await whatsAppCredential(db,settings);
  if(!key?.accessToken||!settings.wabaId)invalid('whatsapp_credential_required',409);
  const items:any[]=[];let after:string|undefined;
  for(let page=0;page<20;page++){
    const url=new URL('https://graph.facebook.com/'+settings.apiVersion+'/'+settings.wabaId+'/message_templates');
    url.searchParams.set('fields','name,language,status,category,components');url.searchParams.set('limit','100');
    if(after)url.searchParams.set('after',after);
    const response=await request(url,{headers:{Authorization:'Bearer '+key.accessToken},signal:AbortSignal.timeout(15000)});
    if(!response.ok)invalid('whatsapp_template_read_failed',409);
    const data=await response.json() as any;
    if(!Array.isArray(data.data))invalid('whatsapp_template_read_failed',409);
    items.push(...data.data);
    if(!data.paging?.next)break;
    if(typeof data.paging?.cursors?.after!=='string'||page===19)invalid('whatsapp_template_snapshot_incomplete',409);
    after=data.paging.cursors.after;
  }
  await db.query("UPDATE whatsapp_templates SET status='UNAVAILABLE' WHERE environment=:p1",[waEnvironment()]);
  for(const item of items){
    if(typeof item.name!=='string'||typeof item.language!=='string'||typeof item.status!=='string'||typeof item.category!=='string')invalid('whatsapp_template_read_failed',409);
    await db.query('INSERT INTO whatsapp_templates(environment,name,language,status,category,data,updated_at) VALUES(:p1,:p2,:p3,:p4,:p5,:p6,UTC_TIMESTAMP(6)) ON DUPLICATE KEY UPDATE status=:p4,category=:p5,data=:p6,updated_at=UTC_TIMESTAMP(6)',
      [waEnvironment(),item.name,item.language,item.status,item.category,item]);
  }
  await db.query('INSERT INTO portal_audit(actor,action,data) VALUES(:p1,:p2,:p3)',[actor,'whatsapp.templates.read',{count:items.length}]);
  return {count:items.length};
}

export function templateFields(data:any){
 const fields:{kind:'HEADER'|'BODY'|'FOOTER'|'BUTTON'|'URL';value:string}[]=[];
 for(const part of Array.isArray(data?.components)?data.components:[]){
  if(['HEADER','BODY','FOOTER'].includes(part?.type)&&typeof part.text==='string'&&part.text)fields.push({kind:part.type,value:part.text});
  if(part?.type==='BUTTONS'&&Array.isArray(part.buttons))for(const button of part.buttons){
   if(typeof button?.text==='string'&&button.text)fields.push({kind:'BUTTON',value:button.text});
   if(button?.type==='URL'&&typeof button.url==='string'&&button.url)fields.push({kind:'URL',value:button.url});
  }
 }
 return fields;
}

export async function readEnrollmentWhatsAppTemplateStatus(db:any,settings:import('../../src/utils/whatsapp.ts').WhatsAppSettings){
 const {enrollmentNoticeTemplateValid}=await import('../../src/utils/enrollmentWhatsAppNotifications.ts');
 const rows=(await db.query('SELECT name,language,status,category,data FROM whatsapp_templates WHERE environment=:p1 ORDER BY language,name',[waEnvironment()])).rows;
 return rows.filter((row:any)=>!['UNAVAILABLE','DELETED','PENDING_DELETION'].includes(row.status)).map((row:any)=>({
  name:row.name,language:row.language,status:row.status,category:row.category,fields:templateFields(row.data),
  compatible:row.status==='APPROVED'&&row.category==='UTILITY'&&(['en','id','zh'] as const).some(lang=>row.language.startsWith(lang)&&enrollmentNoticeTemplateValid(row.data,settings.enrollmentOrigin,lang))
 }));
}
