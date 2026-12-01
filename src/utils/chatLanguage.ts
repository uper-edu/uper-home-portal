import {resolveSiteLanguage,supportedSiteLanguage} from './siteLanguagePreference';
import type {SiteLanguage} from './siteMetadata';
export function chatLanguage(preferred?:string,search='',promotion?:SiteLanguage):SiteLanguage {
 return resolveSiteLanguage(search,preferred,promotion);
}


export function chatPreferredLanguage(saved?:string,legacy?:string,initial?:SiteLanguage) {
 return initial??supportedSiteLanguage(saved)??supportedSiteLanguage(legacy);
}

export function chineseChatInput(message: string) {
  const han = message.match(/\p{Script=Han}/gu)?.length ?? 0;
  const latin = message.match(/\p{Script=Latin}/gu)?.length ?? 0;
  return han >= 3 && han >= latin;
}
