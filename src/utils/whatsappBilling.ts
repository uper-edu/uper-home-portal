import {parsePhoneNumberFromString} from 'libphonenumber-js';
import {whatsAppWindowState} from './whatsappWindow.ts';
export type BillingPricing={type:string;category:string;subtype?:string;pricing_model?:string};
export type BillingRate={countries:string[];category:string;unitPrice:string;effectiveFrom:string;effectiveUntil?:string;source:string};
export type BillingConfig={revision:number;currency:string;timeZone:string;rates:BillingRate[]};
export type BillingFee='free_tier'|'free_entry_point'|'paid_exempt'|'paid'|'unknown'|'not_delivered'|'simulation';
export const billingDefaults=():BillingConfig=>({revision:0,currency:'',timeZone:'Asia/Jakarta',rates:[]});
export function billingPricing(value:any):BillingPricing|undefined{
 if(!value||!['regular','free_customer_service','free_group_customer_service','free_entry_point'].includes(value.type)||typeof value.category!=='string'||!/^[a-z_-]{1,48}$/.test(value.category))return;
 return {type:value.type,category:value.category,...(['free_tier','paid_exempt'].includes(value.subtype)?{subtype:value.subtype}:{}),...(typeof value.pricing_model==='string'?{pricing_model:value.pricing_model.slice(0,12)}:{})};
}
export function billingFee(pricing:BillingPricing|undefined,delivered:boolean,state?:string):BillingFee{
 if(state==='simulated')return 'simulation';
 if(!delivered)return state==='failed'||state==='cancelled'?'not_delivered':'unknown';
 if(pricing?.type==='free_entry_point')return 'free_entry_point';
 if(pricing?.type==='regular')return 'paid';
 if(['free_customer_service','free_group_customer_service'].includes(pricing?.type??'')){
  if(pricing?.subtype==='free_tier')return 'free_tier';if(pricing?.subtype==='paid_exempt')return 'paid_exempt';
 }
 return 'unknown';
}
/** Display already retained signed receipt evidence without backfilling the ledger. */
export function billingStoredMessageProjection(message:any){
 if(message.direction!=='out')return;
 const receipt=message.data?.receipt,pricing=billingPricing(receipt?.pricing);
 if(!pricing&&message.state!=='simulated')return;
 const delivered=['delivered','read'].includes(message.state)||['delivered','read'].includes(receipt?.status),state=billingFee(pricing,delivered,message.state);
 return {messageId:message.id,state,deliveryState:message.state,category:pricing?.category,source:'stored_receipt',...(state==='paid'?{amountMissingReason:'historical_rate'}:{}),...(state.startsWith('free')||state==='paid_exempt'?{estimatedAmount:'0'}:{})};
}
export function billingCountry(phone:unknown){try{return typeof phone==='string'?parsePhoneNumberFromString('+'+phone.replace(/^\+/,''))?.country:undefined;}catch{return;}}
export function billingMonth(at:Date,timeZone:string){return new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit'}).format(at);}
export function billingMonthBounds(month:string,timeZone:string){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('billing_month_invalid');
 const [year,m]=month.split('-').map(Number);
 const midnight=(y:number,n:number)=>{let at=Date.UTC(y,n-1,1);for(let i=0;i<3;i++){const p=new Intl.DateTimeFormat('en-US',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(at);const v=(k:string)=>Number(p.find(p=>p.type===k)?.value);at+=Date.UTC(y,n-1,1)-Date.UTC(v('year'),v('month')-1,v('day'),v('hour'),v('minute'),v('second'));}return new Date(at);};
 return {start:midnight(year,m),end:midnight(m===12?year+1:year,m===12?1:m+1)};
}
export function billingRate(config:BillingConfig,country:string|undefined,category:string,at:Date){
 if(!country||!config.currency)return;
 return config.rates.find(r=>r.countries.includes(country)&&r.category===category&&Date.parse(r.effectiveFrom)<=at.getTime()&&(!r.effectiveUntil||at.getTime()<Date.parse(r.effectiveUntil)));
}
export function validBillingConfig(input:any):BillingConfig{
 const bad=()=>{throw Object.assign(Error('whatsapp_billing_config_invalid'),{status:400});};
 if(!input||!Number.isSafeInteger(input.revision)||input.revision<0||!['','IDR','USD','EUR','SGD','AUD','GBP','MYR'].includes(input.currency)||!Array.isArray(input.rates)||input.rates.length>250||typeof input.timeZone!=='string')return bad();
 try{new Intl.DateTimeFormat('en',{timeZone:input.timeZone}).format();}catch{return bad();}
 const rates:BillingRate[]=input.rates.map((r:any)=>{if(!Array.isArray(r.countries)||!r.countries.length||r.countries.length>100||r.countries.some((c:any)=>typeof c!=='string'||!/^([A-Z]{2})$/.test(c))||!['service','utility','marketing','authentication','authentication-international'].includes(r.category)||typeof r.unitPrice!=='string'||!/^\d{1,8}(\.\d{1,6})?$/.test(r.unitPrice)||typeof r.effectiveFrom!=='string'||!/(?:Z|[+-]\d{2}:\d{2})$/.test(r.effectiveFrom)||!Number.isFinite(Date.parse(r.effectiveFrom))||r.effectiveUntil&&(!/(?:Z|[+-]\d{2}:\d{2})$/.test(r.effectiveUntil)||!Number.isFinite(Date.parse(r.effectiveUntil))||Date.parse(r.effectiveUntil)<=Date.parse(r.effectiveFrom))||typeof r.source!=='string'||r.source.length>500||!r.source.startsWith('https://'))return bad();return {countries:[...new Set<string>(r.countries)],category:r.category,unitPrice:r.unitPrice,effectiveFrom:new Date(r.effectiveFrom).toISOString(),...(r.effectiveUntil?{effectiveUntil:new Date(r.effectiveUntil).toISOString()}:{}),source:r.source};});
 for(let i=0;i<rates.length;i++)for(let j=i+1;j<rates.length;j++){const a=rates[i],b=rates[j];if(a.category===b.category&&a.countries.some(c=>b.countries.includes(c))&&Date.parse(a.effectiveFrom)<Date.parse(b.effectiveUntil??'9999-01-01')&&Date.parse(b.effectiveFrom)<Date.parse(a.effectiveUntil??'9999-01-01'))return bad();}
 return {revision:input.revision,currency:input.currency,timeZone:input.timeZone,rates};
}
/** Website attribution is independent of FEP pricing. Only provider window evidence can grant an exemption. */
export function billingEntryPath(source:any){const touches=[source?.last,source?.first,source].filter(Boolean);const web=touches.find(t=>t.kind==='first_party_entry');if(web)return web.landingPath?.startsWith('/chat')?'chat':web.landingPath?.startsWith('/enrollment')?'enrollment':'website';return touches.some(t=>t.source_type==='ad')?'ctwa':'direct';}
export function billingPreview({mode,lastInboundAt,freeEntryWindow,knownFreeUsed=0,paidServiceSeen=false,category='service',rate,currency,now=Date.now()}:any){
 if(mode==='simulation')return {state:'simulation',units:1};
 const windows=whatsAppWindowState(lastInboundAt,freeEntryWindow,now);
 if(category==='service'&&windows.service.state!=='open')return {state:'template_required',units:1};
 if(windows.freeEntry.state==='open')return {state:'free_entry_point',units:1,expiresAt:windows.freeEntry.expiresAt};
 if(category==='service'&&knownFreeUsed<1000&&!paidServiceSeen)return {state:knownFreeUsed>0?'free_tier_estimate':'quota_unknown',units:1};
 return {state:'paid',units:1,...(rate&&currency?{unitPrice:rate.unitPrice,currency}:{})};
}
export function sendCharge(billing:any,category:string,now=Date.now()){
 const preview=billing?.previews?.find((item:any)=>item.category===category);
 if(preview?.state==='simulation'||(preview?.state==='free_entry_point'&&Date.parse(preview.expiresAt)>now))return null;
 const amount=preview?.state==='paid'&&Number(preview.unitPrice)>0&&/^[A-Z]{3}$/.test(preview.currency??'')?`${preview.unitPrice} ${preview.currency}`:'';
 return {paid:preview?.state==='paid',amount};
}
export function billingMoney(amount:unknown,currency:string,lang='zh'){
 if(amount===null||amount===undefined||amount===''||!currency)return '—';
 return new Intl.NumberFormat(lang==='zh'?'zh-CN':lang==='id'?'id-ID':'en-US',{style:'currency',currency,maximumFractionDigits:6}).format(Number(amount));
}

/** Count official classifications; unknown types never become free merely because cost is zero. */
export function billingOfficialCounts(points:{type:string;volume:number}[]){
 const result={paid:0,free:0,unknown:0,total:0};
 for(const point of points){if(!Number.isSafeInteger(point.volume)||point.volume<0)continue;const type=point.type.toLowerCase();result.total+=point.volume;if(type==='regular')result.paid+=point.volume;else if(['free_customer_service','free_group_customer_service','free_entry_point'].includes(type))result.free+=point.volume;else result.unknown+=point.volume;}
 return result;
}
