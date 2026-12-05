import {metaSource,metaSourceKeys,type MetaSource} from './metaConversions';
export type EnrollmentSourceAttribution={entry?:string;via?:string;source?:string;medium?:string;campaign?:string;campaignId?:string;promotionId?:string;promotionName?:string;verified:boolean;sourceEvidence?:MetaSource;advertising?:{first:MetaSource|null;last:MetaSource|null}};
type Copy=readonly[string,string,string];
const text=(lang:string,value:Copy)=>value[lang==='zh'?0:lang==='en'?1:2];
/** Only public source evidence leaves the server. Matching identifiers and payload never do. */
export function publicEnrollmentSource(raw:unknown):MetaSource|null{
 if(!raw||typeof raw!=='object')return null;
 const value=raw as Partial<MetaSource>,query=new URLSearchParams();
 const evidence=Array.isArray(value.evidence)&&value.evidence.length?value.evidence:Object.entries(value.parameters??{}).map(([key,value])=>({key,value}));
 for(const pair of evidence)if(pair&&metaSourceKeys.includes(pair.key as typeof metaSourceKeys[number])&&typeof pair.value==='string')query.append(pair.key,pair.value);
 const result=metaSource(query,value.landingPath);
 const conflicts=Array.isArray(value.conflicts)?value.conflicts.filter(k=>typeof k==='string'&&(metaSourceKeys as readonly string[]).includes(k)):[];
 result.conflicts=[...new Set([...result.conflicts,...conflicts])];
 if(result.conflicts.length)result.status='conflict';
 else if(value.status==='verified'&&typeof value.verifiedAccountId==='string'&&typeof value.verifiedAt==='string'){result.status='verified';result.verifiedAccountId=value.verifiedAccountId;result.verifiedAt=value.verifiedAt;}
 return result;
}
export function enrollmentSourceAttribution(raw:any,first?:unknown,last?:unknown):EnrollmentSourceAttribution|null{
 if(!raw&&!first&&!last)return null;
 const evidence=publicEnrollmentSource({evidence:raw?.evidence??[],parameters:raw?.metaAds,landingPath:raw?.landingPath});
 return {entry:raw?.entry,via:raw?.via,source:raw?.source,medium:raw?.medium,campaign:raw?.campaign,campaignId:raw?.campaignId,promotionId:raw?.promotionId,promotionName:raw?.promotionName,verified:raw?.verified===true,
  sourceEvidence:evidence??undefined,advertising:{first:publicEnrollmentSource(first),last:publicEnrollmentSource(last)}};
}
export function enrollmentSourceDisplay(a:EnrollmentSourceAttribution|null|undefined,lang:string){
 // The record's frozen snapshot wins. Its own touch supplies report-match status, never another customer's touch.
 const raw=a?.sourceEvidence,touch=a?.advertising?.last;
 const source=raw&&Object.keys(raw.parameters).length?raw:touch;
 const p=source?.parameters??{},rawSource=(p.utm_source??'').toLowerCase(),medium=(p.utm_medium??'').toLowerCase();
 const known:Record<string,string>={instagram:'Instagram',ig:'Instagram',facebook:'Facebook',fb:'Facebook',meta:'Meta',google:'Google'};
 const hasIds=!!(p.meta_campaign_id||p.meta_adset_id||p.meta_ad_id);
 const reported=known[rawSource]??p.utm_source??(hasIds?'Meta':undefined);
 const isPaid=['paid_social','paid','cpc','ppc','paid_search','cpm'].includes(medium);
 const promotionSource=(a?.source??'').toLowerCase();
 const promotionConflict=!!(a?.verified&&a.promotionId&&rawSource&&promotionSource&&((known[rawSource]??rawSource)!==(known[promotionSource]??promotionSource)));
 const conflict=!!source?.conflicts.length||!!touch?.conflicts.length||promotionConflict;
 const sameIds=!!touch&&['meta_campaign_id','meta_adset_id','meta_ad_id'].every(key=>!p[key as keyof typeof p]||p[key as keyof typeof p]===touch.parameters[key as keyof typeof p]);
 const matched=hasIds&&touch?.status==='verified'&&sameIds&&!conflict;
 const promotion=!!(a?.verified&&a.promotionId);
 const label=promotion?(a?.promotionName||a?.source||text(lang,['CRM 推广链接','CRM promotion link','Tautan promosi CRM'])):
  reported?reported+(isPaid?text(lang,[' 广告',' ad',' · iklan']):''):text(lang,['未记录外部来源','External source not recorded','Sumber eksternal belum tercatat']);
 const status=conflict?text(lang,['参数冲突','Parameter conflict','Konflik parameter']):matched?text(lang,['广告编号已匹配','Ad IDs matched','ID iklan cocok']):
  promotion?text(lang,['CRM 推广链接已核实','CRM promotion verified','Promosi CRM terverifikasi']):reported?text(lang,['来源声明','Reported source','Sumber yang dilaporkan']):'';
 return {label,status,source,matched,conflict};
}
export function enrollmentSourcesSummary(items:(EnrollmentSourceAttribution|null|undefined)[],lang:string){
 const displays=items.map(a=>enrollmentSourceDisplay(a,lang));
 const distinct=[...new Set(items.map(a=>JSON.stringify([a?.verified?a.promotionId:null,(a?.sourceEvidence&&Object.keys(a.sourceEvidence.parameters).length?a.sourceEvidence:a?.advertising?.last)?.parameters??{}])))];
 return distinct.length>1?{label:text(lang,['多个来源','Multiple sources','Beberapa sumber']),status:text(lang,['按报名记录查看','See each enrollment','Lihat tiap pendaftaran'])}:displays[0]??enrollmentSourceDisplay(null,lang);
}
