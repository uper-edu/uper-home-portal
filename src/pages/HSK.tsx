import {hskGuide,hskLanguage} from '../data/hskGuide';
import {coursePath,publicCourseLevels} from '../utils/publicDiscovery';
import {metadataWords,publicPages} from '../utils/siteMetadata';
import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Link, useSearchParams } from 'react-router-dom';
import { GraduationCap, Sparkles, ArrowRight, ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { SEO } from '../components/SEO';
import { hskFaqsByLang } from '../data/hskFaqs';
import { useDesignStyle } from '../utils/theme';
import { promotionJourneyUrl } from '../utils/promotionNavigation';
import { publicWhatsAppEntryUrl } from '../utils/publicWhatsAppEntry';
import ProgramFAQPortal from '../components/ProgramFAQPortal';
import { addRouteTranslations } from '../i18n/index';
import translations from '../i18n/locales/routes/hsk.json';

addRouteTranslations('hsk', translations);

function featuredFaqs(language:string){
  const entries=hskFaqsByLang[hskLanguage(language)];
  return ['hsk_q1','hsk_q2','hsk_q3','hsk_q6','hsk_q53'].flatMap(id=>entries.filter(item=>item.id===id));
}

export default function HSK() {
  const { t, i18n } = useTranslation();
  const [params] = useSearchParams();
  const { isApple } = useDesignStyle();

  const lang=hskLanguage(i18n.language);
  const guide=hskGuide[lang];
  const metadata=publicPages['/hsk'];
  const enrollmentUrl=promotionJourneyUrl('/enrollment?lang='+lang,params,'website');
  const topFaqs = featuredFaqs(lang).map(f => ({
    question: f.question,
    answer: f.answer.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[#*`]/g, '')
  }));

  return (
    <div className="hsk-guide pt-24 md:pt-32 pb-12 md:pb-20">
      <SEO
        title={metadataWords(metadata.title,lang)}
        description={metadataWords(metadata.description,lang)}
        canonicalUrl="https://uperedu.com/hsk"
        breadcrumbs={[
          { name: 'Home', url: 'https://uperedu.com' },
          { name: 'HSK Training', url: 'https://uperedu.com/hsk' }
        ]}
        faqs={topFaqs}
        courseData={{
          name: 'UPER HSK 1–4',
          description: guide.banner,
          provider: 'PT UPER EDUCATION TECHNOLOGY'
        }}
      />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <header className="text-center max-w-3xl mx-auto mb-4 md:mb-8">
          <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-bold uppercase tracking-widest mb-3 md:mb-6 border ${
            isApple
              ? 'bg-slate-100 text-slate-800 border-slate-200/60'
              : 'bg-primary-50 text-primary-600 border-primary-100'
          }`}>
            <GraduationCap className="w-4 h-4" aria-hidden="true"/>
            <span>{t('hsk.header.tag')}</span>
          </div>
          <h1 className="text-4xl md:text-6xl max-[390px]:text-[clamp(1.625rem,8vw,2rem)] max-[390px]:leading-[1.15] font-bold mb-3 md:mb-6 text-slate-900 tracking-tight text-balance">
            {t('hsk.header.title1')}{lang!=='zh'&&' '}<span className="text-gradient">{t('hsk.header.title2')}</span>
          </h1>
          <p className="text-[15px] md:text-lg text-slate-600 text-pretty md:text-balance">{t('hsk.header.desc')}</p>
          <Link className="mt-4 md:mt-6 inline-flex items-center gap-2 rounded-full px-6 py-3 bg-primary-700 text-white font-semibold hover:bg-primary-800 transition-colors" to={enrollmentUrl}>
            {t('nav.enrollmentDetails')}<ArrowRight size={18} aria-hidden="true"/>
          </Link>
          <nav aria-label={t('hsk.jump.label')} className="mx-auto mt-2 flex items-center justify-center gap-3 text-sm font-semibold text-primary-800 md:hidden">
            <a href="#hsk-levels" className="inline-flex min-h-11 items-center gap-1">{t('hsk.jump.levels')}<ChevronDown size={16} aria-hidden="true"/></a>
            <span aria-hidden="true" className="h-4 border-l border-slate-300"/>
            <a href="#hsk-team" className="inline-flex min-h-11 items-center gap-1">{t('hsk.jump.team')}<ChevronDown size={16} aria-hidden="true"/></a>
          </nav>
        </header>

        <section className="mb-5 md:mb-8 grid lg:grid-cols-[1fr_3fr] gap-3 md:gap-4 lg:gap-8 border-t border-slate-200 pt-5 md:pt-6">
          <h2 className="text-3xl tracking-tight font-bold text-slate-900">{guide.title}</h2>
          <div className="space-y-2 max-w-[53rem] text-slate-600 leading-relaxed">
            {guide.intro.map(paragraph=><p key={paragraph}>{paragraph}</p>)}
            <details className="group">
              <summary className="flex w-fit max-md:min-h-11 cursor-pointer items-center gap-1 text-sm font-semibold text-primary-700 hover:underline">
                {t('hsk.history')}<ChevronDown size={16} aria-hidden="true" className="group-open:rotate-180"/>
              </summary>
              <p className="mt-2">{guide.history}</p>
            </details>
          </div>
        </section>

        <section className="mb-16" aria-labelledby="hsk-levels">
          <h2 id="hsk-levels" tabIndex={-1} className="scroll-mt-20 text-3xl tracking-tight font-bold text-slate-900">{guide.levelTitle}</h2>
          <nav aria-labelledby="hsk-levels" className="mt-3 md:mt-5 grid sm:grid-cols-2 lg:grid-cols-4 gap-3 md:gap-5">
            {publicCourseLevels.map((level,index)=><Link key={level}
              to={promotionJourneyUrl(coursePath(level)+'?lang='+lang,params)}
              className="group rounded-2xl border border-slate-200 bg-white p-4 md:p-5 shadow-sm transition hover:border-primary-400 active:bg-primary-50 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-primary-700">
              <div className="flex flex-wrap items-center gap-3">
                <h3 className="text-xl font-bold text-slate-900">HSK {level}</h3>
                <span className="rounded-full px-2.5 py-1 text-sm font-semibold bg-primary-50 text-primary-800">{guide.stages[index<2?0:1]}</span>
                <ArrowRight size={20} aria-hidden="true" className="ml-auto text-primary-700 transition-transform group-hover:translate-x-1"/>
              </div>
              <p className="mt-2 text-[15px] leading-normal md:mt-3 md:text-base md:leading-relaxed text-slate-600">{guide.levels[level]}</p>
            </Link>)}
          </nav>
        </section>

        <section className="mb-16 rounded-3xl bg-slate-50 p-6 md:p-10">
          <h2 className="text-3xl tracking-tight font-bold text-slate-900">{guide.value}</h2>
          <p className="mt-3 leading-7 text-slate-600">{guide.proof}</p>
          <div className="grid md:grid-cols-3 gap-7 my-7">
            {guide.uses.map(([title,description])=><div key={title}>
              <h3 className="text-lg font-bold text-slate-900">{title}</h3>
              <p className="mt-2 leading-7 text-slate-600">{description}</p>
            </div>)}
          </div>
          <Link className="inline-flex items-center gap-2 font-semibold text-primary-700 hover:underline max-md:min-h-11" to={enrollmentUrl}>
            {t('nav.enrollmentDetails')}<ArrowRight size={18} aria-hidden="true"/>
          </Link>
        </section>

        <section className="grid md:grid-cols-2 gap-8 md:gap-12 items-center mb-16">
          <div>
            <h2 className="text-3xl font-bold tracking-tight text-slate-900">{t('hsk.methodology.title')}</h2>
            <p className="mt-4 leading-7 text-slate-600">{t('hsk.methodology.desc')}</p>
            <aside className="mt-6 pt-6 border-t border-slate-200">
              <h3 className="flex items-center gap-2 font-semibold text-slate-800">
                <Sparkles size={18} className="shrink-0 text-primary-700" aria-hidden="true"/>{t('hsk.vision.title')}
              </h3>
              <p className="mt-2 leading-6 text-sm text-slate-600">{t('hsk.vision.desc')}</p>
            </aside>
          </div>
          <img src="/hero-classroom.jpg" alt="" loading="lazy" className="rounded-3xl w-full aspect-video object-cover shadow-sm"/>
        </section>

        <section aria-labelledby="hsk-teaching" className={isApple
          ? 'rounded-3xl border border-slate-200 bg-slate-50 p-5 md:p-10'
          : 'rounded-3xl border border-primary-100 bg-gradient-to-br from-primary-50 via-white to-sky-50 p-5 md:p-10'}>
          <h2 id="hsk-teaching" className="text-3xl md:text-4xl tracking-tight font-bold text-slate-900">{t('hsk.team.title')}</h2>
          <p className="mt-3 text-slate-600 leading-7">{t('hsk.team.desc')}</p>
          <div className="mt-4 grid max-md:divide-y max-md:divide-slate-200 md:mt-7 md:gap-5 lg:grid-cols-3">
            {guide.strengths.map(([title,description],index)=>
              <article key={title} className="py-3 md:rounded-2xl md:border md:border-slate-200 md:bg-white md:p-5 md:shadow-sm">
                <h3 className="flex items-baseline gap-2 md:gap-3 text-base md:text-lg font-bold text-slate-900">
                  <span aria-hidden="true" className="text-primary-700 tabular-nums">0{index+1}</span>{title}
                </h3>
                <p className="mt-1 md:mt-2 text-[15px] md:text-base text-slate-600 leading-relaxed">{description}</p>
              </article>
            )}
          </div>
          <h3 id="hsk-team" tabIndex={-1} className="scroll-mt-20 mt-5 md:mt-9 text-xl font-bold text-slate-900">{guide.team}</h3>
          <ul className="mt-4 grid max-sm:rounded-2xl max-sm:border max-sm:border-slate-200 max-sm:bg-white max-sm:divide-y max-sm:divide-slate-200 sm:grid-cols-2 xl:grid-cols-4 sm:gap-4">
            {guide.people.map(([name,role,romanizedName])=><li key={name} className="px-4 py-3 sm:rounded-2xl sm:border sm:border-slate-200 sm:bg-white sm:p-5">
              <h4 className="font-bold text-slate-900">{name}
                {romanizedName&&<span className="ml-2 text-sm font-normal text-slate-700 sm:ml-0 sm:mt-1 sm:block sm:text-base">{romanizedName}</span>}
              </h4>
              <p className="mt-1 text-sm leading-5 sm:mt-1.5 sm:leading-6 text-slate-600">{role}</p>
            </li>)}
          </ul>
          <div className="mt-4 md:mt-6 md:pt-5 md:border-t border-slate-200 flex flex-wrap gap-x-5 gap-y-3 items-center justify-between">
            <p className="text-sm text-slate-600">{guide.teamNote}</p>
            <Link to={enrollmentUrl} className="inline-flex gap-2 items-center font-semibold text-primary-700 hover:underline max-md:w-full max-md:justify-center max-md:min-h-11 max-md:rounded-xl max-md:bg-white max-md:border max-md:border-primary-200">
              {t('nav.enrollmentDetails')}<ArrowRight size={18} aria-hidden="true"/>
            </Link>
          </div>
        </section>

        <HSKFAQsAccordion />
        <div className="mb-16"><ProgramFAQPortal program="HSK"/></div>
        <section className="bg-slate-900 rounded-3xl px-4 py-8 md:p-16 text-center text-white">
          <div className="max-w-3xl mx-auto">
            <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-white">{t('hsk.benefits.title')}</h2>
            <p className="mt-4 md:mt-5 text-base md:text-lg text-slate-200 leading-relaxed">{guide.banner}</p>
            <Link to={enrollmentUrl} className="mt-5 md:mt-8 inline-flex items-center justify-center gap-2 rounded-full bg-primary-700 hover:bg-primary-800 text-white px-3 md:px-7 py-3 max-md:w-full max-md:gap-1 max-md:text-sm font-semibold transition-colors">
              {t('hsk.benefits.btn')}<ArrowRight size={18} aria-hidden="true"/>
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}

const HSKFAQsAccordion = () => {
  const [params] = useSearchParams();
  const { t, i18n } = useTranslation();
  const { isApple } = useDesignStyle();
  const [openId, setOpenId] = React.useState<string | null>('hsk_q1'); // Open first item by default

  const faqs = featuredFaqs(i18n.language);

  return (
    <div className="mt-16 mb-16">
      <div className="text-center max-w-3xl mx-auto mb-12">
        <div className={`inline-flex items-center gap-2 px-3 py-1 text-xs font-black uppercase tracking-widest rounded-full mb-4 border ${
          isApple 
            ? 'bg-slate-100 border-slate-200/60 text-slate-800 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200' 
            : 'bg-primary-50 border-primary-100 text-primary-600 dark:bg-primary-950/30 dark:border-primary-900/30 dark:text-primary-400'
        }`}>
          {t('faq.tag', 'Instant Solutions')}
        </div>
        <h2 className="text-3xl md:text-4xl font-bold text-slate-900 tracking-tight mb-4">
          {t('hsk.faqHeading.title')} <span className="text-gradient">{t('hsk.faqHeading.accent')}</span>
        </h2>
      </div>

      <div className="max-w-4xl mx-auto space-y-4">
        {faqs.map((faq, index) => {
          const isOpen = openId === faq.id;
          return (
            <div 
              key={faq.id}
              className={`bg-white rounded-2xl border overflow-hidden transition-all duration-300 ${
                isApple 
                  ? 'border-slate-200/50 hover:border-slate-300 shadow-none' 
                  : 'border-slate-100 shadow-sm hover:border-primary-200'
              }`}
            >
              <button
                aria-expanded={isOpen}
                onClick={() => setOpenId(isOpen ? null : faq.id)}
                className="w-full flex items-center justify-between p-6 text-left font-bold text-slate-800 gap-4"
              >
                <span className="flex items-baseline gap-3">
                  <span className="shrink-0 tabular-nums">{index + 1}.</span>
                  <span>{faq.question}</span>
                </span>
                <ChevronDown className={`w-5 h-5 shrink-0 transition-transform duration-300 ${
                  isOpen 
                    ? isApple 
                      ? 'rotate-180 text-[#0071e3]' 
                      : 'rotate-180 text-primary-500'
                    : 'text-slate-400'
                }`} />
              </button>
              
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div className="px-6 pb-6 pt-2 border-t border-slate-50 text-slate-600 leading-relaxed text-sm">
                      <div className="prose prose-slate max-w-none text-sm text-slate-600 leading-relaxed prose-p:my-1 prose-p:leading-relaxed prose-ul:list-disc prose-ul:pl-4 prose-ul:my-1.5 prose-ol:list-decimal prose-ol:pl-4 prose-ol:my-1.5 prose-li:my-0.5 prose-table:w-full prose-table:border-collapse prose-table:my-4 prose-th:bg-slate-50 prose-th:border prose-th:border-slate-200 prose-th:p-2.5 prose-th:text-left prose-th:font-semibold prose-th:text-slate-800 prose-td:border prose-td:border-slate-200 prose-td:p-2.5 prose-td:text-slate-600">
                        <Markdown remarkPlugins={[remarkGfm]} components={{
                          a: ({href, children}) => {
                            const linkStyle = 'font-semibold text-primary-700 underline';
                            if (href === '/hsk') return <a className={linkStyle} href="#hsk-levels">{children}</a>;
                            if (href === '/enrollment') {
                              return <Link className={linkStyle} to={promotionJourneyUrl(href+'?lang='+hskLanguage(i18n.language),params,'website')}>{children}</Link>;
                            }
                            return <a className={linkStyle} href={href}>{children}</a>;
                          }
                        }}>{faq.answer}</Markdown>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
        <div className="text-center">
          <a
            href={publicWhatsAppEntryUrl('', params.toString(), '/hsk', i18n.language)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary-700 hover:underline"
          >
            {t('contact.chatNow')}<ArrowRight size={18} aria-hidden="true"/>
          </a>
        </div>
      </div>
    </div>
  );
};

