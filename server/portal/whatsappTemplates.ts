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

export async function readEnrollmentWhatsAppTemplateStatus(db:any,settings:import('../../src/utils/whatsapp.ts').WhatsAppSettings){
 const {enrollmentNoticeTemplateValid}=await import('../../src/utils/enrollmentWhatsAppNotifications.ts');
 const rows=(await db.query('SELECT name,language,status,category,data FROM whatsapp_templates WHERE environment=:p1 ORDER BY language,name',[waEnvironment()])).rows;
 return rows.map((r:any)=>({name:r.name,language:r.language,status:r.status,compatible:r.status==='APPROVED'&&r.category==='UTILITY'&&(['en','id','zh'] as const).some(lang=>r.language.startsWith(lang)&&enrollmentNoticeTemplateValid(r.data,settings.enrollmentOrigin,lang))}));
}
