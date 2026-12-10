import { Send } from "lucide-react";
import { useState } from "react";
import {
  StandaloneChatHeader,
  ChatWelcome,
  ChatAdvisorLink,
  ChatWelcomeSocials,
} from "./StandaloneChatChrome";
import { chatSessionUrl, discoveryText } from "../utils/publicDiscovery";
import { promotionJourneyUrl } from "../utils/promotionNavigation";
export function PublicChatWelcome({
  lang,
  search = "",
  onStart,
  onLanguage,
}: {
  lang: "id" | "en" | "zh";
  search?: string;
  onStart?: (draft?: string, assessment?: boolean, send?: boolean) => void;
  onLanguage?: (lang: "id" | "en" | "zh") => void;
}) {
  const [draft, setDraft] = useState("");
  const source = new URLSearchParams(search),
    href = chatSessionUrl(search);
  const open = (message?: string, assessment = false, send = false) =>
    onStart?.(message, assessment, send);
  return (
    <div
      className="standalone-chat-page font-sans"
      data-chat-presentation="page"
    >
      <StandaloneChatHeader
        lang={lang}
        presentation="page"
        actions={[]}
        onLanguageChange={onLanguage ?? (() => {})}
      />
      <main className="standalone-chat-main">
        <div className="chat-welcome-layout">
          <ChatWelcome
            lang={lang}
            draft={null}
            hasResult={false}
            hasProfile={false}
            source={source}
            onAssessment={() => open(undefined, true)}
            onPrompt={(prompt) => open(prompt)}
            advisor={
              <ChatAdvisorLink
                lang={lang}
                followingUp={false}
                source={source}
                asButton
              />
            }
            composer={
              <div className="chat-welcome-composer">
                <div data-chat-composer>
                  <div>
                    <div className="chat-composer-heading">
                      <label
                        className="chat-composer-label"
                        htmlFor="public-consultation-question"
                      >
                        {lang === "zh"
                          ? "随时问我"
                          : lang === "id"
                            ? "Tanya kapan saja"
                            : "Ask me anytime"}
                      </label>
                      <span className="chat-composer-availability">
                        {lang === "zh"
                          ? "24/7 AI 支持"
                          : lang === "id"
                            ? "Bantuan AI 24/7"
                            : "24/7 AI support"}
                      </span>
                    </div>
                    <form
                      className="flex items-end gap-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        if (draft.trim()) open(draft, false, true);
                      }}
                    >
                      <textarea
                        id="public-consultation-question"
                        disabled={!onStart}
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        rows={2}
                        className="min-w-0 flex-1 resize-none"
                        placeholder={
                          lang === "zh"
                            ? "例如：零基础适合哪些周末班？"
                            : lang === "id"
                              ? "Contoh: Apakah ada kelas akhir pekan untuk pemula?"
                              : "Example: Are there weekend classes for beginners?"
                        }
                        onKeyDown={(event) => {
                          if (
                            event.key === "Enter" &&
                            !event.shiftKey &&
                            !event.nativeEvent.isComposing
                          ) {
                            event.preventDefault();
                            event.currentTarget.form?.requestSubmit();
                          }
                        }}
                      />
                      <button
                        type="submit"
                        disabled={!draft.trim()}
                        aria-label={
                          lang === "zh"
                            ? "发送消息"
                            : lang === "id"
                              ? "Kirim pesan"
                              : "Send message"
                        }
                        className="flex size-10 shrink-0 items-center justify-center"
                      >
                        <Send size={17} aria-hidden="true" />
                      </button>
                    </form>
                  </div>
                </div>
              </div>
            }
          />

          <section className="public-chat-introduction">
            <h2>{discoveryText("chatTitle", lang)}</h2>
            <p>{discoveryText("chatIntro", lang)}</p>
            <p>{discoveryText("chatPrivacy", lang)}</p>
            <a className="chat-primary" href={href}>
              {discoveryText("start", lang)}
            </a>{" "}
            <a href={promotionJourneyUrl("/hsk?lang=" + lang, source)}>
              {discoveryText("choose", lang)}
            </a>
          </section>
          <ChatWelcomeSocials lang={lang} source={source} />
        </div>
      </main>
    </div>
  );
}
