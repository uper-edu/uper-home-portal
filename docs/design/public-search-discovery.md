# Public search and AI discovery

Scope: homepage, HSK overview, evergreen HSK 1–4 course pages, enrollment catalogue and public consultation welcome. Other public routes retain their shared metadata contract. Staff workspaces remain private.

## Routes and privacy

| Route | Indexing | Initial HTML |
| --- | --- | --- |
| `/`, `/hsk` | Public in production | Shared public React content and HSK links |
| `/hsk/1` through `/hsk/4` | Active course and available translation only | Current approved course introduction from the course record |
| `/enrollment` | Public in production | Current public classes and one-to-one offerings |
| `/chat` | Public welcome in production | Generic course advice, assessment and advisor entry points |
| `/chat/session`, `/consult` | Private | Existing visitor verification; `/consult` redirects to the private route |
| `/enrollment/*` | Noindex | Existing learner workflow; unknown class returns HTTP 404 |
| CRM, CMS, system and other staff routes | Existing private policy | No public rendering |

Operational query parameters such as order, learner preview, sales reference and personal consultation reference suppress public rendering, canonical, language alternatives and structured data. Public rendering does not read a customer identity, conversation or assessment, and does not initialize a visitor. Personal data continues to require the existing verified visitor boundary in the browser.

Public HTML uses `private, no-store`. Enrollment rendering calls the same public catalogue readers as the existing API, including the enrollment master switch, publication and recruitment filters. A failed read returns HTTP 503 with no indexing signals; missing courses/translations and unknown classes return 404. No stale catalogue fallback is published. The browser rechecks catalogue freshness and intake readiness before enabling application.

## Rendering and navigation

The server renders the shared public components into the application shell. The browser retains this body while its route chunks load, then replaces it with the interactive React page. This is progressive rendering, not full-app React hydration. Public course and class links are ordinary anchors. Scripts remain necessary for chat, assessment and enrollment transactions.

Homepage services remain intact. Course descriptions come from active `crm_courses` introductions; the discovery API explicitly exposes only level and introduction. No course template renaming, migration, prices copied into evergreen pages, fabricated ratings or guaranteed search inclusion are introduced.

Each request uses its own language instance. Explicit valid `lang` takes priority, then verified promotion language, then the saved public language preference, then English. Missing translations are not represented as translated course pages. Canonical and language alternatives use `https://uperedu.com`, without ad identifiers; journey links retain the existing allowed promotion parameters. Conversation text travels in router state, never in search metadata or public boot data, and is consumed once before a send.

## Search outputs

The route catalogue drives canonical metadata and the sitemap. The runtime sitemap includes active translated HSK pages and published CMS news/campaign slugs, excludes personal and short-lived class URLs, and does not invent update dates or CMS translations. Organization, WebSite, WebPage/Article and factual Course data use JSON-LD. The optional `llms.txt` is a public directory, not an indexing guarantee or a replacement for readable HTML.

Development and test return noindex, disallow crawling, and do not serve indexing feeds. No crawler training policy is changed. Search Console registration, external-domain settings and indexing requests are separate operational actions after an approved production release.

## Local verification

Use local port 3000 for browser acceptance. Automated fixtures cover request-local languages, advertising versus private parameters, two distinct visitor cookies, absent Set-Cookie on public HTML, canonical/sitemap consistency, 404/503 and closed development/test feeds. Existing enrollment visibility tests cover the underlying database filters. Live notification sends, payment writes and changes to the master switch are unnecessary for this batch.

No database structure, seed data, business configuration or infrastructure environment variable changes are required. Windows and Linux runtime/browser acceptance require their own execution and must not be inferred from macOS results.
