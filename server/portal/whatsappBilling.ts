import {whatsAppBusinessPhoneLast4} from '../../src/utils/whatsapp.ts';
import {createHash} from 'node:crypto';
import {billingDefaults,billingPricing,billingFee,billingMonth,billingMonthBounds,billingCountry,billingRate,billingPreview,billingEntryPath,type BillingConfig} from '../../src/utils/whatsappBilling.ts';
import {readWhatsAppSettings,waEnvironment} from './whatsappSettings.ts';
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
export const billingConfigKey=()=> 'whatsapp_billing_v1:'+waEnvironment();
export async function readBillingConfig(db:any):Promise<BillingConfig>{return {...billingDefaults(),...(await db.query('SELECT value FROM portal_settings WHERE id=:p1',[billingConfigKey()])).rows[0]?.value};}
const stamp=(at:any)=>at instanceof Date?at:typeof at==='string'?new Date(at.includes('T')?at:at.replace(' ','T')+'Z'):undefined;
/** One row per physical Meta message. No body, recipient phone, credential or click ID is stored. */
export async function recordBillingSend(db:any,settings:any,message:any,conversation:any,identity:any,state:string,providerId:string|undefined,clock=new Date(),category='service'){
 if(!settings.wabaId||!settings.phoneNumberId)return;
 const prior=(await db.query('SELECT * FROM whatsapp_billing_messages WHERE waba_id=:p1 AND phone_number_id=:p2 AND environment=:p3 AND message_id=:p4 AND (provider_id IS NULL OR provider_id=:p5) ORDER BY updated_at DESC LIMIT 1 FOR UPDATE',[settings.wabaId,settings.phoneNumberId,waEnvironment(),message.id,providerId??null])).rows[0];
 const id=digest(settings.wabaId+':'+settings.phoneNumberId+':'+(providerId??waEnvironment()+':'+message.id));
 const config=await readBillingConfig(db),country=billingCountry(identity?.waId),rate=billingRate(config,country,category,clock);
 const data={businessPhoneLast4:whatsAppBusinessPhoneLast4(settings.displayNumber),category,country:country??null,currency:config.currency||null,rate:rate??null,entryPath:billingEntryPath(conversation?.source),mode:settings.mode,estimatedAt:clock.toISOString()};
 if(prior){await db.query('UPDATE whatsapp_billing_messages SET id=:p2,provider_id=COALESCE(provider_id,:p3),delivery_state=:p4,updated_at=:p5 WHERE id=:p1',[prior.id,id,providerId??null,prior.delivered_at?prior.delivery_state:state,clock]);return;}
 await db.query(`INSERT INTO whatsapp_billing_messages(id,waba_id,phone_number_id,provider_id,environment,message_id,conversation_id,actor,delivery_state,created_at,updated_at,data)
 VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7,:p8,:p9,:p10,:p10,:p11)
 ON DUPLICATE KEY UPDATE updated_at=updated_at`,[id,settings.wabaId,settings.phoneNumberId,providerId??null,waEnvironment(),message.id,conversation?.id??null,message.actor??'enrollment',state,clock,data]);
}
/** Authenticated/account-matched status only. This function performs no outbound work. */
export async function recordBillingReceipt(db:any,settings:any,status:any,clock=new Date(),linked?:{id:string;conversation_id?:string;actor?:string;state?:string}){
 if(typeof status.id!=='string'||status.id.length>191||!['sent','delivered','read','failed'].includes(status.status))return;
 const at=Number(status.timestamp)*1000;if(!Number.isFinite(at)||at<=0||at>clock.getTime()+300000)return;
 const pricing=billingPricing(status.pricing),safe={status:status.status,at:new Date(at).toISOString(),...(pricing?{pricing}:{}),...(status.conversation?.expiration_timestamp?{expiresAt:String(status.conversation.expiration_timestamp).slice(0,20)}:{})};
 const id=digest(settings.wabaId+':'+settings.phoneNumberId+':'+status.id),evidence=digest(id+':'+JSON.stringify(safe));
 await db.query(`INSERT INTO whatsapp_billing_receipts(id,billing_id,observed_at,data) VALUES(:p1,:p2,:p3,:p4) ON DUPLICATE KEY UPDATE id=id`,[evidence,id,clock,safe]);
 let row=(await db.query('SELECT * FROM whatsapp_billing_messages WHERE waba_id=:p1 AND phone_number_id=:p2 AND provider_id=:p3 FOR UPDATE',[settings.wabaId,settings.phoneNumberId,status.id])).rows[0];
 if(!row&&linked){row=(await db.query('SELECT * FROM whatsapp_billing_messages WHERE waba_id=:p1 AND phone_number_id=:p2 AND environment=:p3 AND message_id=:p4 AND provider_id IS NULL FOR UPDATE',[settings.wabaId,settings.phoneNumberId,waEnvironment(),linked.id])).rows[0];}
 const old=row?.data??{},delivery=['delivered','read'].includes(status.status),deliveredAt=row?.delivered_at?stamp(row.delivered_at)!:delivery?new Date(at):null;
 const choose=pricing&&(!old.pricingAt||at>=Date.parse(old.pricingAt)),data={businessPhoneLast4:whatsAppBusinessPhoneLast4(settings.displayNumber),...old,...(choose?{pricing,pricingAt:new Date(at).toISOString()}:{}),lastObservedAt:clock.toISOString()};
 const rank:any={sent:1,delivered:2,read:3};const state=row&&rank[row.delivery_state]> (rank[status.status]??0)?row.delivery_state:status.status;
 const config=await readBillingConfig(db),category=data.pricing?.category??data.category??'service';
 if(deliveredAt&&data.pricing?.type==='regular'&&!data.deliveryEstimate){const rate=billingRate(config,data.country,category,deliveredAt);data.deliveryEstimate={currency:config.currency||null,unitPrice:rate?.unitPrice??null,rate:rate??null};}
 if(row)await db.query('UPDATE whatsapp_billing_messages SET id=:p7,provider_id=:p2,delivery_state=:p3,delivered_at=:p4,updated_at=:p5,data=:p6 WHERE id=:p1',[row.id,status.id,state,deliveredAt,clock,data,id]);
 else await db.query(`INSERT INTO whatsapp_billing_messages(id,waba_id,phone_number_id,provider_id,environment,message_id,conversation_id,actor,delivery_state,delivered_at,created_at,updated_at,data) VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7,:p8,:p9,:p10,:p11,:p12,:p13)`,[id,settings.wabaId,settings.phoneNumberId,status.id,waEnvironment(),linked?.id??null,linked?.conversation_id??null,linked?.actor??'unlinked',state,deliveredAt,new Date(at),clock,data]);
}
export function billingMessageProjection(row:any){const data=row.data??{},fee=billingFee(data.pricing,!!row.delivered_at,row.delivery_state),estimate=data.deliveryEstimate;return {messageId:row.message_id,state:fee,deliveryState:row.delivery_state,category:data.pricing?.category??data.category,actor:row.actor,createdAt:row.created_at,deliveredAt:row.delivered_at,entryPath:data.entryPath??'unknown',environment:row.environment,...(fee==='paid'&&estimate?.unitPrice?{estimatedAmount:estimate.unitPrice,currency:estimate.currency}:fee==='paid'?{amountMissingReason:!(estimate?.currency??data.currency)?'currency':!data.country?'recipient_country':'rate'}:{}),...(fee.startsWith('free')||fee==='paid_exempt'?{estimatedAmount:'0',currency:data.currency??''}:{})};}
export async function billingQuota(db:any,settings:any,clock=new Date(),selectedMonth?:string){
 const config=await readBillingConfig(db),month=selectedMonth??billingMonth(clock,config.timeZone),{start,end}=billingMonthBounds(month,config.timeZone);
 // Intentionally no environment predicate: the physical phone shares its free allowance across environments.
 const [counts]=(await db.query(`SELECT COUNT(*) AS delivered,SUM(data->>'$.pricing.subtype'='free_tier' AND data->>'$.pricing.type' IN ('free_customer_service','free_group_customer_service')) AS free_used,SUM(data->>'$.pricing.type'='regular' AND data->>'$.pricing.category' IN ('service','group_service')) AS paid_service,MAX(updated_at) AS last_at FROM whatsapp_billing_messages WHERE waba_id=:p1 AND phone_number_id=:p2 AND delivered_at>=:p3 AND delivered_at<:p4 AND delivery_state<>'simulated'`,[settings.wabaId,settings.phoneNumberId,start,end])).rows;
 return {month,timeZone:config.timeZone,limit:1000,knownFreeUsed:Number(counts?.free_used??0),paidServiceSeen:Number(counts?.paid_service??0)>0,maximumRemaining:Math.max(0,1000-Number(counts?.free_used??0)),coverage:'partial',lastUpdatedAt:counts?.last_at??null};
}
export async function billingConversation(db:any,conversation:any,clock=new Date()){
 const settings=await readWhatsAppSettings(db),config=await readBillingConfig(db),quota=await billingQuota(db,settings,clock);
 const country=(await db.query('SELECT data FROM whatsapp_identities WHERE environment=:p1 AND id=:p2',[waEnvironment(),conversation.identity_id])).rows[0]?.data;
 const recipientCountry=billingCountry(country?.waId);
 const rows=(await db.query('SELECT * FROM whatsapp_billing_messages WHERE environment=:p1 AND conversation_id=:p2 ORDER BY created_at DESC,id DESC LIMIT 201',[waEnvironment(),conversation.id])).rows;
 const messages=rows.slice(0,200).map(billingMessageProjection);
 const categories=['service','utility','marketing','authentication'].map(category=>({category,...billingPreview({mode:settings.mode,lastInboundAt:conversation.last_inbound_at,freeEntryWindow:conversation.freeEntryWindow,knownFreeUsed:quota.knownFreeUsed,paidServiceSeen:quota.paidServiceSeen,category,rate:billingRate(config,recipientCountry,category,clock),currency:config.currency,now:clock.getTime()})}));
 return {quota,previews:categories,messages,hasMore:rows.length>200,currency:config.currency,entryPath:billingEntryPath(conversation.source),rulesAsOf:'2026-10-01'};
}
export async function billingReport(db:any,input:any={},clock=new Date()){
 const settings=await readWhatsAppSettings(db),config=await readBillingConfig(db),month=String(input.month??billingMonth(clock,config.timeZone));let bounds;try{bounds=billingMonthBounds(month,config.timeZone);}catch{throw Object.assign(Error('whatsapp_billing_month_invalid'),{status:400});}
 const page=Math.max(0,Math.min(100000,Math.floor(Number(input.page)||0)));
 const args=[settings.wabaId,settings.phoneNumberId,bounds.start,bounds.end];
 const where='waba_id=:p1 AND phone_number_id=:p2 AND COALESCE(delivered_at,created_at)>=:p3 AND COALESCE(delivered_at,created_at)<:p4';
 const aggregates=(await db.query(`SELECT delivery_state,data->>'$.pricing.type' AS pricing_type,data->>'$.pricing.category' AS category,data->>'$.pricing.subtype' AS subtype,actor,environment,COUNT(*) AS messages,SUM(IF(delivered_at IS NOT NULL,1,0)) AS delivered,data->>'$.deliveryEstimate.currency' AS currency,SUM(IF(delivered_at IS NOT NULL AND data->>'$.pricing.type'='regular',CAST(data->>'$.deliveryEstimate.unitPrice' AS DECIMAL(20,6)),NULL)) AS estimated_amount FROM whatsapp_billing_messages WHERE ${where} GROUP BY delivery_state,pricing_type,category,subtype,actor,environment,currency`,args)).rows;
 const rows=(await db.query(`SELECT * FROM whatsapp_billing_messages WHERE ${where} ORDER BY COALESCE(delivered_at,created_at) DESC,id DESC LIMIT 51 OFFSET ${page*50}`,args)).rows;
 const analytics=(await db.query('SELECT data,created_at FROM whatsapp_billing_analytics WHERE waba_id=:p1 AND phone_number_id=:p2 AND month_key=:p3 ORDER BY created_at DESC LIMIT 1',[settings.wabaId,settings.phoneNumberId,month])).rows[0];
 return {month,page,hasMore:rows.length>50,items:rows.slice(0,50).map(billingMessageProjection),aggregates,quota:await billingQuota(db,settings,clock,month),config,phone:settings.displayNumber,official:analytics?{...analytics.data,syncedAt:analytics.created_at}:null};
}
