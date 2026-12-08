import {hasMetaSource,type MetaSource} from './metaConversions';
export type SourceReference={touchId:string;kind:string;businessId:string;source:MetaSource};
export type ConversionSourceProjection={version:1;first?:SourceReference;last?:SourceReference;providers:Partial<Record<'meta'|'google'|'tiktok',{first:SourceReference;last:SourceReference}>>;conflicts:SourceReference[]};
/** Only public source dimensions; never copy a contact, click, UA/IP, or nested snapshot. */
function dimensions(source:MetaSource):MetaSource{
 const {landingPath,parameters,evidence,conflicts,status,platform,observedAt,verifiedAccountId,verifiedAt}=source;
 return {landingPath,parameters,evidence,conflicts,status,...(platform?{platform}:{}),...(observedAt?{observedAt}:{}),...(verifiedAccountId?{verifiedAccountId,verifiedAt}:{})};
}
export function conversionSourceProjection(rows:{id?:string;business_kind?:string;business_id?:string;first_source:MetaSource;last_source:MetaSource}[]):ConversionSourceProjection{
 const seen=new Map<string,SourceReference>();
 for(const row of rows)for(const source of [row.last_source,row.first_source])if(source&&hasMetaSource(source)){
  const ref={touchId:row.id??'',kind:row.business_kind??'',businessId:row.business_id??'',source:dimensions(source)};
  const key=JSON.stringify([ref.source.parameters,ref.source.conflicts,ref.source.observedAt??'']);
  if(!seen.has(key))seen.set(key,ref);
 }
 // Input rows are newest first. Unknown click times remain unknown, rather than
 // borrowing a later save time and pretending it was an advertising click time.
 const refs=[...seen.values()].reverse();
 const known=refs.filter(ref=>Number.isFinite(Date.parse(ref.source.observedAt??''))).sort((a,b)=>Date.parse(a.source.observedAt!)-Date.parse(b.source.observedAt!));
 let cursor=0;for(let i=0;i<refs.length;i++)if(Number.isFinite(Date.parse(refs[i].source.observedAt??'')))refs[i]=known[cursor++];
 const valid=refs.filter(ref=>!ref.source.conflicts.length),providers:ConversionSourceProjection['providers']={};
 for(const platform of ['meta','google','tiktok'] as const){const group=valid.filter(ref=>ref.source.platform===platform);if(group.length)providers[platform]={first:group[0],last:group.at(-1)!};}
 return {version:1,first:valid[0],last:valid.at(-1),providers,conflicts:refs.filter(ref=>ref.source.conflicts.length>0)};
}
export function extendConversionSourceProjection(previous:ConversionSourceProjection|undefined,row:{id:string;business_kind:string;business_id:string;first_source:MetaSource;last_source:MetaSource}){
 const refs=previous?[previous.last,previous.first,...Object.values(previous.providers).flatMap(pair=>pair?[pair.last,pair.first]:[]),...previous.conflicts].filter((r):r is SourceReference=>!!r):[];
 return conversionSourceProjection([row,...refs.map(ref=>({id:ref.touchId,business_kind:ref.kind,business_id:ref.businessId,first_source:ref.source,last_source:ref.source}))]);
}
