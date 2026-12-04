import { useEffect, useState } from "react";
import { useLocation, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { PageMetadata } from "../components/PageMetadata";
import { PublicCourseContent } from "../components/PublicCourseContent";
import { usePublicDiscovery } from "../utils/publicDiscoveryData";
import {
  courseDiscoverySchema,
  discoveryText,
  publicCourseLevels,
  type PublicCourse as Course,
} from "../utils/publicDiscovery";
import { normalizeSiteLanguage } from "../utils/siteMetadata";
export default function PublicCourse() {
  const { level } = useParams(),
    { search } = useLocation(),
    { i18n } = useTranslation(),
    lang = normalizeSiteLanguage(i18n.resolvedLanguage || i18n.language);
  const boot = usePublicDiscovery();
  const [result, setResult] = useState<{
    level: string;
    course?: Course;
    failed?: boolean;
    notFound?: boolean;
  }>(() => ({
    level: level || "",
    course: boot?.courses.find((c) => c.level === level),
    notFound: boot?.notFound,
  }));
  useEffect(() => {
    if (!publicCourseLevels.includes(level as any)) return;
    const controller = new AbortController();
    fetch("/api/public/courses/" + level, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (r) => {
        if (r.status === 404) return undefined;
        if (!r.ok) throw Error("Unavailable");
        return (await r.json()).course as Course;
      })
      .then((course) => {
        if (!controller.signal.aborted)
          setResult({ level: level!, course, notFound: !course });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setResult({ level: level!, failed: true });
      });
    return () => controller.abort();
  }, [level]);
  if (result.failed)
    return (
      <>
        <PageMetadata options={{ unavailable: true }} />
        <p className="public-course-content" role="alert">
          {discoveryText("unavailable", lang)}
        </p>
      </>
    );
  if (
    !result.course ||
    result.level !== level ||
    !result.course.introduction[lang]
  )
    return (
      <>
        <PageMetadata
          options={{
            notFound:
              result.notFound ||
              !publicCourseLevels.includes(level as any) ||
              (!!result.course && !result.course.introduction[lang]),
          }}
        />
        <div className="public-course-content" role="status">
          {result.notFound
            ? "404"
            : lang === "zh"
              ? "正在加载课程…"
              : lang === "id"
                ? "Memuat kelas…"
                : "Loading course…"}
        </div>
      </>
    );
  return (
    <>
      <PageMetadata
        options={{
          schema: courseDiscoverySchema(result.course, lang),
          languages: (["id", "en", "zh"] as const).filter(
            (language) => !!result.course!.introduction[language],
          ),
        }}
      />
      <PublicCourseContent course={result.course} lang={lang} search={search} />
    </>
  );
}
