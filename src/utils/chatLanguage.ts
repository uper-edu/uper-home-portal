import {resolveSiteLanguage,supportedSiteLanguage} from './siteLanguagePreference';
import type {SiteLanguage} from './siteMetadata';
export function chatLanguage(preferred?:string,search='',promotion?:SiteLanguage):SiteLanguage {
 return resolveSiteLanguage(search,preferred,promotion);
}


export function chatPreferredLanguage(saved?:string,legacy?:string,initial?:SiteLanguage) {
 return initial??supportedSiteLanguage(saved)??supportedSiteLanguage(legacy);
}

export type ChatLanguageState={language:SiteLanguage;selected:boolean};
/** Profile refreshes follow the page language until the learner picks a Chat language.
 * Embedded Chat leaves the host page URL unchanged, so its own choice must not be
 * replaced by the page's ?lang= when the saved profile notifies this workspace. */
export function chatLanguageAfterProfileRefresh(current:ChatLanguageState,resolved:SiteLanguage):ChatLanguageState {
 return current.selected||current.language===resolved?current:{...current,language:resolved};
}

export function chineseChatInput(message: string) {
  const han = message.match(/\p{Script=Han}/gu)?.length ?? 0;
  const latin = message.match(/\p{Script=Latin}/gu)?.length ?? 0;
  return han >= 3 && han >= latin;
}
