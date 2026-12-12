import {createHash,randomBytes} from 'node:crypto';
import {readWhatsAppSettings,waEnvironment} from './whatsappSettings.ts';
import {sealMetaData} from './metaConversions.ts';
import {promotionEvidenceKeys,enrollmentConsultationParameter} from '../../src/utils/promotionNavigation.ts';
import {invalid} from './trustWorkflow.ts';
export const waEntryKeys=[...promotionEvidenceKeys,enrollmentConsultationParameter] as const;
export async function createWhatsAppEntry(db:any,query:URLSearchParams,requestKey:string,now=new Date(),message='Hello UPER, I would like to ask about HSK classes.',handoff?:{observedAt?:string;surface?:string;owner:string;journeyIds:string[]}){
  const settings=await readWhatsAppSettings(db,true),number=settings.displayNumber.replace(/[^0-9]/g,'');
  if(!/^\d{6,20}$/.test(number)||!settings.phoneNumberId)invalid('whatsapp_entry_unavailable',409);
  const count=Number((await db.query('SELECT COUNT(*) AS n FROM whatsapp_entries WHERE environment=:p1 AND request_key=:p2 AND created_at>:p3',[waEnvironment(),requestKey,new Date(now.getTime()-60000)])).rows[0]?.n??0);
  if(count>=30)invalid('whatsapp_entry_rate_limit',429);
  const token=randomBytes(24).toString('base64url'),id=createHash('sha256').update(token).digest('hex');
  const parameters:Record<string,string>={},conflicts:string[]=[];
  for(const key of new Set(waEntryKeys)){
    const values=query.getAll(key);if(values.length>1)conflicts.push(key);
    if(values.length===1&&values[0].length<=191&&!/[\x00-\x1f\x7f]/.test(values[0]))parameters[key]=values[0];
  }
  const clicks:Record<string,string>={};
  for(const key of ['gclid','gbraid','wbraid','ttclid']){
    const values=query.getAll(key);if(values.length===1&&values[0].length<=1000)clicks[key]=values[0];
  }
  if(handoff?.journeyIds.length){clicks.browserOwner=handoff.owner;clicks.journeyIds=JSON.stringify(handoff.journeyIds.slice(0,64));}
  const at=Date.parse(handoff?.observedAt??'');
  const data={kind:'first_party_entry',observedAt:Number.isFinite(at)&&at<=now.getTime()?new Date(at).toISOString():now.toISOString(),landingPath:handoff?.surface??'/enrollment',parameters,conflicts,status:conflicts.length?'conflict':'reported',
    ...(Object.keys(clicks).length?{clicks:sealMetaData(waEnvironment(),id,clicks)}:{})};
  await db.query('INSERT INTO whatsapp_entries(environment,id,phone_number_id,request_key,source,used_by,expires_at,created_at) VALUES(:p1,:p2,:p3,:p4,:p5,NULL,:p6,:p7)',[waEnvironment(),id,settings.phoneNumberId,requestKey,data,new Date(now.getTime()+7*86400000),now]);
  const url=new URL('https://wa.me/'+number);
  url.searchParams.set('text',[message,'[UPER:'+token+']'].filter(Boolean).join('\n'));
  return url.href;
}
/** Structured source-code parsing only; never a business-intent classifier or identity assertion. */
export async function resolveWhatsAppEntry(db:any,body:string,externalId:string,phoneId:string){
  const matches=[...body.matchAll(/\[UPER:([A-Za-z0-9_-]{32})\]/g)];
  if(matches.length!==1)return null;
  const id=createHash('sha256').update(matches[0][1]).digest('hex');
  const row=(await db.query('SELECT * FROM whatsapp_entries WHERE environment=:p1 AND id=:p2 AND phone_number_id=:p3 AND expires_at>UTC_TIMESTAMP(6) FOR UPDATE',[waEnvironment(),id,phoneId])).rows[0];
  if(!row||row.source?.kind!=='first_party_entry')return null;
  if(row.used_by&&row.used_by!==externalId)return {kind:'forwarded_entry',status:'conflict',entryId:id};
  if(!row.used_by)await db.query('UPDATE whatsapp_entries SET used_by=:p3 WHERE environment=:p1 AND id=:p2',[waEnvironment(),id,externalId]);
  return {...row.source,entryId:id};
}
