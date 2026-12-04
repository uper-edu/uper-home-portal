import { analyticsContext } from "../src/utils/analyticsPolicy.ts";
import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  mountMetadataHeaders,
  mountMetadataHtml,
} from "../server/siteMetadata.ts";
import { renderPublicDocument } from "../server/publicPageRenderer.tsx";
import { readPublicCourses } from "../server/publicDiscovery.ts";
import {
  mountPublicDiscoveryRoutes,
  discoverySitemap,
} from "../server/publicDiscoveryRoutes.ts";
import {
  privateDiscoveryRequest,
  chatSessionUrl,
  courseDiscoverySchema,
} from "../src/utils/publicDiscovery.ts";
import { resolveMetadata } from "../src/utils/siteMetadata.ts";
import type { PublicCourse } from "../src/utils/publicDiscovery.ts";
const course: PublicCourse = {
  level: "1",
  introduction: {
    en: { audience: "For beginners", outcomes: "Learn everyday Chinese" },
    id: { audience: "Untuk pemula", outcomes: "Belajar Mandarin sehari-hari" },
    zh: { audience: "适合零基础", outcomes: "学习日常中文" },
  },
};
test("public course reader explicitly whitelists active course descriptions without finance or personal data", async () => {
  const db = {
    async query(sql: string) {
      assert.match(sql, /^SELECT /);
      assert.match(sql, /active/);
      return {
        rows: [
          {
            value: {
              teaching: { level: "HSK 1", introduction: course.introduction },
              price: 99999,
              private: "SECRET",
            },
          },
        ],
      };
    },
  };
  assert.deepEqual(await readPublicCourses(db), [course]);
  assert.ok(!JSON.stringify(await readPublicCourses(db)).includes("SECRET"));
});
test("public routing separates ad context from personal operations and canonical URLs", () => {
  for (const search of [
    "p=ad&utm_source=instagram&meta_ad_id=123",
    "lang=id&level=1",
  ])
    assert.equal(
      privateDiscoveryRequest("/enrollment", new URLSearchParams(search)),
      false,
    );
  for (const [path, search] of [
    ["/chat/session", ""],
    ["/enrollment/mine", ""],
    ["/enrollment", "order=PRIVATE"],
    ["/chat", "consult_ref=PRIVATE"],
  ])
    assert.equal(
      privateDiscoveryRequest(path, new URLSearchParams(search)),
      true,
    );
  assert.equal(resolveMetadata("/chat", "id").indexable, true);
  assert.equal(resolveMetadata("/chat/session", "id").indexable, false);
  assert.equal(resolveMetadata("/enrollment/abc", "id").indexable, false);
  assert.equal(chatSessionUrl("?p=ad&lang=id"), "/chat/session?p=ad&lang=id");
  assert.equal(
    resolveMetadata("/hsk/1", "id").canonical,
    "https://uperedu.com/hsk/1?lang=id",
  );
});
test("public SSR uses request-local languages, native course links and real text with no conversation initialization", async () => {
  const html = await Promise.all(
    (["id", "zh", "en"] as const).map((lang) =>
      renderPublicDocument({ path: "/hsk/1", lang, courses: [course] }),
    ),
  );
  for (const [i, text] of html.entries()) {
    assert.match(text, /<h1/);
    assert.match(text, /\/enrollment\?lang=/);
    assert.match(text, /\/chat\?lang=/);
    assert.ok(
      text.includes(["Untuk pemula", "适合零基础", "For beginners"][i]),
    );
    assert.ok(!text.includes("/api/session"));
  }
  const home = await renderPublicDocument({
    path: "/",
    lang: "id",
    courses: [course],
  });
  assert.match(home, /<h1/);
  assert.match(home, /hsk\/1/);
  const chat = await renderPublicDocument({
    path: "/chat",
    lang: "id",
    courses: [],
  });
  assert.match(chat, /chat\/session/);
  assert.match(chat, /Konsultasi/);
  assert.match(chat, /<textarea[^>]*disabled/);
  const schema = JSON.stringify(courseDiscoverySchema(course, "id"));
  assert.ok(schema.includes("Untuk pemula"));
  assert.ok(!schema.includes("price"));
});
test("sitemap uses canonical language variants, does not expose ad ids or invent news translations", () => {
  const xml = discoverySitemap(
    ["/", "/enrollment", "/chat", "/hsk/1"],
    [{ path: "/news/published" }],
  );
  assert.match(xml, /enrollment\?lang=id/);
  assert.match(xml, /hreflang="zh"/);
  assert.ok(xml.includes("/news/published</loc>"));
  assert.ok(!xml.includes("/news/published?"));
  assert.ok(!xml.includes("meta_ad_id"));
});
test("HTTP public responses are read-only, private queries excluded, classes genuinely 404, and failures 503", async () => {
  const directory = await fs.mkdtemp(join(tmpdir(), "uper-discovery-"));
  await fs.writeFile(
    join(directory, "index.html"),
    '<html lang="en"><head><!-- UPER_METADATA_START --><!-- UPER_METADATA_END --></head><body><div id="root"><div>Loading</div></div><script type="module" src="/app.js"></script></body></html>',
  );
  const app = express();
  mountMetadataHeaders(app);
  const db = {
    async execute() {
      return [[]];
    },
  };
  let fail = false,
    reads = 0;
  mountMetadataHtml(app, directory, db, {
    courses: async () => {
      reads++;
      if (fail) throw Error("PRIVATE SQL");
      return [course];
    },
    catalog: async () => {
      reads++;
      if (fail) throw Error("PRIVATE SQL");
      return [];
    },
    promotion: async (p) => (p === "id-ad" ? "id" : undefined),
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const base = "http://127.0.0.1:" + (server.address() as any).port;
  try {
    let r = await fetch(base + "/hsk/1?lang=id&utm_campaign=ADSECRET", {
      headers: { cookie: "visitor=PRIVATECUSTOMER" },
    });
    let html = await r.text();
    assert.equal(r.status, 200);
    assert.match(html, /<h1/);
    assert.match(html, /Untuk pemula/);
    assert.match(html, /utm_campaign=ADSECRET/);
    assert.ok(!html.split("</head>")[0].includes("ADSECRET"));
    assert.ok(!html.includes("PRIVATECUSTOMER"));
    assert.ok(!r.headers.get("set-cookie"));
    assert.match(html, /<\/div><script type="module"/);
    assert.ok(!html.includes("$1"));
    for (const customer of ["CUSTOMER_A", "CUSTOMER_B"]) {
      r = await fetch(base + "/chat?lang=zh", {
        headers: { cookie: "uper_visitor=" + customer },
      });
      html = await r.text();
      assert.ok(!html.includes(customer));
      assert.ok(!r.headers.get("set-cookie"));
      assert.match(html, /chat\/session/);
      r = await fetch(base + "/chat/session?lang=zh", {
        headers: { cookie: "uper_visitor=" + customer },
      });
      html = await r.text();
      assert.ok(!html.includes("uper-public-data"));
      assert.match(r.headers.get("x-robots-tag")!, /noindex/);
    }
    r = await fetch(base + "/hsk/1?p=id-ad", {
      headers: { cookie: "uper_public_ui_lang=zh" },
    });
    html = await r.text();
    assert.match(html, /<html lang="id"/);
    r = await fetch(base + "/hsk/1?p=id-ad&lang=en", {
      headers: { cookie: "uper_public_ui_lang=zh" },
    });
    html = await r.text();
    assert.match(html, /<html lang="en"/);
    r = await fetch(base + "/enrollment?lang=zh");
    html = await r.text();
    assert.match(html, /目前暂无公开招生班次/);
    assert.ok(!html.includes("WIB"));
    r = await fetch(base + "/enrollment/missing?lang=zh");
    assert.equal(r.status, 404);
    assert.match(r.headers.get("x-robots-tag")!, /noindex/);
    const before = reads;
    r = await fetch(base + "/enrollment?order=PRIVATE");
    html = await r.text();
    assert.equal(reads, before);
    assert.ok(!html.includes("uper-public-data"));
    assert.match(r.headers.get("x-robots-tag")!, /noindex/);
    fail = true;
    r = await fetch(base + "/hsk/1");
    html = await r.text();
    assert.equal(r.status, 503);
    assert.ok(!html.includes("PRIVATE SQL"));
    r = await fetch(base + "/hsk/1/", { redirect: "manual" });
    assert.equal(r.status, 308);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("discovery feeds expose only active published information and close all indexing feeds in dev/test", async () => {
  const app = express();
  let fail = false;
  const db = {
    async query() {
      if (fail) throw Error("PRIVATE");
      return {
        rows: [
          {
            value: {
              active: true,
              teaching: { level: "HSK 1", introduction: course.introduction },
            },
          },
        ],
      };
    },
  };
  const native = {
    async execute() {
      return [
        [
          {
            items: [
              { slug: "published", isActive: true },
              { slug: "hidden", isActive: false },
            ],
          },
        ],
      ];
    },
  };
  mountPublicDiscoveryRoutes(app, db, native);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const base = "http://127.0.0.1:" + (server.address() as any).port;
  const previous = {
    env: process.env.PORTAL_ENV,
    deployment: process.env.PORTAL_DEPLOYMENT,
  };
  try {
    process.env.PORTAL_ENV = "prod";
    delete process.env.PORTAL_DEPLOYMENT;
    let r = await fetch(base + "/sitemap.xml");
    let body = await r.text();
    assert.equal(r.status, 200);
    assert.match(body, /hsk\/1\?lang=id/);
    assert.ok(!body.includes("/hsk/2?"));
    assert.ok(!body.includes("/hidden"));
    assert.ok(!body.includes("/chat/session"));
    assert.ok(!body.includes("/enrollment/mine"));
    r = await fetch(base + "/llms.txt");
    body = await r.text();
    assert.match(body, /hsk\/1/);
    assert.ok(!body.includes("/hsk/2?"));
    r = await fetch(base + "/api/public/courses/1");
    assert.equal(r.status, 200);
    assert.deepEqual((await r.json()).course, course);
    fail = true;
    r = await fetch(base + "/sitemap.xml");
    assert.equal(r.status, 503);
    assert.ok(!(await r.text()).includes("PRIVATE"));
    for (const env of ["dev", "test"]) {
      process.env.PORTAL_ENV = env;
      r = await fetch(base + "/robots.txt");
      assert.match(await r.text(), /Disallow: \/$/m);
      r = await fetch(base + "/sitemap.xml");
      assert.equal(r.status, 404);
      r = await fetch(base + "/llms.txt");
      assert.equal(r.status, 404);
    }
  } finally {
    if (previous.env === undefined) delete process.env.PORTAL_ENV;
    else process.env.PORTAL_ENV = previous.env;
    if (previous.deployment === undefined) delete process.env.PORTAL_DEPLOYMENT;
    else process.env.PORTAL_DEPLOYMENT = previous.deployment;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("course and private-session analytics keep known routes but omit message and identity queries", () => {
  for (const path of [
    "/hsk/1",
    "/hsk/2",
    "/hsk/3",
    "/hsk/4",
    "/chat/session",
  ]) {
    const result = analyticsContext({
      href:
        "https://uperedu.com" + path + "?lang=id&message=PRIVATE&email=PRIVATE",
      mode: "prod",
    });
    assert.equal(result.page_path, path);
    assert.ok(!JSON.stringify(result).includes("PRIVATE"));
  }
});
