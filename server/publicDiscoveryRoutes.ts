import {reportHttpFailure} from './failures.ts';
import type { PublicHomeContent } from "../src/utils/publicHomeContent.ts";
import type { Express } from "express";
import {
  publicPages,
  publicUrl,
  languageCodes,
  safeMetadataText,
} from "../src/utils/siteMetadata.ts";
import {
  publicCourseLevel,
  publicCourseLevels,
} from "../src/utils/publicDiscovery.ts";
import { readPublicCourses, type PublicReader } from "./publicDiscovery.ts";
export function discoverySitemap(
  paths: string[],
  dynamic: { path: string }[] = [],
  available: Record<string, readonly ("id" | "en" | "zh")[]> = {},
) {
  const esc = (value: string) =>
    value.replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&apos;",
        })[c]!,
    );
  const urls = [...new Set(paths)].flatMap((path) =>
    (available[path] ?? languageCodes).map(
      (lang) =>
        "<url><loc>" +
        esc(publicUrl(path, lang)) +
        "</loc>" +
        [...(available[path] ?? languageCodes), "x-default"]
          .map(
            (alternate) =>
              '<xhtml:link rel="alternate" hreflang="' +
              alternate +
              '" href="' +
              esc(
                publicUrl(
                  path,
                  alternate === "x-default"
                    ? available[path]?.includes("en") === false
                      ? available[path][0]
                      : "en"
                    : (alternate as any),
                ),
              ) +
              '"/>',
          )
          .join("") +
        "</url>",
    ),
  );
  for (const item of dynamic)
    urls.push(
      "<url><loc>" + esc(publicUrl(item.path, "en", false)) + "</loc></url>",
    );
  return (
    '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">' +
    urls.join("") +
    "</urlset>"
  );
}
export function mountPublicDiscoveryRoutes(
  app: Express,
  db: PublicReader,
  native: { execute: (sql: string, params?: any[]) => Promise<any> },
  readers?: { home: () => Promise<PublicHomeContent> },
) {
  if (readers) app.get("/api/public/home", async (_q, r) => {
    r.set("Cache-Control", "private, no-store");
    try { return r.json(await readers.home()); }
    catch(error){reportHttpFailure(error,'publicDiscoveryRoutes',503); return r.status(503).json({error: "public_content_unavailable"}); }
  });
  const closed = () =>
    process.env.PORTAL_ENV === "dev" ||
    process.env.PORTAL_ENV === "test" ||
    process.env.PORTAL_DEPLOYMENT === "company-trial";
  app.get("/api/public/courses/:level", async (q, r) => {
    r.set("Cache-Control", "no-store");
    try {
      if (!publicCourseLevels.includes(q.params.level as any))
        return r.status(404).json({ error: "course_not_found" });
      const course = (await readPublicCourses(db)).find(
        (course) => course.level === q.params.level,
      );
      return course
        ? r.json({ course })
        : r.status(404).json({ error: "course_not_found" });
    } catch(error){reportHttpFailure(error,'publicDiscoveryRoutes',503);
      return r.status(503).json({ error: "course_unavailable" });
    }
  });
  app.get("/robots.txt", (_q, r) =>
    r
      .type("text")
      .set("Cache-Control", "no-store")
      .send(
        closed()
          ? "User-agent: *\nDisallow: /\n"
          : "User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: https://uperedu.com/sitemap.xml\n",
      ),
  );
  app.get("/sitemap.xml", async (_q, r) => {
    r.set("Cache-Control", "no-store");
    if (closed()) return r.status(404).end();
    try {
      const courses = await readPublicCourses(db),
        dynamic: { path: string }[] = [];
      for (const [name, prefix] of [
        ["news", "/news/"],
        ["campaigns", "/campaign/"],
      ]) {
        const [rows] = await native.execute(
          "SELECT items,items_text FROM cms_collections WHERE name=?",
          [name],
        );
        const list =
          rows[0]?.items_text != null
            ? JSON.parse(rows[0].items_text)
            : (rows[0]?.items ?? []);
        for (const item of list) {
          const slug = item.slug?.current || item.slug;
          if (
            item.isActive === false ||
            typeof slug !== "string" ||
            !slug.trim()
          )
            continue;
          dynamic.push({ path: prefix + encodeURIComponent(slug) });
        }
      }
      const paths = Object.keys(publicPages).filter(
        (path) =>
          !publicCourseLevel(path) ||
          courses.some((c) => c.level === publicCourseLevel(path)),
      );
      return r
        .type("application/xml")
        .send(
          discoverySitemap(
            paths,
            dynamic,
            Object.fromEntries(
              courses.map((course) => [
                "/hsk/" + course.level,
                languageCodes.filter((lang) => !!course.introduction[lang]),
              ]),
            ),
          ),
        );
    } catch(error){reportHttpFailure(error,'publicDiscoveryRoutes',503);
      return r.status(503).type("text").send("Sitemap temporarily unavailable");
    }
  });
  app.get("/llms.txt", async (_q, r) => {
    r.set("Cache-Control", "no-store");
    if (closed()) return r.status(404).end();
    try {
      const courses = await readPublicCourses(db);
      return r.type("text").send(
        "# UPER\n\nPublic education information. Course availability and prices must be checked on the current enrollment page. This directory excludes personal conversations, assessments and orders.\n\n" +
          Object.entries(publicPages)
            .filter(
              ([path]) =>
                !publicCourseLevel(path) ||
                courses.some(
                  (course) =>
                    course.level === publicCourseLevel(path) &&
                    course.introduction.en,
                ),
            )
            .map(
              ([path, entry]) =>
                "- [" +
                safeMetadataText(entry.title[0]) +
                "](" +
                publicUrl(path, "en") +
                ")",
            )
            .join("\n") +
          "\n",
      );
    } catch(error){reportHttpFailure(error,'publicDiscoveryRoutes',503);
      return r
        .status(503)
        .type("text")
        .send("Public information temporarily unavailable");
    }
  });
}
