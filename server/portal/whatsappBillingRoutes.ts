import {reportHttpFailure} from '../failures.ts';
import type {Express,Request,Response} from 'express';
import {createHash} from 'node:crypto';
import {platform,type Employee} from './identity.ts';
import {isCrmManager} from '../../src/utils/crmOutreach.ts';
import {isAiAdministrator} from '../../src/utils/aiServicePolicy.ts';
import {validBillingConfig,billingMonthBounds} from '../../src/utils/whatsappBilling.ts';
import {billingReport,billingConfigKey,readBillingConfig} from './whatsappBilling.ts';
import {readWhatsAppSettings,whatsAppCredential} from './whatsappSettings.ts';
import {pool,tx} from './store.ts';
import {validMutationOrigin} from './accessTransport.ts';
import {operation,invalid} from './trustWorkflow.ts';
export const canReadBillingReport=(e:Employee)=>e?.active!==false&&e?.permissions?.includes('crm.read')&&(isCrmManager(e)||isAiAdministrator(e));
const wrap=(fn:(q:Request,r:Response)=>Promise<any>)=>(q:Request,r:Response)=>void fn(q,r).catch(e=>{reportHttpFailure(e,'whatsappBillingRoutes');return r.status(e.status??503).json({error:e.status&&e.status<500?e.message:'whatsapp_billing_unavailable'});});
/** Only GET requests to Meta. Statistical data is approximate, never relabelled as an invoice. */
export async function syncBillingAnalytics(db:any,input:any,request:typeof fetch=fetch,clock=new Date()){
 const settings=await readWhatsAppSettings(db),config=await readBillingConfig(db);
 if(!settings.wabaId||!settings.phoneNumberId||!settings.displayNumber)invalid('whatsapp_billing_account_required',409);
 if(!config.currency)invalid('whatsapp_billing_currency_required',409);
 let range;try{range=billingMonthBounds(input.month,config.timeZone);}catch{invalid('whatsapp_billing_month_invalid');}
 const credential=await whatsAppCredential(db,settings);if(!credential?.accessToken)invalid('whatsapp_credential_required',409);
 const now=Math.min(clock.getTime(),range.end.getTime());if(now<=range.start.getTime())invalid('whatsapp_billing_month_invalid');
 const query=new URL('https://graph.facebook.com/'+settings.apiVersion+'/'+settings.wabaId+'/pricing_analytics');
 query.searchParams.set('start',String(Math.floor(range.start.getTime()/1000)));query.searchParams.set('end',String(Math.floor(now/1000)));query.searchParams.set('granularity','DAILY');query.searchParams.set('metric_types',JSON.stringify(['VOLUME','COST']));query.searchParams.set('dimensions',JSON.stringify(['PHONE','COUNTRY','PRICING_TYPE','PRICING_CATEGORY']));query.searchParams.set('phone_numbers',JSON.stringify([settings.displayNumber.replace(/\D/g,'')]));
 let response:globalThis.Response;try{response=await request(query,{method:'GET',headers:{Authorization:'Bearer '+credential.accessToken},signal:AbortSignal.timeout(15000)});}catch{invalid('whatsapp_billing_sync_failed',503);}
 if(!response.ok)invalid(response.status===403?'whatsapp_billing_permission_required':'whatsapp_billing_sync_failed',response.status===403?403:503);
 const raw=await response.text();if(raw.length>2000000)invalid('whatsapp_billing_sync_too_large',503);let data:any;try{data=JSON.parse(raw);}catch{invalid('whatsapp_billing_sync_failed',503);}
 // Never follow an arbitrary paging URL containing a token. Incomplete reports are rejected.
 if(data.paging?.next||data.pricing_analytics?.paging?.next)invalid('whatsapp_billing_report_incomplete',409);
 let paged=false;const points:any[]=[];const walk=(v:any,depth=0)=>{if(depth>6)return;if(Array.isArray(v)){for(const x of v)walk(x,depth+1);}else if(v&&typeof v==='object'){if(v.paging?.next)paged=true;if(Array.isArray(v.data_points)){points.push(...v.data_points);}else for(const key of ['data','pricing_analytics'])if(v[key])walk(v[key],depth+1);}};walk(data);
 if(paged)invalid('whatsapp_billing_report_incomplete',409);
 if(!points.length)invalid('whatsapp_billing_no_official_data',409);
 const phone=settings.displayNumber.replace(/\D/g,'');
 const cleaned=points.map(p=>{const start=Number(p.start),end=Number(p.end),volume=Number(p.volume),cost=Number(p.cost);if(!['number','string'].includes(typeof p.volume)||p.volume===''||!['number','string'].includes(typeof p.cost)||p.cost===''||String(p.phone_number??'').replace(/\D/g,'')!==phone||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<range.start.getTime()/1000||end>range.end.getTime()/1000||start>=end||!Number.isFinite(volume)||volume<0||!Number.isInteger(volume)||!Number.isFinite(cost)||cost<0||p.currency&&p.currency!==config.currency)invalid('whatsapp_billing_official_mismatch',409);return {start,end,volume,cost,country:typeof p.country==='string'?p.country.slice(0,64):null,category:String(p.pricing_category??'unknown').slice(0,48),type:String(p.pricing_type??'unknown').slice(0,48)};});
 const value={currency:config.currency,timeZone:config.timeZone,periodStart:range.start.toISOString(),requestedEnd:new Date(now).toISOString(),volume:cleaned.reduce((n,p)=>n+p.volume,0),cost:cleaned.reduce((n,p)=>n+p.cost,0),points:cleaned,kind:'official_analytics',approximate:true,invoiceReconciled:false};
 const id=createHash('sha256').update(settings.wabaId+':'+settings.phoneNumberId+':'+input.month+':'+JSON.stringify(value)).digest('hex');
 await db.query('INSERT INTO whatsapp_billing_analytics(id,waba_id,phone_number_id,month_key,created_at,data) VALUES(:p1,:p2,:p3,:p4,:p5,:p6) ON DUPLICATE KEY UPDATE id=id',[id,settings.wabaId,settings.phoneNumberId,input.month,clock,value]);return {synced:true,month:input.month};
}
export function mountWhatsAppBillingRoutes(app:Express){
 const base='/api/crm/whatsapp/billing';
 const actor=async(q:Request,admin=false)=>{const e=await platform.authenticate(q);if(!e)invalid('login_required',401);if(!canReadBillingReport(e)||admin&&!isAiAdministrator(e))invalid('whatsapp_billing_forbidden',403);if(q.method!=='GET'&&!validMutationOrigin(q))invalid('whatsapp_origin_forbidden',403);return e;};
 app.get(base,wrap(async(q,r)=>{const e=await actor(q);r.set('Cache-Control','no-store').json({...await billingReport(pool,q.query),canConfigure:isAiAdministrator(e)});}));
 app.post(base+'/sync',wrap(async(q,r)=>{await actor(q);r.set('Cache-Control','no-store').json(await syncBillingAnalytics(pool,q.body));}));
 app.post(base+'/config',wrap(async(q,r)=>{const e=await actor(q,true),settings=validBillingConfig(q.body.settings);r.json(await tx(db=>operation(db,e.id,q.body,{leadId:'whatsapp-billing',kind:'whatsapp.billing.config'},async()=>{
 const old=(await db.query('SELECT value FROM portal_settings WHERE id=:p1 FOR UPDATE',[billingConfigKey()])).rows[0]?.value??await readBillingConfig(db);
 if(settings.revision!==old.revision)invalid('whatsapp_billing_revision_conflict',409);
 // A historical bill must keep its actual account currency/timezone. Changes require a new account.
 if((old.currency&&settings.currency!==old.currency||settings.timeZone!==old.timeZone)&&(await db.query('SELECT id FROM whatsapp_billing_analytics LIMIT 1')).rows.length)invalid('whatsapp_billing_account_history_exists',409);
 const saved={...settings,revision:old.revision+1};await db.query('INSERT INTO portal_settings(id,value) VALUES(:p1,:p2) ON DUPLICATE KEY UPDATE value=:p2',[billingConfigKey(),saved]);await db.query('INSERT INTO portal_audit(actor,action,data) VALUES(:p1,:p2,:p3)',[e.id,'whatsapp.billing.config',{before:old,after:saved}]);return {settings:saved};
 })));}));
 app.get(base+'/config/results/:requestId',wrap(async(q,r)=>{const e=await actor(q,true);const result=(await pool.query('SELECT result FROM crm_operations WHERE actor=:p1 AND request_id=:p2',[e.id,q.params.requestId])).rows[0]?.result;if(result?.operationKind!=='whatsapp.billing.config')invalid('whatsapp_operation_unavailable',404);r.set('Cache-Control','no-store').json(result);}));
}
