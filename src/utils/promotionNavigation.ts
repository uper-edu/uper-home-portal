import {deliveryKeys,deliveryValue} from './deliveryEvidence.ts';
import evergreenLinks from '../data/evergreenPromotionLinks.json';

export const metaAdParameters = ['meta_campaign_id', 'meta_adset_id', 'meta_ad_id'] as const;
export const otherAdParameters = ['google_campaign_id','google_adgroup_id','google_ad_id','tiktok_campaign_id','tiktok_adgroup_id','tiktok_ad_id'] as const;
export const enrollmentConsultationParameter = 'consult_ref';
export const enrollmentSalesReferenceParameter = 'sales_ref';
export type LearnerSalesLink = {reference:string;salesReference:string;query?:string;enrollmentLevels?:string[]};
export function learnerSalesUrl(origin:string,path:string,link:LearnerSalesLink){
  if(!link.reference||!link.salesReference)throw Error('Missing sales link references');
  const url=new URL(path,origin);
  if(url.origin!==new URL(origin).origin)throw Error('Invalid learner destination');
  const source=new URLSearchParams(link.query);
  for(const key of [...promotionEvidenceKeys,'enrollment_via','wa_context']){
    const values=source.getAll(key);
    if(values.length===1&&values[0])url.searchParams.set(key,values[0]);
  }
  url.searchParams.set(enrollmentConsultationParameter,link.reference);
  url.searchParams.set(enrollmentSalesReferenceParameter,link.salesReference);
  if(path==='/enrollment')url.searchParams.set('level',link.enrollmentLevels?.join(',')||'all');
  if(url.search.length>4096)throw Error('Sales URL exceeds attribution limit');
  return url.href;
}
export const enrollmentConsultationSurfaces = ['/link', '/enrollment', '/chat', '/', '/hsk', '/faq', '/about', '/csca', '/consultancy', '/tours', '/contact', '/campaign', '/news'] as const;
export type EnrollmentConsultationSurface = typeof enrollmentConsultationSurfaces[number];
export const promotionParameters = ['p', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id', ...metaAdParameters,...deliveryKeys, ...otherAdParameters, enrollmentConsultationParameter] as const;
export const promotionEvidenceKeys = ['p', 'lang', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id', 'entry_point', ...metaAdParameters,...deliveryKeys, ...otherAdParameters] as const;

export function metaAdAttribution(params: URLSearchParams) {
  return Object.fromEntries([...metaAdParameters,...deliveryKeys].flatMap<[string,string]>(key => {
    const values = params.getAll(key);
    if(key==='ad_site'||key==='ad_placement')return values.length===1&&deliveryValue(key,values[0])?[[key,values[0]]]:[];
    return values.length === 1 && /^[0-9]{1,32}$/.test(values[0]) ? [[key, values[0]]] : [];
  }));
}
export const promotionLandingPaths = ['/chat', '/link', '/', '/hsk', '/enrollment', '/csca', '/consultancy', '/tours'] as const;
export type PromotionLandingPath = typeof promotionLandingPaths[number];
export type PromotionKind = 'unpaid' | 'paid' | 'unclassified';
export type PublicPromotion = {
  id: string;
  campaignId: string;
  campaignCode: string;
  source: string;
  medium: string;
  promotionKind: PromotionKind;
  content?: string;
  landingPath: PromotionLandingPath;
  language: 'en' | 'id' | 'zh';
};

export const promotionIdPattern = /^[A-Za-z0-9_-]{1,100}$/;
export const promotionCodePattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;
export const promotionEntryPoints = ['linkhub', 'homepage_widget', 'website', 'direct'] as const;
export type PromotionEntryPoint = typeof promotionEntryPoints[number];
export function promotionEntryPoint(value: unknown): PromotionEntryPoint | undefined {
  return promotionEntryPoints.find(entry => entry === value);
}
export function promotionKindForMedium(medium: string): PromotionKind {
  if (medium === 'paid_social' || medium === 'cpc') return 'paid';
  return medium === 'social' ? 'unpaid' : 'unclassified';
}
export function promotionIdentity(params: URLSearchParams) {
  const promotions = params.getAll('p');
  return {
    p: promotions[0] || undefined,
    invalid: promotions.length > 0 && (new Set(promotions).size > 1 || !promotionIdPattern.test(promotions[0])),
    tagged: promotionParameters.some(key => params.has(key)),
  };
}

export function promotionJourneyUrl(target: string, input: URLSearchParams, entry?: PromotionEntryPoint) {
  const url = new URL(target, 'https://uperedu.com');
  const hasNewSource=['p','utm_source','utm_campaign',...metaAdParameters,...deliveryKeys,...otherAdParameters].some(key=>url.searchParams.has(key));
  // A new explicit entry must not be combined with IDs/codes from the previous
  // ad. The source journal independently preserves that earlier touch.
  const inherited=hasNewSource?['lang','entry_point']:[...promotionParameters,'wa_context',enrollmentSalesReferenceParameter];
  for (const key of inherited) {
    if (url.searchParams.has(key)) continue;
    for (const value of input.getAll(key)) url.searchParams.append(key, value);
  }
  if(!hasNewSource&&input.has(enrollmentConsultationParameter)&&input.has(enrollmentSalesReferenceParameter)){
    const via=input.get('enrollment_via');
    if(via==='ai_chat'||via==='whatsapp')url.searchParams.set('enrollment_via',via);
  }
  if(!hasNewSource&&input.has('wa_context')&&input.get('enrollment_via')==='whatsapp'&&!url.searchParams.has('enrollment_via'))url.searchParams.set('enrollment_via','whatsapp');
  if (entry) url.searchParams.set('entry_point', entry);
  else if (input.has('entry_point')) {
    const previous = promotionEntryPoint(input.get('entry_point'));
    if (previous) url.searchParams.set('entry_point', previous);
  }
  return url.pathname + url.search + url.hash;
}

/** Public content navigation is part of the same journey; the landing-page
 * whitelist describes campaign destinations, not all pages a visitor may read.
 */
export function publicPromotionJourneyUrl(target:string,input:URLSearchParams){
  if(!target.startsWith('/')||target.startsWith('//')||/^\/(?:api|crm|inbox|monitor|cms|system|admin|finance|academics|login)(?:\/|\?|#|$)/.test(target))return target;
  return promotionJourneyUrl(target,input);
}

export function promotionEntryUrl(target: '/enrollment' | '/chat' | '/link', input: URLSearchParams, language: PublicPromotion['language'], entry?: PromotionEntryPoint) {
  const {p,invalid}=promotionIdentity(input);
  const chosen=input.get('lang');
  // A quick click must not make the provisional UI language an explicit override.
  if (p && !invalid && chosen===null) return promotionJourneyUrl(target,input,entry);
  const nextLanguage=chosen==='en'||chosen==='id'||chosen==='zh'?chosen:language;
  const destination = `${target}?lang=${nextLanguage}`;
  return promotionJourneyUrl(destination,input,entry);
}

export function linkHubReturnUrl(input: URLSearchParams, language: PublicPromotion['language']) {
  if (promotionEntryPoint(input.get('entry_point')) !== 'linkhub') return undefined;
  return promotionEntryUrl('/link',input,language);
}

export function isWebsitePromotion(id: string) {
  return evergreenLinks.some(link => link.id === id && link.source === 'website');
}

export function websitePromotionUrl(target: '/link' | '/chat', input: URLSearchParams, entry: PromotionEntryPoint, language?: string) {
  const preset = evergreenLinks.find(link => link.source === 'website' && link.landingPath === target);
  const destination = !promotionIdentity(input).tagged && preset
    ? target + '?' + new URLSearchParams({p:preset.id, ...(/^(en|id|zh)(?:-|$)/i.test(language || '') ? {lang:language!.slice(0,2).toLowerCase()} : {})})
    : target;
  return promotionJourneyUrl(destination, input, entry);
}
