import type { PublicHomeContent } from '../src/utils/publicHomeContent.ts';
import { projectContent } from '../cloud/mysql/content-query.mjs';

type Reader = { execute: (sql: string, params?: any[]) => Promise<any> };
const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const safeUrl = (value: unknown) => {
  const raw = text(value);
  if (raw.startsWith('/') && !raw.startsWith('//') && !raw.includes('\\')) return raw;
  try { const url = new URL(raw); return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''; }
  catch { return ''; }
};
const image = (value: any) => {
  const direct = safeUrl(typeof value === 'string' ? value : value?.url || value?.asset?.url);
  if (direct) return direct;
  const legacy = text(value?.asset?._ref).match(/^image-([a-zA-Z0-9]+)-(\d+x\d+)-([a-zA-Z0-9]+)$/);
  return legacy ? `https://cdn.sanity.io/images/xtbhepdi/production/${legacy[1]}-${legacy[2]}.${legacy[3]}` : '';
};
const slug = (item: any) => text(item.slug?.current || item.slug);
const identity = (item: any) => text(item._id || item.id);
/** Class facts must come from Enrollment, never from a second marketing schedule. */
export function isEnrollmentProgram(item: any) {
  const category = text(item.category).replace(/[^\p{L}\p{N}]/gu, '').toUpperCase();
  let path = '';
  try { path = new URL(safeUrl(item.link), 'https://uperedu.com').pathname; } catch { /* invalid link */ }
  return category === 'HSK' || path === '/hsk' || path.startsWith('/hsk/') || path === '/enrollment' || path.startsWith('/enrollment/');
}
export async function readPublicHomeContent(db: Reader): Promise<Omit<PublicHomeContent, 'classes'>> {
  const read = async (name: string, query: string) => {
    const [rows] = await db.execute('SELECT items,items_text FROM cms_collections WHERE name=?', [name]);
    const row = rows[0];
    if (!row) throw Error('Public content unavailable');
    const items = row.items_text != null ? JSON.parse(row.items_text) : row.items;
    if (!Array.isArray(items)) throw Error('Public content unavailable');
    return projectContent(items.filter(item => item && typeof item === 'object' && item.isActive !== false), query);
  };
  const [campaigns, news, stories, programs] = await Promise.all([
    read('campaigns', '*[_type == "campaign" && isActive == true] | order(_createdAt desc)'),
    read('news', '*[_type == "news"] | order(publishedAt desc)'),
    read('studentStories', '*[_type == "studentStory"]'),
    read('trendingPrograms', '*[_type == "trendingProgram" && isActive == true] | order(order asc)'),
  ]);
  return {
    campaigns: campaigns.filter(item => text(item.title)).slice(0, 8).map(item => ({
      _id: identity(item), title: text(item.title), subtitle: text(item.subtitle), image: image(item.image),
      ...(slug(item) ? {slug: {current: slug(item)}} : {}),
      buttonLink: safeUrl(item.buttonLink) || '/tours', buttonText: text(item.buttonText),
    })),
    news: news.filter(item => text(item.title) && slug(item)).slice(0, 8).map(item => ({
      _id: identity(item), title: text(item.title), slug: {current: slug(item)},
      image: image(item.images?.[0] || item.image), publishedAt: text(item.publishedAt),
    })),
    stories: stories.filter(item => text(item.name) && text(item.quote)).slice(0, 8).map(item => ({
      _id: identity(item), name: text(item.name), school: text(item.school), program: text(item.program), quote: text(item.quote), image: image(item.image),
    })),
    programs: programs.filter(item => !isEnrollmentProgram(item) && text(item.title) && safeUrl(item.link)).slice(0, 12).map(item => ({
      id: identity(item), category: text(item.category), title: text(item.title), desc: text(item.desc),
      image: image(item.image), badge: text(item.badge), link: safeUrl(item.link),
      meta: { term: text(item.term), start: text(item.startDate), seats: text(item.seats), price: text(item.price) },
    })),
  };
}
