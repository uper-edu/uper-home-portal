import type {SiteLanguage} from './siteMetadata';

export const defaultSiteLanguage:SiteLanguage='en';
export const siteLanguagePreferenceKey='i18nextLng';
export function supportedSiteLanguage(value:unknown):SiteLanguage|undefined {
  return value==='en'||value==='id'||value==='zh'?value:undefined;
}
export function requestedSiteLanguage(search:string) {
  return supportedSiteLanguage(new URLSearchParams(search).get('lang'));
}
export function courseLanding(pathname:string,search:string){
  if(/^\/(?:hsk(?:\/[1-4])?\/?)?$/.test(pathname))return true;
  if(!/^\/enrollment(?:\/[a-zA-Z0-9-]{1,64})?\/?$/.test(pathname)||
    /^\/enrollment\/(?:payment|mine|assist|help|recover|interest)\/?$/i.test(pathname))return false;
  const params=new URLSearchParams(search);
  return !params.has('order')&&!params.has('learnerPreview')&&!params.has('appointmentId')&&params.get('apply')!=='1'&&params.get('view')!=='rules';
}
export function resolveSiteLanguage(search='',preferred?:string,promotion?:SiteLanguage,pathname=''):SiteLanguage {
  return requestedSiteLanguage(search)??promotion??supportedSiteLanguage(preferred)??(courseLanding(pathname,search)?'id':defaultSiteLanguage);
}
export function readSiteLanguagePreference() {
  try { return supportedSiteLanguage(window.localStorage.getItem(siteLanguagePreferenceKey)); }
  catch { return undefined; }
}
export function saveSiteLanguagePreference(language:string) {
  if(!supportedSiteLanguage(language))return;
  try {
    const storage=window.localStorage;
    if(storage.getItem(siteLanguagePreferenceKey)!==language)storage.setItem(siteLanguagePreferenceKey,language);
  } catch { /* A blocked preference write must not interrupt language selection. */ }
}
