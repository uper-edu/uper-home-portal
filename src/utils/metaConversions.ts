import {deliveryKeys,deliveryValue,deliveryEvidence} from './deliveryEvidence.ts';
/** Meta source evidence is never an identity, permission, or a verified CRM campaign. */
export type MetaEnvironment = 'dev'|'test'|'prod';
export type MetaMode = 'simulation'|'test_events'|'live';
export type MetaSettings = {revision:number;enabled:boolean;pixelEnabled?:boolean;mode:MetaMode;datasetId:string;testEventCode:string;generation:string;enabledAt:string|null;policyVersion:string};
export const metaPolicyVersion='2026-12-03';
export const metaRetentionMs=180*24*60*60*1000;
export const metaSourceKeys=['p',...deliveryKeys,'utm_source','utm_medium','utm_campaign','utm_content','utm_term','utm_id','meta_campaign_id','meta_adset_id','meta_ad_id','google_campaign_id','google_adgroup_id','google_ad_id','tiktok_campaign_id','tiktok_adgroup_id','tiktok_ad_id'] as const;
export type MetaSource = {landingPath:string;parameters:Partial<Record<typeof metaSourceKeys[number],string>>;evidence?:{key:string;value:string}[];conflicts:string[];status:'reported'|'verified'|'conflict';platform?:'meta'|'google'|'tiktok';observedAt?:string;verifiedAccountId?:string;verifiedAt?:string};
export const metaPublicPath=(path:string)=>path==='/'||path==='/chat'||path==='/enrollment'||/^\/hsk(?:\/[1-4])?$/.test(path)||/^\/enrollment\/[a-zA-Z0-9_-]+$/.test(path)&&!['mine','payment','assist','interest','help','recover'].includes(path.split('/')[2]);
export function metaSource(input:string|URLSearchParams,path='/'):MetaSource {
  const params=typeof input==='string'?new URLSearchParams(input.slice(0,4096)):(input??new URLSearchParams());
  const parameters:MetaSource['parameters']={},conflicts:string[]=[],evidence:{key:string;value:string}[]=[];
  for(const key of metaSourceKeys){
    const values=params.getAll(key);
    for(const value of values.slice(0,4))evidence.push({key,value:value.slice(0,191)});
    if(!values.length)continue;
    if(values.length!==1||deliveryKeys.some(k=>k===key)&&!deliveryValue(key,values[0])||values[0].length>191||/[\x00-\x1f\x7f]/.test(values[0])||/^(meta|google|tiktok)_/.test(key)&&!/^\d{1,32}$/.test(values[0])){conflicts.push(key);continue;}
    parameters[key]=values[0];
  }
  if(deliveryEvidence(parameters).conflict)conflicts.push('ad_placement');
  const platform=Object.keys(parameters).some(k=>k.startsWith('meta_'))||/^(facebook|instagram|meta|fb|ig)$/i.test(parameters.utm_source||'')?'meta' as const:
    Object.keys(parameters).some(k=>k.startsWith('google_'))||/^(google|youtube)$/i.test(parameters.utm_source||'')?'google' as const:
    Object.keys(parameters).some(k=>k.startsWith('tiktok_'))||/^tiktok$/i.test(parameters.utm_source||'')?'tiktok' as const:undefined;
  return {landingPath:metaPublicPath(path)?path:'/',parameters,evidence,conflicts,status:conflicts.length?'conflict':'reported',...(platform?{platform}:{})};
}
export function hasMetaSource(source:MetaSource){return Object.keys(source.parameters).length>0||source.conflicts.length>0;}
export function metaSourceHeader(source:MetaSource){
  const params=new URLSearchParams();let limited=false;
  for(const item of source.evidence??Object.entries(source.parameters).map(([key,value])=>({key,value:value!}))){
    const candidate=new URLSearchParams(params);candidate.append(item.key,item.value);
    if(encodeURIComponent(JSON.stringify({path:source.landingPath,query:candidate.toString(),conflicts:source.conflicts,observedAt:source.observedAt})).length>7000){limited=true;continue;}
    params.append(item.key,item.value);
  }
  return encodeURIComponent(JSON.stringify({path:source.landingPath,query:params.toString(),conflicts:[...source.conflicts,...(limited?['evidence_limit']:[])],...(source.observedAt?{observedAt:source.observedAt}:{})}));
}
export function metaSourceFromHeader(input:unknown,now=Date.now()):MetaSource {
  if(typeof input!=='string'||input.length>8192)return metaSource('');
  try{const raw=JSON.parse(decodeURIComponent(input)),source=metaSource(typeof raw.query==='string'?raw.query:'',typeof raw.path==='string'?raw.path:'/');
    const at=Date.parse(raw.observedAt??'');if(Number.isFinite(at)&&at<=now+60000&&now-at<metaRetentionMs)source.observedAt=new Date(at).toISOString();
    if(Array.isArray(raw.conflicts)&&raw.conflicts.length)source.conflicts=[...new Set([...source.conflicts,...raw.conflicts.filter((key:unknown)=>typeof key==='string'&&((metaSourceKeys as readonly string[]).includes(key)||key==='evidence_limit'))])];
    if(source.conflicts.length)source.status='conflict';return source;
  }catch{return metaSource('');}
}
export function emptyMetaSettings():MetaSettings{return {revision:0,enabled:false,pixelEnabled:false,mode:'simulation',datasetId:'',testEventCode:'',generation:'',enabledAt:null,policyVersion:metaPolicyVersion};}
export type MetaBrowserEvent='PageView'|'ViewContent';
export type MetaEventName='LeadSubmitted'|'SubmitApplication'|'Lead'|'InitiateCheckout'|'Purchase'|MetaBrowserEvent;
export type MetaBrowserView={eventId:string;event:MetaBrowserEvent;path:string;classId?:string};
const browserEventId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export function parseMetaBrowserView(body:unknown):MetaBrowserView|undefined{
  if(!body||typeof body!=='object'||Array.isArray(body))return;
  const input=body as Record<string,unknown>;
  if(Object.keys(input).some(key=>!['eventId','event','path','classId'].includes(key)))return;
  const path=typeof input.path==='string'&&input.path.length<=512&&/^[A-Za-z0-9_\-/]+$/.test(input.path)?input.path:undefined;
  if(typeof input.eventId!=='string'||!browserEventId.test(input.eventId)||!path||!metaPublicPath(path))return;
  if(input.event==='PageView')return input.classId===undefined?{eventId:input.eventId,event:'PageView',path}:undefined;
  return input.event==='ViewContent'&&typeof input.classId==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(input.classId)&&path==='/enrollment/'+input.classId
    ?{eventId:input.eventId,event:'ViewContent',path,classId:input.classId}:undefined;
}
export type MetaEventState='suppressed'|'pending'|'sending'|'accepted'|'simulated'|'rejected'|'failed'|'unknown'|'cancelled'|'expired';
export const metaEventStates:MetaEventState[]=['suppressed','pending','sending','accepted','simulated','rejected','failed','unknown','cancelled','expired'];
export function metaAdLink(path:'/enrollment'|'/chat',language:'zh'|'en'|'id'){
  return `https://uperedu.com${path}?lang=${language}&meta_campaign_id={{campaign.id}}&meta_adset_id={{adset.id}}&meta_ad_id={{ad.id}}&utm_source={{site_source_name}}&ad_placement={{placement}}&utm_medium=paid_social&utm_campaign={{campaign.id}}&utm_content={{ad.id}}`;
}
