import { PublicChatWelcome } from "../components/PublicChatWelcome";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { PageMetadata } from "../components/PageMetadata";
import { chatSessionUrl } from "../utils/publicDiscovery";
import { normalizeSiteLanguage } from "../utils/siteMetadata";
export default function PublicChat() {
  const location = useLocation(),
    navigate = useNavigate(),
    { i18n } = useTranslation(),
    lang = normalizeSiteLanguage(i18n.resolvedLanguage || i18n.language);
  // Context-bearing old links must still reach their private workflow, without rendering private data here.
  const q = new URLSearchParams(location.search);
  if (
    location.state?.enrollmentConsultation ||
    location.state?.chatRecommendation ||
    location.hash ||
    ["conversation", "session", "message", "assessment", "consult_ref"].some(
      (key) => q.has(key),
    )
  )
    return (
      <Navigate
        replace
        to={chatSessionUrl(location.search) + location.hash}
        state={location.state}
      />
    );
  return (
    <>
      <PageMetadata />
      <PublicChatWelcome
        lang={lang}
        search={location.search}
        onLanguage={(value) => {
          const next = new URLSearchParams(location.search);
          next.set("lang", value);
          void i18n.changeLanguage(value);
          navigate("/chat?" + next, { replace: true });
        }}
        onStart={(draft, assessment, send) =>
          navigate(chatSessionUrl(location.search), {
            state: {
              ...location.state,
              publicChatEntry: { draft, assessment, send },
            },
          })
        }
      />
    </>
  );
}
