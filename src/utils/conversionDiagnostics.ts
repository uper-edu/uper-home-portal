import {freshConversionMatching,usableMetaIdentifier} from './conversionMatching';
import {usableCtwaMatching} from './metaWhatsApp';
export const conversionMatchingFields=['em','ph','external_id','fbc','fbp','ctwa_clid','IP','UA'] as const;
export type MatchingCoverage=Record<typeof conversionMatchingFields[number],'present'|'missing'|'expired'|'excluded'|'unavailable'>;
/** Status only. Never return a contact hash, click value, IP, UA or encrypted payload. */
export function conversionMatchingCoverage(value:Record<string,string>|undefined,excluded=false,now=Date.now()):MatchingCoverage{
 return Object.fromEntries(conversionMatchingFields.map(key=>{
  if(excluded)return [key,'excluded'];
  if(!value)return [key,'unavailable'];
  const v=value[key==='IP'?'clientIp':key==='UA'?'userAgent':key];
  if(!v)return [key,'missing'];
  if(!freshConversionMatching(value,now)||key==='fbc'&&!usableMetaIdentifier(v,'fbc',now)||key==='fbp'&&!usableMetaIdentifier(v,'fbp',now)||key==='ctwa_clid'&&!usableCtwaMatching(value,now))return [key,'expired'];
  return [key,'present'];
 })) as MatchingCoverage;
}
