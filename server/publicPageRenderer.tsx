import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { createInstance } from "i18next";
import { I18nextProvider } from "react-i18next";
import en from "../src/i18n/locales/en.json";
import id from "../src/i18n/locales/id.json";
import zh from "../src/i18n/locales/zh.json";
import home from "../src/i18n/locales/routes/home.json";
import hsk from "../src/i18n/locales/routes/hsk.json";
import Home from "../src/pages/Home";
import HSK from "../src/pages/HSK";
import { ThemeProvider } from "../src/utils/theme";
import {
  PublicCourseContent,
  PublicCourseLinks,
  PublicCourseQuestions,
} from "../src/components/PublicCourseContent";
import { PublicChatWelcome } from "../src/components/PublicChatWelcome";
import {
  publicCourseLevel,
  discoveryText as t,
} from "../src/utils/publicDiscovery";
import {
  PublicDiscoveryContext,
  type PublicDiscoveryData,
} from "../src/utils/publicDiscoveryData";
import { EnrollmentClassPreview } from "../src/components/EnrollmentClassPreview";
import { EnrollmentAppointmentPreview } from "../src/components/EnrollmentAppointmentPreview";
import { promotionJourneyUrl } from "../src/utils/promotionNavigation";
import { readEnrollmentLevelFilter } from "../src/utils/enrollmentLevelFilter";
import { UPER_LOGO_SRC } from "../src/utils/brandAssets";
export async function renderPublicDocument(
  data: PublicDiscoveryData,
  search = "",
) {
  const { path, lang } = data;
  const query = new URLSearchParams(search);
  query.set("lang", lang);
  const url = (target: string) =>
    promotionJourneyUrl(
      target + (target.includes("?") ? "&" : "?") + "lang=" + lang,
      query,
    );
  const levels = readEnrollmentLevelFilter(query),
    period = query.get("period"),
    format = query.get("format");
  const matchLevel = (level: string) =>
    !levels.length ||
    levels.some(
      (value) =>
        level === "HSK " + value ||
        (value === "4" && ["HSK 4A", "HSK 4B"].includes(level)),
    );
  const i18n = createInstance();
  await i18n.init({
    lng: lang,
    fallbackLng: "en",
    initAsync: false,
    resources: Object.fromEntries(
      Object.entries({ en, id, zh }).map(([language, copy]) => [
        language,
        { translation: { ...copy, home: home[language], hsk: hsk[language] } },
      ]),
    ),
    interpolation: { escapeValue: false },
  });
  let page: React.ReactNode;
  if (data.unavailable || data.notFound)
    page = (
      <main className="public-discovery-summary">
        <h1>{data.notFound ? "404" : t("unavailable", lang)}</h1>
        <a href={url("/enrollment")}>{t("view", lang)}</a>
      </main>
    );
  else if (path === "/")
    page = (
      <main>
        <Home />
      </main>
    );
  else if (path === "/hsk")
    page = (
      <main>
        <HSK />
      </main>
    );
  else if (path === "/chat")
    page = <PublicChatWelcome lang={lang} search={query.toString()} />;
  else if (publicCourseLevel(path)) {
    const course = data.courses.find(
      (c) => c.level === publicCourseLevel(path),
    );
    page = course ? (
      <main>
        <PublicCourseContent
          course={course}
          lang={lang}
          search={query.toString()}
        />
      </main>
    ) : null;
  } else if (path === "/enrollment")
    page = (
      <main className="public-discovery-catalog" data-enrollment-screen>
        <section className="enrollment-screen enrollment-catalog">
          <header className="enrollment-title-row enrollment-catalog-title">
            <h1>
              {lang === "zh"
                ? "在线课程报名"
                : lang === "id"
                  ? "Pendaftaran kelas online"
                  : "Online course enrollment"}
            </h1>
            <p className="enrollment-subtitle">{t("intro", lang)}</p>
            <a className="enrollment-catalog-advice" href={url("/chat")}>
              {t("advice", lang)}
            </a>
          </header>
          <div className="enrollment-class-grid">
            {(data.classes || [])
              .filter(
                (row) =>
                  matchLevel(row.level) &&
                  (!period || row.period === period) &&
                  (!format || row.format === format),
              )
              .map((row) => (
                <EnrollmentClassPreview
                  key={row.id}
                  row={row}
                  language={lang}
                  titleLink={url("/enrollment/" + row.id)}
                />
              ))}
            {((!period && !format) || format === "one-on-one") &&
              (data.appointments || [])
                .filter((row) => matchLevel(row.level))
                .map((item) => (
                  <EnrollmentAppointmentPreview
                    key={item.id}
                    item={item}
                    language={lang}
                    to={url(
                      "/enrollment/help/one-on-one?appointment=" +
                        encodeURIComponent(item.id),
                    )}
                  />
                ))}
          </div>
          {!data.classes?.length && !data.appointments?.length && (
            <p>
              {lang === "zh"
                ? "目前暂无公开招生班次，请咨询顾问了解课程。"
                : lang === "id"
                  ? "Saat ini belum ada kelas yang dibuka untuk pendaftaran. Hubungi konsultan untuk informasi kursus."
                  : "There are no classes currently open for enrollment. Ask an advisor about courses."}
            </p>
          )}
          <PublicCourseLinks lang={lang} />
          <PublicCourseQuestions lang={lang} />
        </section>
      </main>
    );
  else return "";
  const header =
    path === "/chat" ? null : (
      <header className="public-discovery-header">
        <a href={url("/")}>
          <img src={UPER_LOGO_SRC} alt="UPER" width="38" height="38" />
        </a>
        <nav>
          <a href={url("/hsk")}>{t("courses", lang)}</a>
          <a href={url("/enrollment")}>{t("view", lang)}</a>
          <a href={url("/chat")}>{t("advice", lang)}</a>
        </nav>
      </header>
    );
  return renderToStaticMarkup(
    <I18nextProvider i18n={i18n}>
      <PublicDiscoveryContext.Provider value={data}>
        <ThemeProvider>
          <MemoryRouter initialEntries={[path + "?" + query]}>
            <div className="public-discovery-frame" data-public-document>
              {header}
              {page}
            </div>
          </MemoryRouter>
        </ThemeProvider>
      </PublicDiscoveryContext.Provider>
    </I18nextProvider>,
  );
}
