import type { PublicEnrollmentClass } from './enrollmentCatalog';

export type PublicHomeCampaign = {
  _id: string; title: string; subtitle: string; image: string;
  slug?: { current: string }; buttonLink: string; buttonText: string;
};
export type PublicHomeNews = {
  _id: string; title: string; image: string; publishedAt: string; slug: { current: string };
};
export type PublicHomeStory = {
  _id: string; name: string; school: string; program: string; quote: string; image: string;
};
export type PublicHomeProgram = {
  id: string; category: string; title: string; desc: string; image: string; badge: string; link: string;
  meta: { term: string; start: string; seats: string; price: string };
};
export type PublicHomeContent = {
  campaigns: PublicHomeCampaign[]; news: PublicHomeNews[]; stories: PublicHomeStory[];
  programs: PublicHomeProgram[]; classes: PublicEnrollmentClass[];
};
export const emptyPublicHomeContent = (): PublicHomeContent => ({ campaigns: [], news: [], stories: [], programs: [], classes: [] });

/** The catalogue is already sorted by first lesson and filtered by public enrollment policy. */
export function featuredHomeClasses(classes: readonly PublicEnrollmentClass[]) {
  const levels = new Set<string>();
  return classes.filter(row => {
    const level = row.level === 'HSK 4A' || row.level === 'HSK 4B' ? 'HSK 4' : row.level;
    if (levels.has(level)) return false;
    levels.add(level);
    return true;
  }).slice(0, 4);
}
