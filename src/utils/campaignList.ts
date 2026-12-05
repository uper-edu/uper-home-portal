import type {CrmCampaignRecord} from '../types/crmCampaign';
export const campaignListPageSize=50;
export const campaignListSorts=['updated','review','start'] as const;
export type CampaignListSort=typeof campaignListSorts[number];
export function campaignListSort(value:unknown):CampaignListSort{return campaignListSorts.find(v=>v===value)??'updated';}
const instant=(raw:string)=>{const n=Date.parse(raw);return Number.isFinite(n)?n:0;};
export function sortCampaignList(rows:CrmCampaignRecord[],sort:CampaignListSort,review?:{available:boolean;counts:Record<string,number>}){
 const start=(r:CrmCampaignRecord)=>r.startDate&&/^\d{4}-\d{2}-\d{2}$/.test(r.startDate)?r.startDate+'T'+(r.startTime||'00:00'):'9999';
 return rows.slice().sort((a,b)=>{
  const order=sort==='review'&&review?.available?(review.counts[b.id]??0)-(review.counts[a.id]??0):sort==='start'?start(a).localeCompare(start(b)):0;
  return order||instant(b.updatedAt)-instant(a.updatedAt)||a.code.localeCompare(b.code)||a.id.localeCompare(b.id);
 });
}
export function campaignListPage(rows:CrmCampaignRecord[],raw:number){const count=Math.max(1,Math.ceil(rows.length/campaignListPageSize)),page=Math.min(count,Math.max(1,Number.isSafeInteger(raw)?raw:1));return {page,pageCount:count,rows:rows.slice((page-1)*campaignListPageSize,page*campaignListPageSize)};}
export function campaignListHref(base:string,id:string,tab='overview'){
 const url=new URL(base,'https://example.invalid');url.hash='';url.searchParams.set('tab','campaigns');url.searchParams.set('campaign',id);url.searchParams.set('campaignView',tab);for(const key of ['campaignArea','sourceIssue','sourceCampaign','lead','leadView'])url.searchParams.delete(key);return url.pathname+url.search;
}
