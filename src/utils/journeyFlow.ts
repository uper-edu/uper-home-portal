import {journeyFacets,type JourneyPath,type JourneySlice} from './journeyReport.ts';
import type {JourneyOverlap,JourneyReport,ReviewReport,ReviewStage,JourneyDimension} from './journeyReport';
import type {MetaPerformanceView} from './metaAdsPerformance';

export type Population=Record<ReviewStage,number>&JourneyOverlap;
export type PopulationRow=Population&{
  id:string;name:string;spend?:number|null;net?:number|null;
  ad?:MetaPerformanceView['rows'][number];match?:JourneyReport['ads'][number];
  campaign?:string;adset?:string;combination?:JourneySlice;
};
const keys=['acquired','qualified','registered','buyers','orderedOnly','consultedOnly','registeredBuyers','qualifiedRegistered'] as const;
export function sumPopulation(rows:Population[]):Population{
  const total={acquired:0,qualified:0,registered:0,buyers:0,orderedOnly:0,consultedOnly:0,registeredBuyers:0,qualifiedRegistered:0};
  for(const row of rows)for(const key of keys)total[key]+=row[key];
  return total;
}
export const isAdDimension=(dimension:JourneyDimension)=>dimension==='ad'||dimension==='adset'||dimension==='campaign';
export function adPopulations(report:JourneyReport,ads:MetaPerformanceView['rows'],dimension:JourneyDimension):PopulationRow[]{
  const byId=new Map(report.ads.map(r=>[r.adId,r]));
  const groups=new Map<string,PopulationRow>();
  for(const ad of ads){
    const match=byId.get(ad.adId);
    if(!match)continue;
    const id=dimension==='campaign'?ad.campaignId:dimension==='adset'?ad.adsetId:ad.adId;
    const name=dimension==='campaign'?ad.campaignName:dimension==='adset'?ad.adsetName:ad.adName;
    let row=groups.get(id);
    if(!row){
      row={...sumPopulation([]),id,name:name||id,spend:0,net:0,
        ...(dimension==='campaign'?{campaign:id}:dimension==='adset'?{adset:id}:{ad,match})};
      groups.set(id,row);
    }
    // Acquisition is assigned once before grouping. Do not add returns or order-linked customers across ads.
    for(const key of keys)row[key]+=match[key];
    row.spend=ad.spend==null||row.spend==null?null:row.spend+ad.spend;
    row.net=match.net==null||row.net==null?null:row.net+match.net;
  }
  return [...groups.values()].sort((a,b)=>(b.spend??-1)-(a.spend??-1));
}
export function reviewPopulations(report:ReviewReport,name:(id:string)=>string):PopulationRow[]{
  return report.channels.map(row=>({...row,id:row.channel,name:row.label||name(row.channel)}))
    .sort((a,b)=>b.consultedOnly+b.orderedOnly-a.consultedOnly-a.orderedOnly);
}

export function matchesSlice(path:JourneyPath,slice:JourneySlice){
  return journeyFacets.every(key=>slice[key]===undefined||path[key]===slice[key]);
}

export function pathCombination(path:JourneyPath):JourneySlice{
  const {origin,advert,level,format}=path;
  return {origin,...(advert?{advert}:{}),level,format};
}

export function pathPopulations(paths:JourneyPath[]){
  const groups=new Map<string,Population>();
  for(const path of paths){
    const group=groups.get(path.group)??sumPopulation([]);
    group.acquired+=path.count;
    group.qualified+=path.qualified;
    group.consultedOnly+=path.consultedOnly;
    group.orderedOnly+=path.orderedOnly;
    if(path.registered){
      group.registered+=path.count;
      group.qualifiedRegistered+=path.qualified;
      if(path.paid)group.registeredBuyers+=path.count;
    }
    if(path.paid)group.buyers+=path.count;
    groups.set(path.group,group);
  }
  return groups;
}

// The four links at each junction are the joint distribution, not a subtraction of unrelated totals.
// A missing intersection never implies that everyone followed the most common path.
export function populationLinks(row:Population){
  const n=row.acquired;
  if(!Number.isFinite(n)||n<=0)return [];
  const pairs=[
    [n,row.qualified,row.qualified],
    [row.qualified,row.registered,row.qualifiedRegistered],
    [row.registered,row.buyers,row.registeredBuyers]
  ];
  const links=pairs.flatMap(([left,right,both],step)=>[
    {step,from:true,to:true,count:both,start:0,end:0},
    {step,from:true,to:false,count:left-both,start:both,end:right},
    {step,from:false,to:true,count:right-both,start:left,end:both},
    {step,from:false,to:false,count:n-left-right+both,start:left+right-both,end:left+right-both},
  ]);
  return links.some(l=>!Number.isSafeInteger(l.count)||l.count<0)?[]:links.filter(l=>l.count);
}
