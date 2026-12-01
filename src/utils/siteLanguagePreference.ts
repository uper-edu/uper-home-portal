import type {SiteLanguage} from './siteMetadata';

export const defaultSiteLanguage:SiteLanguage='en';
export const siteLanguagePreferenceKey='i18nextLng';
export function supportedSiteLanguage(value:unknown):SiteLanguage|undefined {
  return value==='en'||value==='id'||value==='zh'?value:undefined;
}
export function requestedSiteLanguage(search:string) {
  return supportedSiteLanguage(new URLSearchParams(search).get('lang'));
}
export function resolveSiteLanguage(search='',preferred?:string,promotion?:SiteLanguage):SiteLanguage {
  return requestedSiteLanguage(search)??promotion??supportedSiteLanguage(preferred)??defaultSiteLanguage;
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
