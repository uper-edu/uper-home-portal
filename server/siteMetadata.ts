import {reportHttpFailure,reportFailure} from './failures.ts';
import {renderPublicDocument} from './publicPageRenderer.tsx';
import {privateDiscoveryRequest,publicCourseLevel,courseDiscoverySchema,type PublicCourse} from '../src/utils/publicDiscovery.ts';
import type {PublicHomeContent} from "../src/utils/publicHomeContent.ts";
import type {PublicDiscoveryData} from '../src/utils/publicDiscoveryData.ts';
import type {PublicEnrollmentAppointment} from '../src/services/enrollmentClassDetails.ts';
import {promotionEvidenceKeys} from '../src/utils/promotionNavigation.ts';
import type {PublicEnrollmentClass} from '../src/utils/enrollmentCatalog.ts';
import fs from "node:fs/promises";
import path from "node:path";
import type { Express } from "express";
import {
  cleanPath,
  isPrivatePath,
  resolveMetadata,
  robotsFor,
  publicContentMetadata,
  type Metadata,
} from "../src/utils/siteMetadata.ts";
import {resolveSiteLanguage} from '../src/utils/siteLanguagePreference.ts';
const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export function renderMetadataHead(m: Metadata) {
  const meta = (key: string, value: string, property = false) =>
    `<meta data-rh="true" ${property ? "property" : "name"}="${key}" content="${esc(value)}"/>`;
  return (
    `<title>${esc(m.title)}</title>` +
    meta("description", m.description) +
    meta("robots", robotsFor(m)) +
    meta("og:title", m.title, true) +
    meta("og:description", m.description, true) +
    meta("og:type", m.type, true) +
    meta("og:site_name", "UPER", true) +
    meta(
      "og:locale",
      m.lang === "zh" ? "zh_CN" : m.lang === "en" ? "en_US" : "id_ID",
      true,
    ) +
    meta("twitter:title", m.title) +
    meta("twitter:description", m.description) +
    meta("twitter:card", m.image ? "summary_large_image" : "summary") +
    (m.canonical
      ? `<link data-rh="true" rel="canonical" href="${esc(m.canonical)}"/>` +
        meta("og:url", m.canonical, true)
      : "") +
    m.alternates
      .map(
        (a) =>
          `<link data-rh="true" rel="alternate" hreflang="${a.lang}" href="${esc(a.href)}"/>`,
      )
      .join("") +
    (m.image
      ? meta("og:image", m.image, true) + meta("twitter:image", m.image)
      : "") +
    (m.schema.length
      ? `<script data-rh="true" type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": m.schema }).replace(/</g, "\\u003c")}</script>`
      : "")
  );
}
export function injectMetadata(html: string, meta: Metadata) {
  return html
    .replace(
      /<html\s+lang="[^"]*"/,
      `<html lang="${meta.lang === "zh" ? "zh-CN" : meta.lang}"`,
    )
    .replace(
      /<!-- UPER_METADATA_START -->[\s\S]*?<!-- UPER_METADATA_END -->/,
      `<!-- UPER_METADATA_START -->${renderMetadataHead(meta)}<!-- UPER_METADATA_END -->`,
    );
}
export function mountMetadataHeaders(app: Express) {
  app.use((q, r, next) => {
    if (process.env.PORTAL_DEPLOYMENT === 'company-trial' || isPrivatePath(q.path)) {
      r.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
      // Conservative default; verified public files override this in staticCache.
      // Keeping the indexing header does not require disabling asset caching.
      if (!q.path.startsWith("/api/"))
        r.setHeader("Cache-Control", "private, no-store");
    }
    next();
  });
}
export function mountMetadataHtml(app: Express, directory: string, db: any, readers?:{home?:()=>Promise<PublicHomeContent>;courses:()=>Promise<PublicCourse[]>;catalog:()=>Promise<PublicEnrollmentClass[]>;appointments?:()=>Promise<PublicEnrollmentAppointment[]>;promotion?:(p:string)=>Promise<'id'|'en'|'zh'|undefined>}) {
  app.get("/{*path}", async (q, r, next) => {
    try {
      // Asset misses must never masquerade as HTML pages.
      if (/\.[a-z0-9]{1,6}$/i.test(q.path)) return r.status(404).end();
      const route = cleanPath(q.path);
      const params=new URL(q.originalUrl,'https://uperedu.com').searchParams;
      if(route!==q.path && !isPrivatePath(route))return r.redirect(308,route+(params.size?'?'+params:''));
      if(route==='/consult')return r.redirect(302,'/chat/session'+(params.size?'?'+params:''));

      const admin = /^\/(crm|inbox|monitor|academics|finance|sales|cms|system)(\/|$)/i.test(route);
      const cookieName = admin ? "uper_admin_ui_lang=" : "uper_public_ui_lang=";
      const preference = (q.headers.cookie || "")
        .split(";")
        .map((v) => v.trim())
        .find((v) => v.startsWith(cookieName))
        ?.slice(cookieName.length);
      let promotionLanguage:'id'|'en'|'zh'|undefined;
      if(readers?.promotion&&params.get('p')&&!params.has('lang')){try{promotionLanguage=await readers.promotion(params.get('p')!);}catch(error){reportHttpFailure(error,'siteMetadata',503);r.status(503).send('Public information temporarily unavailable');return;}}
      const lang = resolveSiteLanguage(
        new URLSearchParams(typeof q.query.lang==='string'?{lang:q.query.lang}:{}).toString(),preference,promotionLanguage,
      );
      let options: Parameters<typeof resolveMetadata>[2] =
        route.toLowerCase() === "/crm" &&
        typeof q.query.tab === "string" &&
        ["leads", "campaigns", "policy", "docs"].includes(q.query.tab)
          ? { module: q.query.tab }
          : {};
      const dynamic = route.match(/^\/(news|campaign)\/([^/]+)$/);
      if (dynamic) {
        try {
          const [rows] = await db.execute(
            "SELECT items,items_text FROM cms_collections WHERE name=?",
            [dynamic[1] === "news" ? "news" : "campaigns"],
          );
          const items =
            rows[0]?.items_text !== null && rows[0]?.items_text !== undefined
              ? JSON.parse(rows[0].items_text)
              : rows[0]?.items || [];
          const item = items.find(
            (x: any) =>
              x.isActive!==false && (x.slug?.current || x.slug) === decodeURIComponent(dynamic[2]),
          );
          options = item
            ? {
                ...publicContentMetadata(item),
                type: dynamic[1] === "news" ? "article" : "website",
              }
            : { notFound: true };
        } catch(error){reportFailure('site.content_failed',error);
          options = { unavailable: true };
        }
      }
      let discovery:PublicDiscoveryData|undefined;
      const publiclyRendered=route==='/'||route==='/hsk'||route==='/chat'||route==='/enrollment'||!!publicCourseLevel(route);
      if(readers&&publiclyRendered&&!privateDiscoveryRequest(route,params)){
        discovery={path:route,lang,courses:[]};
        try{
          if(route!=='/chat'){
            const [courses,home]=await Promise.all([readers.courses(),route==='/'?readers.home?.():undefined]);
            discovery.courses=courses;
            if(home)discovery.home=home;
          }
          if(publicCourseLevel(route)){
            const course=discovery.courses.find(c=>c.level===publicCourseLevel(route));
            if(!course){options={notFound:true};discovery.notFound=true;}
            else if(!course.introduction[lang]){options={notFound:true};discovery.notFound=true;}
            else options={...options,schema:courseDiscoverySchema(course,lang),languages:(['id','en','zh'] as const).filter(language=>!!course.introduction[language])};
          }
          if(route==='/enrollment'){
            [discovery.classes,discovery.appointments]=await Promise.all([readers.catalog(),readers.appointments?.()??Promise.resolve([])]);
          }
        }catch(error){reportFailure('site.discovery_failed',error);discovery.unavailable=true;options={unavailable:true};}
      }
      // A class URL must be backed by the same public catalogue filter as its API.
      if(readers&&/^\/enrollment\/[a-zA-Z0-9-]{1,64}$/.test(route)&&!['mine','payment','assist','interest','recover'].includes(route.split('/')[2])&&!params.has('order')){
        try{if(!(await readers.catalog()).some(row=>row.id===route.split('/')[2]))options={notFound:true};}
        catch(error){reportFailure('site.metadata_failed',error);options={unavailable:true};}
      }
      const meta = resolveMetadata(route, lang, options);
      if(privateDiscoveryRequest(route,params)){meta.indexable=false;meta.canonical=undefined;meta.alternates=[];meta.schema=[];meta.image=undefined;}

      if(process.env.PORTAL_DEPLOYMENT === 'company-trial'||process.env.PORTAL_ENV==='dev'||process.env.PORTAL_ENV==='test'){
        meta.indexable=false;meta.canonical=undefined;meta.alternates=[];meta.schema=[];meta.image=undefined;
      }
      r.setHeader("Cache-Control", "private, no-store");
      if (!meta.indexable) r.setHeader("X-Robots-Tag", robotsFor(meta));
      const template = await fs.readFile(
        path.join(directory, "index.html"),
        "utf8",
      );
      let html=injectMetadata(template,meta);
      if(discovery){
        const journey=new URLSearchParams();
        for(const key of [...promotionEvidenceKeys,'level','period','format'] as const){for(const value of params.getAll(key))journey.append(key,value);}
        journey.set('lang',lang);
        const body=await renderPublicDocument(discovery,journey.toString());
        // Replace only the application shell, never a nested div or the bundle script.
        html=html.replace(/<div id="root">[\s\S]*<\/div>(\s*<script type="module")/,(_all,tail)=>'<div id="root">'+body+'</div>'+tail);
        // Build output places its module script in head, unlike the source template.
        if(!html.includes('data-public-document'))html=html.replace(/<div id="root">[\s\S]*<\/div>(\s*<\/body>)/,(_all,tail)=>'<div id="root">'+body+'</div>'+tail);
        const json=JSON.stringify(discovery).replace(/</g,'\\u003c');
        html=html.replace('</body>','<script id="uper-public-data" type="application/json">'+json+'</script></body>');
      }
      r.status(meta.status || 200).type('html').send(html);
    } catch (e) {
      next(e);
    }
  });
}
