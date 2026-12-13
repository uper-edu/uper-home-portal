import {reportHttpFailure} from '../failures.ts';
import {whatsAppReturnPage} from './whatsappReturnPage.ts';
import {mountWhatsAppBillingRoutes} from './whatsappBillingRoutes.ts';
import {whatsappTemplateDefinition} from '../../src/utils/whatsappTemplate.ts';
import {publicWhatsAppContact,publicWhatsAppDestination} from './publicWhatsAppEntry.ts';
import {publishReceptionChange} from './receptionEvents.ts';
import {whatsAppTemplateText} from '../../src/utils/whatsapp.ts';
import {whatsAppEnrollmentLinks,whatsAppProgress} from './whatsappMetrics.ts';
import {syncWhatsAppTemplates,readEnrollmentWhatsAppTemplateStatus} from './whatsappTemplates.ts';
import {readWhatsAppMedia} from './whatsappMedia.ts';
import {whatsAppAdIndex,whatsAppSourceProjection,whatsAppSourcePlatform,whatsAppMessageProjection} from './whatsappAttribution.ts';
import {createHash} from 'node:crypto';
import {createWhatsAppEntry} from './whatsappEntry.ts';
import type {Express,Request,Response} from 'express';
import {platform,allowed,type Employee} from './identity.ts';
import {isAiAdministrator} from '../../src/utils/aiServicePolicy.ts';
import {validMutationOrigin} from './accessTransport.ts';
import {invalid,operation} from './trustWorkflow.ts';
import {pool,tx} from './store.ts';
import {readWhatsAppSettings,saveWhatsAppSettings,whatsAppCredential,waEnvironment} from './whatsappSettings.ts';
import {waConversationAccess,whatsappAction,whatsappReply,canWhatsAppReply} from './whatsappConversations.ts';
import {createWhatsAppEnrollmentContext} from './whatsappEnrollment.ts';
import {canonicalIdentity} from './identityConsolidation.ts';
import {canClaimRecord,permittedRecord} from '../../src/utils/accessControl.ts';
const wrap=(fn:(q:Request,r:Response)=>Promise<unknown>)=>(q:Request,r:Response)=>void fn(q,r).catch(e=>{
  reportHttpFailure(e,'whatsappRoutes');
  r.status(e.status??503).json({error:e.status&&e.status<500?e.message:'whatsapp_service_unavailable'});
});
async function actor(q:Request,admin=false):Promise<Employee>{
  const e=await platform.authenticate(q);
  if(!e)invalid('login_required',401);
  if(e.active===false||!(admin?isAiAdministrator(e):e.permissions.includes('crm.read')))invalid('whatsapp_forbidden',403);
  if(q.method!=='GET'&&q.method!=='HEAD'&&!validMutationOrigin(q))invalid('whatsapp_origin_forbidden',403);
  return e;
}
export async function listWhatsAppConversations(db:any,e:Employee,query:Record<string,any>={}){
  const page=Math.max(0,Math.min(Number(query.page)||0,100000)),search=String(query.search??'').trim().toLowerCase().slice(0,191);
  const rows=(await db.query(`SELECT c.*,l.profile,
    (SELECT MAX(m.claimed_at) FROM whatsapp_messages m WHERE m.environment=c.environment AND m.conversation_id=c.id AND m.direction='out' AND m.state IN ('accepted','sent','delivered','read')) AS last_reply,(SELECT m.body FROM whatsapp_messages m WHERE m.environment=c.environment AND m.conversation_id=c.id AND m.direction<>'note' ORDER BY m.created_at DESC,m.id DESC LIMIT 1) AS last_body,
    (SELECT COUNT(*) FROM whatsapp_messages m WHERE m.environment=c.environment AND m.conversation_id=c.id AND m.direction='in' AND m.created_at>COALESCE((SELECT p.last_seen_at FROM whatsapp_read_positions p WHERE p.environment=c.environment AND p.conversation_id=c.id AND p.employee_id=:p2),'1970-01-01')) AS unread
    FROM whatsapp_conversations c JOIN portal_leads l ON l.id=c.lead_id WHERE c.environment=:p1 ORDER BY c.last_inbound_at,c.id`,[waEnvironment(),e.id])).rows;
  for(const row of rows)if(row.profile.identityMergedInto){const root=await canonicalIdentity(db,row.lead_id);row.profile=root?.profile??{owner:'unavailable'};}
  const visible=rows.filter((r:any)=>allowed(e,r.profile)&&(!query.control||query.control==='active'&&r.control!=='closed'||query.control===r.control)&&
    (!query.owner||query.owner==='me'&&r.owner_id===e.id||query.owner==='unassigned'&&!r.owner_id)&&
    (!query.lead||r.lead_id===query.lead||r.profile.id===query.lead)&&
    (!query.source||whatsAppSourcePlatform(r.source)===query.source)&&
    (!search||[r.profile.fullName,r.profile.email,r.profile.whatsapp,r.last_body].some(v=>String(v??'').toLowerCase().includes(search))));
  visible.sort((a:any,b:any)=>Number(a.control!=='waiting')-Number(b.control!=='waiting')||Number(b.unread)-Number(a.unread)||String(a.last_inbound_at).localeCompare(String(b.last_inbound_at)));
  const adIndex=await whatsAppAdIndex(db,waEnvironment());
  const metrics={conversations:visible.length,contacts:new Set(visible.map((r:any)=>r.lead_id)).size,
    waiting:visible.filter((r:any)=>r.control==='waiting').length,ai:visible.filter((r:any)=>r.control==='ai').length,
    human:visible.filter((r:any)=>r.control==='human').length,unanswered:visible.filter((r:any)=>!r.last_reply||new Date(r.last_reply)<new Date(r.last_inbound_at)).length,qualified:visible.filter((r:any)=>r.profile.whatsappQualification==='qualified').length};
  const progress=await whatsAppProgress(db,e,visible.map((r:any)=>r.id));
  return {items:visible.slice(page*50,(page+1)*50).map((r:any)=>({...r,source:whatsAppSourceProjection(r.source,adIndex),contact_name:r.profile.fullName,canReply:canWhatsAppReply(e,r.profile)||canClaimRecord(e,r.profile)})),total:visible.length,page,metrics:{...metrics,...progress}};
}
export function mountWhatsAppRoutes(app:Express,visitor?:(q:Request,r:Response)=>Promise<{id:string}>){
  mountWhatsAppBillingRoutes(app);
  app.get('/api/public/whatsapp/website',wrap(async(q,r)=>{
    const query=new URL(q.originalUrl,'https://entry.invalid').searchParams;
    const returning=query.has('returnContext')?{returnContext:query.getAll('returnContext').length===1?query.get('returnContext'):'invalid'}:undefined;
    r.set('Cache-Control','no-store').json(await publicWhatsAppContact(pool,returning));
  }));
  app.get('/go/whatsapp/website',wrap(async(q,r)=>{
    if(!visitor)invalid('whatsapp_entry_unavailable',503);
    const owner=await visitor!(q,r),query=new URL(q.originalUrl,'https://entry.invalid').searchParams,input=Object.fromEntries(query);
    if(query.has('returnContext')&&query.getAll('returnContext').length!==1)input.returnContext='invalid';
    let result;try{result=await tx(db=>publicWhatsAppDestination(db,owner.id,input,q));}
    catch(error){
      if((error as Error).message!=='whatsapp_return_unavailable'||!q.accepts('html'))throw error;
      const settings=await readWhatsAppSettings(pool);
      r.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"}).status(410).type('html').send(whatsAppReturnPage(input.language,settings.phoneNumberId?settings.displayNumber:null));return;
    }
    r.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'}).redirect(302,result.href);
  }));
  app.get('/go/whatsapp',wrap(async(q,r)=>{
    const query=new URL(q.originalUrl,'https://entry.invalid').searchParams;
    const hash=createHash('sha256').update(waEnvironment()+':'+q.ip).digest('hex');
    const href=await tx(db=>createWhatsAppEntry(db,query,hash));
    r.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}).redirect(302,href);
  }));
  const config='/api/admin/whatsapp';
  app.get(config,wrap(async(q,r)=>{
    await actor(q,true);const settings=await readWhatsAppSettings(pool);
    const credential=await whatsAppCredential(pool,settings);
    r.set('Cache-Control','no-store').json({settings,environment:waEnvironment(),credentialConfigured:!!credential?.accessToken,enrollmentTemplates:await readEnrollmentWhatsAppTemplateStatus(pool,settings),webhook:'/api/integrations/whatsapp/webhook'});
  }));
  app.post(config,wrap(async(q,r)=>{
    const e=await actor(q,true);
    const result=await tx(db=>operation(db,e.id,q.body,{leadId:'whatsapp-settings',kind:'whatsapp.settings'},async()=>({settings:await saveWhatsAppSettings(db,q.body.settings,e.id)})));
    r.json(result);
  }));
  app.get(config+'/results/:requestId',wrap(async(q,r)=>{
    const e=await actor(q,true);
    const result=(await pool.query('SELECT result FROM crm_operations WHERE actor=:p1 AND request_id=:p2',[e.id,q.params.requestId])).rows[0]?.result;
    if(result?.operationKind!=='whatsapp.settings')invalid('whatsapp_operation_unavailable',404);
    r.set('Cache-Control','no-store').json(result);
  }));
  app.post(config+'/templates/sync',wrap(async(q,r)=>{
    const e=await actor(q,true);r.json(await tx(db=>syncWhatsAppTemplates(db,e.id)));
  }));
  const base='/api/crm/whatsapp/conversations';
  app.get(base,wrap(async(q,r)=>{const e=await actor(q);r.set('Cache-Control','no-store').json(await listWhatsAppConversations(pool,e,q.query));}));
  app.get(base+'/:id',wrap(async(q,r)=>{
    const e=await actor(q),row=await waConversationAccess(pool,e,String(q.params.id));
    row.source=whatsAppSourceProjection(row.source,await whatsAppAdIndex(pool,waEnvironment()));
    let before:any;
    if(typeof q.query.before==='string')before=(await pool.query('SELECT id,created_at FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND id=:p3',[waEnvironment(),row.id,q.query.before])).rows[0];
    const messages=(await pool.query('SELECT * FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2'+(before?' AND (created_at<:p3 OR (created_at=:p3 AND id<:p4))':'')+' ORDER BY created_at DESC,id DESC LIMIT 101',
      before?[waEnvironment(),row.id,before.created_at,before.id]:[waEnvironment(),row.id])).rows;
    const hasOlder=messages.length>100;if(hasOlder)messages.pop();messages.reverse();
    const links=await whatsAppEnrollmentLinks(pool,e,[row.id]);
    const templates=(await pool.query("SELECT name,language,category,data FROM whatsapp_templates WHERE environment=:p1 AND status='APPROVED' AND category IN ('UTILITY','MARKETING')",[waEnvironment()])).rows.filter((item:any)=>whatsappTemplateDefinition(item.data)!==null);
    const canAssign=permittedRecord(e,row.profile,'crm.assign');
    const {assignmentDirectory}=await import('./autoAssignment.ts');
    const owners=canAssign?(await assignmentDirectory(pool)).filter((person:any)=>allowed(person,row.profile)&&(canWhatsAppReply(person,row.profile)||canClaimRecord(person,row.profile))).map((person:any)=>({id:person.id,name:person.displayName??person.id})):[];
    r.set('Cache-Control','no-store').json({conversation:{...row,contact_name:row.profile.fullName},messages:messages.map(whatsAppMessageProjection),hasOlder,links,templates,canReply:canWhatsAppReply(e,row.profile)||canClaimRecord(e,row.profile),canAssign,owners,actorId:e.id});
  }));
  app.post(base+'/:id/read',wrap(async(q,r)=>{
    const e=await actor(q);
    await tx(async db=>{
      const row=await waConversationAccess(db,e,String(q.params.id));
      const message=(await db.query("SELECT created_at FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND id=:p3 AND direction='in'",[waEnvironment(),row.id,q.body.messageId])).rows[0];
      if(!message)invalid('whatsapp_message_unavailable',404);
      await db.query('INSERT INTO whatsapp_read_positions(environment,employee_id,conversation_id,last_seen_at) VALUES(:p1,:p2,:p3,:p4) ON DUPLICATE KEY UPDATE last_seen_at=GREATEST(last_seen_at,:p4)',[waEnvironment(),e.id,row.id,message.created_at]);
    });
    r.json({saved:true});
  }));
  app.post(base+'/:id/actions',wrap(async(q,r)=>{const e=await actor(q);const result=await tx(db=>whatsappAction(db,e,String(q.params.id),q.body));publishReceptionChange('whatsapp',String(q.params.id));r.json(result);}));
  app.post(base+'/:id/messages',wrap(async(q,r)=>{const e=await actor(q);const result=await tx(db=>whatsappReply(db,e,String(q.params.id),q.body));publishReceptionChange('whatsapp',String(q.params.id));r.json(result);}));
  app.get(base+'/:id/operations/:requestId',wrap(async(q,r)=>{
    const e=await actor(q),row=await waConversationAccess(pool,e,String(q.params.id));
    const result=(await pool.query('SELECT result FROM crm_operations WHERE actor=:p1 AND request_id=:p2',[e.id,q.params.requestId])).rows[0]?.result;
    if(!result||result.leadId!==row.lead_id)invalid('whatsapp_operation_unavailable',404);
    r.json(result);
  }));
  app.post(base+'/:id/enrollment-link',wrap(async(q,r)=>{
    const e=await actor(q);
    r.json(await tx(async db=>{
      const row=await waConversationAccess(db,e,String(q.params.id),true);
      if(!canWhatsAppReply(e,row.profile))invalid('whatsapp_reply_forbidden',403);
      return operation(db,e.id,q.body,{leadId:row.lead_id,kind:'whatsapp.enrollment-link'},async()=>({href:await createWhatsAppEnrollmentContext(db,row,q.body.classId)}));
    }));
  }));
  app.get(base+'/:id/media/:messageId',wrap(async(q,r)=>{
    const e=await actor(q),row=await waConversationAccess(pool,e,String(q.params.id));
    const message=(await pool.query('SELECT data FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND id=:p3',[waEnvironment(),row.id,q.params.messageId])).rows[0];
    if(!message?.data?.media)invalid('whatsapp_media_unavailable',404);
    const file=await readWhatsAppMedia(pool,String(q.params.messageId));
    r.set({'Cache-Control':'private,no-store','Content-Type':file.mime,'Content-Disposition':'attachment; filename="whatsapp-attachment"','X-Content-Type-Options':'nosniff'}).send(file.bytes);
  }));
}
