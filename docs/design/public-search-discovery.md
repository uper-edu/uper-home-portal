# Public search and AI discovery

Scope: homepage, HSK overview, evergreen HSK 1–4 course pages, enrollment catalogue and public consultation welcome. Other public routes retain their shared metadata contract. Staff workspaces remain private.

## Routes and privacy

| Route | Indexing | Initial HTML |
| --- | --- | --- |
| `/` | Public in production | Shared homepage, current Enrollment class samples, public news, campaigns and stories |
| `/hsk` | Public in production | Shared public React content and HSK links |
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

## Homepage public content

`/api/public/home` and the initial homepage HTML share a read-only snapshot. Campaigns, news, student stories and non-HSK featured programs retain their existing public CMS source and editing workflow. The reader filters inactive records and projects only the fields rendered on the public page; audit fields and arbitrary extra properties are not serialized. Images and destination links accept local paths or HTTPS URLs. News and campaign slugs are encoded as path segments. No staff workspace is changed.

HSK featured cards use the same public Enrollment reader, recruitment deadline, course activation, master switch and availability calculation as the catalogue. The homepage displays the earliest public class per level (HSK 4A/4B share the HSK 4 group), at most four, with an ordinary link to the complete catalogue. HSK marketing records identified by structured category or HSK/Enrollment destination are excluded from the snapshot. Their separate dates, prices and status claims are not republished. Other program marketing cards keep their existing public fields. These records are not modified or deleted.

The browser revalidates the homepage on entry, every 30 seconds while visible, and on focus/visibility return. It clears the snapshot and uses the existing public content error notice if revalidation fails. HTML failures return 503 and no indexing signals. A disabled or empty catalogue removes dated HSK samples while evergreen course introductions remain available. No stale fallback, customer identity, order or conversation data is used. Class availability can change after viewing; Enrollment remains responsible for the transactional checks.

Public student stories retain published text and images. The prior unconditional five-star and verified-student decorations are omitted because the source fields do not substantiate those claims. No review or rating structured data is generated.
