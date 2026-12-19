import {deliveryValue,deliveryKeys} from './deliveryEvidence';
import type {CampaignPromotionLink} from '../types/crmCampaign.ts';
import {metaAdAttribution, promotionLandingPaths, promotionKindForMedium, promotionCodePattern} from './promotionNavigation';
import {normalizeEnrollmentLevels} from './enrollmentLevelFilter';
import {threadsPromotionId} from './threadsPromotion';

export const PROMOTION_EXPERIENCE = 'questionnaire_assessment_consultation';
export const PROMOTION_EXPERIENCE_LABEL = 'Questionnaire → assessment when applicable → AI consultation';
export const PROMOTION_SOURCES = ['instagram','facebook','youtube','tiktok','google','whatsapp','uper_newsletter'];
export const PROMOTION_MEDIA = ['paid_social','social','cpc','messaging','group_message','direct_message','email','poster','flyer','table_card','referral'];
export const PROMOTION_MEDIUM_LABELS: Record<string,string> = {paid_social:'Paid social ad',social:'Organic social post',cpc:'Paid search ad',messaging:'Messaging',group_message:'Group message',direct_message:'Direct message',email:'Email',poster:'Poster',flyer:'Flyer',table_card:'Table card',referral:'Referral'};
export function promotionInput(input: any) {
 const source=typeof input.source==='string'?input.source.trim().toLowerCase():'';
 const medium=typeof input.medium==='string'?input.medium.trim().toLowerCase():'';
 const name=typeof input.name==='string'?input.name.trim():'';
 if(!/^[a-z0-9][a-z0-9_-]{0,79}$/.test(source)||!PROMOTION_MEDIA.includes(medium)||!['en','id','zh'].includes(input.language)||input.experience!==PROMOTION_EXPERIENCE||name.length>120)
  throw Object.assign(Error('Select a source, medium, language and supported entry experience. Source codes use letters, numbers, underscores or hyphens.'),{status:400});
 const landingPath = input.landingPath === undefined ? undefined : promotionLandingPaths.find(path => path === input.landingPath);
 const enrollmentLevels = normalizeEnrollmentLevels(input.enrollmentLevels);
 if (input.enrollmentLevels !== undefined && (!enrollmentLevels || (enrollmentLevels.length && landingPath !== '/enrollment')))
  throw Object.assign(Error('Check the default enrollment levels.'), {status:400});
 const promotionKind = input.promotionKind ?? promotionKindForMedium(medium);
 const content = typeof input.content === 'string' ? input.content.trim() : input.content;
 if ((input.landingPath !== undefined && !landingPath) ||
     !['paid', 'unpaid', 'unclassified'].includes(promotionKind) ||
     (input.promotionKind !== undefined && promotionKind === 'unclassified') ||
     (promotionKindForMedium(medium) !== 'unclassified' && promotionKind !== promotionKindForMedium(medium)) ||
     (content !== undefined && content !== '' && (typeof content !== 'string' || !promotionCodePattern.test(content))))
  throw Object.assign(Error('Check the landing page, promotion type and placement code.'), {status:400});
 return {...(landingPath ? {landingPath} : {}), ...(enrollmentLevels?.length ? {enrollmentLevels} : {}), ...(input.promotionKind !== undefined ? {promotionKind} : {}), ...(content ? {content} : {}), name:name||`${source} · ${medium} · ${input.language}`,source,medium,language:input.language as 'en'|'id'|'zh',experience:PROMOTION_EXPERIENCE as typeof PROMOTION_EXPERIENCE};
}
export function campaignPromotionPath(link:CampaignPromotionLink,campaignCode:string,adQuery?:URLSearchParams) {
 const path = promotionLandingPaths.find(path => path === link.landingPath) ?? '/chat';
 const params = new URLSearchParams({
   p: link.id,
   lang: link.language,
   utm_source: link.source,
   utm_medium: link.medium,
   utm_campaign: campaignCode,
   ...(link.content ? {utm_content:link.content} : {}),
 });
 const levels = path === '/enrollment' ? normalizeEnrollmentLevels(link.enrollmentLevels) : undefined;
 if (levels?.length) {
   params.set('level',levels.join(','));
 }
 // Only paid and targeted links accept the allowlisted delivery fields. Saved UTM and p always win.
 if (adQuery && (levels?.length || promotionKindForMedium(link.medium)==='paid')) {
   const fields=metaAdAttribution(adQuery);
   // An ambiguous delivery field must not turn into a clean ad match after a redirect.
   if(!deliveryKeys.some(key=>adQuery.has(key)&&!fields[key])&&adQuery.getAll('utm_source').length<=1){
     for (const [key,value] of Object.entries(fields)) params.set(key,value);
     const site=deliveryValue('ad_site',adQuery.get('utm_source'));
     if(site&&fields.meta_ad_id&&!fields.ad_site)params.set('ad_site',site);
   }
 }
 return `${path}?${params}`;
}

export function campaignPromotionUrl(link:CampaignPromotionLink,origin:string,campaignCode:string) {
 return new URL(campaignPromotionPath(link,campaignCode),origin).toString();
}

export const PROMOTION_SHORT_CODE_PREFIX = '/s';

export function promotionIdForShortSlug(slug:string) {
 return threadsPromotionId(slug) ?? slug;
}

export function campaignPromotionShortUrl(id:string,origin:string,shortCode?:string) {
 const path=`${PROMOTION_SHORT_CODE_PREFIX}/${encodeURIComponent(threadsPromotionId(id) ?? shortCode ?? id)}`;
 return new URL(path,origin).toString();
}

export function promotionIdPrefix(values: ReturnType<typeof promotionInput>) {
 const parts = [values.source.slice(0,20), values.medium];
 if (values.content) parts.push(values.content.toLowerCase().slice(0,24));
 return parts.join('-').replaceAll('_','-');
}
