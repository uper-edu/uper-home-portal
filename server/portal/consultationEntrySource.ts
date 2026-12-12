import {metaSource} from '../../src/utils/metaConversions.ts';
import {metaAdParameters} from '../../src/utils/promotionNavigation.ts';
import type {ConversionSource} from '../../src/utils/consultationConversion.ts';
import type {MonitorChannel} from '../../src/utils/consultationMonitor.ts';

const publicPath=(value:unknown)=>typeof value==='string'&&/^\/(?:chat|enrollment)(?:\/[\w-]+)?$/.test(value)?value:undefined;
const normalized=(value:unknown)=>typeof value==='string'?value.trim().toLowerCase():'';
const organicMedia=new Set(['social','organic','direct','referral']);
const paidMedia=new Set(['paid_social','paid','cpc','ppc','paid_search','cpm']);

/** Classify the first recorded entry for monitoring without changing the raw source. */
export function consultationEntrySource(channel:MonitorChannel,raw:any):{source:ConversionSource;sourcePath?:string}{
  const touch=raw?.first??raw;
  if(channel==='whatsapp'){
    if(touch?.source_type==='ad')return {source:'meta_direct'};
    if(touch?.kind==='first_party_entry')return {source:'web_handoff',sourcePath:publicPath(touch.landingPath??touch.path??touch.surface)};
    if(touch?.kind==='direct')return {source:'organic'};
    return {source:touch?.source_type||touch?.kind?'other':'unknown'};
  }

  const page=typeof touch?.page==='string'?touch.page:'';
  const [path,query]=page.split('?',2);
  const parsed=metaSource(query??'',path||'/chat');
  const parameters={...parsed.parameters,...touch?.parameters};
  const sourcePath=publicPath(path||touch?.landingPath);
  const medium=normalized(parameters.utm_medium??touch?.utm_medium??touch?.medium);
  const platform=normalized(parameters.utm_source??touch?.utm_source);
  if(organicMedia.has(medium)||touch?.kind==='direct')return {source:'organic',sourcePath};

  const hasAdId=metaAdParameters.some(key=>/^\d{1,32}$/.test(String(parameters[key]??touch?.[key]??'')));
  const isMeta=hasAdId||touch?.platform==='meta'||/^(meta|facebook|instagram|fb|ig)$/.test(platform);
  if(isMeta&&(hasAdId||paidMedia.has(medium)))return {source:'meta_chat',sourcePath};

  if(normalized(parameters.utm_campaign)==='social-bio'||isMeta&&normalized(parameters.utm_content)==='profile-bio')
    return {source:'organic',sourcePath};
  return {source:platform||medium||touch?.platform||Object.values(parameters).some(Boolean)?'other':'unknown',sourcePath};
}
