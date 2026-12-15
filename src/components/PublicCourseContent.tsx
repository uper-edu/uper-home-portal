import {hskGuide} from '../data/hskGuide';
import { usePublicDiscovery } from "../utils/publicDiscoveryData";
import { useLocation } from "react-router-dom";
import type { SiteLanguage } from "../utils/siteMetadata";
import {
  courseEnrollmentPath,
  coursePath,
  discoveryText as t,
  publicCourseLevels,
  type PublicCourse,
} from "../utils/publicDiscovery";
import { promotionJourneyUrl } from "../utils/promotionNavigation";
export function PublicCourseLinks({
  lang,
  search,
}: {
  lang: SiteLanguage;
  search?: string;
}) {
  const location = useLocation();
  const discovery = usePublicDiscovery();
  const levels =
    discovery && !discovery.unavailable && discovery.path !== "/chat"
      ? discovery.courses
          .filter(
            (course) =>
              publicCourseLevels.some((level) => level === course.level) &&
              !!course.introduction[lang],
          )
          .map((course) => course.level)
      : publicCourseLevels;
  const params = new URLSearchParams(search ?? location.search);
  params.set("lang", lang);
  if (!levels.length) return null;
  return (
    <section className="public-course-links" aria-label={t("choose", lang)}>
      <h2>{t("choose", lang)}</h2>
      <nav>
        {levels.map((level) => (
          <a
            key={level}
            href={promotionJourneyUrl(
              coursePath(level) + "?lang=" + lang,
              params,
            )}
          >
            {"HSK " + level}
            <span aria-hidden="true"> →</span>
          </a>
        ))}
      </nav>
    </section>
  );
}
export function PublicCourseContent({
  course,
  lang,
  search = "",
}: {
  course: PublicCourse;
  lang: SiteLanguage;
  search?: string;
}) {
  const params = new URLSearchParams(search);
  params.set("lang", lang);
  const copy = course.introduction[lang];
  const summary = hskGuide[lang].levels[course.level];
  return (
    <article className="public-course-content">
      <nav
        aria-label={
          lang === "zh"
            ? "当前位置"
            : lang === "id"
              ? "Navigasi halaman"
              : "Breadcrumb"
        }
      >
        <a href={promotionJourneyUrl("/hsk?lang=" + lang,params)}>{t("courses", lang)}</a>
        <span> / HSK {course.level}</span>
      </nav>
      <h1>{"HSK " + course.level + " · " + t("courses", lang)}</h1>
      {summary && <p className="mt-3 leading-7">{summary}</p>}
      {copy &&
        (["audience", "outcomes", "topics", "practice"] as const).map(
          (key) =>
            copy[key] && (
              <section key={key}>
                <h2>{t(key, lang)}</h2>
                {copy[key]!.split("\n")
                  .filter(Boolean)
                  .map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
              </section>
            ),
        )}
      {copy?.stages &&
        Object.entries(copy.stages).map(([stage, content]) => (
          <section key={stage}>
            <h2>{"HSK " + stage}</h2>
            {(["audience", "outcomes", "topics", "practice"] as const).map(
              (key) =>
                content?.[key] && (
                  <div key={key}>
                    <h3>{t(key, lang)}</h3>
                    {content[key]!.split("\n")
                      .filter(Boolean)
                      .map((line, i) => (
                        <p key={i}>{line}</p>
                      ))}
                  </div>
                ),
            )}
          </section>
        ))}
      <p>{hskGuide[lang].trust}</p>
      <p>{t("formats", lang)}</p>
      <div className="public-course-actions">
        <a
          href={promotionJourneyUrl(
            courseEnrollmentPath(lang, course.level),
            params,
            "website",
          )}
        >
          {t("view", lang)}
        </a>
        <a href={promotionJourneyUrl("/chat?lang=" + lang, params, "website")}>
          {t("advice", lang)}
        </a>
      </div>
      <PublicCourseQuestions lang={lang} />
      <PublicCourseLinks lang={lang} search={search} />
    </article>
  );
}
export function PublicCourseQuestions({ lang }: { lang: SiteLanguage }) {
  return (
    <section className="public-course-questions">
      <h2>{t("faq", lang)}</h2>
      {(["level", "price"] as const).map((key) => (
        <details key={key}>
          <summary>
            {t(key === "level" ? "levelQuestion" : "priceQuestion", lang)}
          </summary>
          <p>{t(key === "level" ? "levelAnswer" : "priceAnswer", lang)}</p>
        </details>
      ))}
    </section>
  );
}
