import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import {resolveSiteLanguage,readSiteLanguagePreference,saveSiteLanguagePreference} from '../utils/siteLanguagePreference';
import {learnerPreviewToken} from '../utils/enrollmentLearnerPreview';

import en from './locales/en.json';
import id from './locales/id.json';
import zh from './locales/zh.json';

const detector = new LanguageDetector().addDetector({
  name: 'savedPortalLanguage',
  lookup() { return resolveSiteLanguage(typeof window==='undefined'?'':window.location.search,readSiteLanguagePreference()); },
  cacheUserLanguage: saveSiteLanguagePreference,
});

i18n
  .use(detector)
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      id: { translation: id },
      zh: { translation: zh },
    },
    fallbackLng: 'en',
    supportedLngs: ['id', 'en', 'zh'],
    nonExplicitSupportedLngs: true,
    returnNull: false,
    returnEmptyString: false,
    detection: {
      order: ['savedPortalLanguage'],
      caches: typeof window !== 'undefined' && !learnerPreviewToken() ? ['savedPortalLanguage'] : [],
    },
    interpolation: {
      escapeValue: false, // React already safe from xss
    },
  });

// Route modules register their copy before rendering. Keep the existing keys
// and English fallback without making public entry pages download that copy.
export function addRouteTranslations(section: string, translations: Record<'id'|'en'|'zh', object>) {
  for (const [language, copy] of Object.entries(translations)) {
    i18n.addResourceBundle(language, 'translation', {[section]:copy});
  }
}

export default i18n;
