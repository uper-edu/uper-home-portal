import {hskGuide,hskLanguage,hskLearningTools} from '../data/hskGuide';
import {coursePath,publicCourseLevels} from '../utils/publicDiscovery';
import {metadataWords,publicPages} from '../utils/siteMetadata';
import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Link, useSearchParams } from 'react-router-dom';
import { GraduationCap, Sparkles, ArrowRight, ChevronDown, CheckCircle2, BrainCircuit, Bot, LineChart } from 'lucide-react';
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
  const [campusUnavailable,setCampusUnavailable] = React.useState(false);
  const [classroomUnavailable,setClassroomUnavailable] = React.useState(false);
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

        <section aria-labelledby="hsk-methodology" className="grid md:grid-cols-2 gap-12 items-center mb-24">
          <motion.div
            initial={{ opacity: 0, x: -30 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
          >
            <h2 id="hsk-methodology" className="hsk-feature-heading text-3xl md:text-4xl font-bold mb-6 text-slate-900 tracking-tight">{t("hsk.methodology.title")}</h2>
            <p className="text-slate-600 text-lg mb-8 leading-relaxed">
              {t("hsk.methodology.desc")}
            </p>
            <ul className="space-y-4">
              {translations[lang].methodology.items.map(item => (
                <li key={item} className="flex items-center gap-3 text-slate-700 font-medium">
                  <CheckCircle2 aria-hidden="true" className={`w-5 h-5 shrink-0 ${isApple ? 'text-slate-700' : 'text-primary-500'}`} />
                  {item}
                </li>
              ))}
            </ul>
          </motion.div>
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            className="rounded-3xl overflow-hidden shadow-2xl border border-slate-100 aspect-square md:aspect-[4/3]"
          >
            <img
              src={classroomUnavailable ? "/hero-classroom.jpg" : "https://uper-portal-public-20261104191752-1433456541.cos.ap-jakarta.myqcloud.com/cms/54fd778e38665f70033101a0a574eb017a84b7ec99da74b2fc7f3ce6e3688bbf.webp"}
              onError={()=>setClassroomUnavailable(true)}
              loading="lazy"
              alt=""
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
          </motion.div>
        </section>

        <section aria-labelledby="hsk-teaching" className={isApple
          ? 'mb-24 rounded-3xl border border-slate-200 bg-slate-50 p-5 md:p-10'
          : 'mb-24 rounded-3xl border border-primary-100 bg-gradient-to-br from-primary-50 via-white to-sky-50 p-5 md:p-10'}>
          <div className="grid items-center gap-5 md:grid-cols-[3fr_2fr] md:gap-9">
            <div>
              <p className="mb-2 flex items-center gap-2 text-sm font-bold text-primary-800">
                <GraduationCap size={18} aria-hidden="true"/>{t('hsk.team.label')}
              </p>
              <h2 id="hsk-teaching" className="text-3xl md:text-4xl tracking-tight font-bold text-slate-900">{t('hsk.team.title')}</h2>
              <p className="mt-3 text-pretty text-slate-600 leading-7">{t('hsk.team.desc')}</p>
            </div>
            <figure className="relative overflow-hidden rounded-2xl bg-slate-100">
              {!campusUnavailable && <img id="hsk-blcu-academic-image" alt="" loading="lazy" referrerPolicy="no-referrer"
                onError={()=>setCampusUnavailable(true)}
                src="https://uper-portal-public-20261104191752-1433456541.cos.ap-jakarta.myqcloud.com/cms/2c2c50a4e2e750183d2b783fa3a0e8eed67dc05d90b58a110249eb161a7e11b4.webp"
                className="w-full aspect-[2/1] md:aspect-video object-cover"/>}
              <figcaption className={campusUnavailable
                ? 'flex items-center justify-center gap-4 rounded-2xl border border-primary-100 bg-white px-5 py-4 md:py-8'
                : 'absolute bottom-3 right-3 left-3 lg:left-auto flex gap-2 items-center rounded-xl bg-white/95 px-3 py-2 shadow-sm'}>
                <img id="hsk-blcu-logo-overlay" src={campusUnavailable ? '/blcu-logo.png' : '/blcu-logo-thumbnail.webp'}
                  alt="" width="36" height="36" className={campusUnavailable ? 'h-14 w-14 md:h-20 md:w-20 shrink-0 object-contain' : 'shrink-0'}/>
                <span className={campusUnavailable ? 'text-lg leading-tight font-bold text-slate-900' : 'text-xs font-bold text-slate-900'}>
                  <span className={campusUnavailable ? 'mb-1 block text-sm text-primary-800' : 'block text-primary-800'}>{t('hsk.team.partner')}</span>
                  {t('hsk.team.school')}
                </span>
              </figcaption>
            </figure>
          </div>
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
          <ul className="mt-4 grid max-sm:rounded-2xl max-sm:border max-sm:border-slate-200 max-sm:bg-white max-sm:divide-y max-sm:divide-slate-200 sm:gap-5 lg:grid-cols-3">
            {guide.people.map(([name,background,alternateName])=><li key={name} className="px-4 py-3 sm:rounded-2xl sm:border sm:border-slate-200 sm:bg-white sm:p-5">
              <h4 className="flex flex-wrap items-baseline gap-x-2 font-bold text-slate-900">
                {name}<span lang={lang==='zh'?'en':'zh'} className="text-sm font-normal text-slate-600">{alternateName}</span>
              </h4>
              <p className="mt-1 text-sm leading-relaxed sm:mt-1.5 sm:text-[15px] text-slate-600">{background}</p>
            </li>)}
          </ul>
          <div className="mt-4 md:mt-6 md:pt-5 md:border-t border-slate-200 flex flex-wrap gap-x-5 gap-y-3 items-center justify-between">
            <p className="text-sm text-slate-600">{guide.teamNote}</p>
            <Link to={enrollmentUrl} className="inline-flex gap-2 items-center font-semibold text-primary-700 hover:underline max-md:w-full max-md:justify-center max-md:min-h-11 max-md:rounded-xl max-md:bg-white max-md:border max-md:border-primary-200">
              {t('nav.enrollmentDetails')}<ArrowRight size={18} aria-hidden="true"/>
            </Link>
          </div>
        </section>

        <FutureAIVision />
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

const toolDesign = {
  assessment: { Icon: BrainCircuit, colors: 'bg-blue-50 text-blue-600' },
  path: { Icon: Bot, colors: 'bg-emerald-50 text-emerald-600' },
  tutor: { Icon: LineChart, colors: 'bg-purple-50 text-purple-600' },
};

function FutureAIVision() {
  const { t, i18n } = useTranslation();
  const { isApple } = useDesignStyle();
  const releaseMonth = new Intl.DateTimeFormat(hskLanguage(i18n.language), {
    year: 'numeric', month: 'long', timeZone: 'UTC',
  });

  return (
    <section aria-labelledby="hsk-vision" className="mb-24">
      <div className="text-center max-w-3xl mx-auto mb-16">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-bold uppercase tracking-widest mb-6 ${
            isApple
              ? 'bg-slate-100 text-slate-800 border border-slate-200/60'
              : 'bg-tech-50 border border-tech-100 text-tech-600'
          }`}
        >
          <Sparkles aria-hidden="true" className="w-4 h-4" />
          <span>{t("hsk.vision.tag")}</span>
        </motion.div>
        <motion.h2
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ delay: 0.1 }}
          id="hsk-vision"
          className="hsk-feature-heading text-3xl md:text-4xl font-bold mb-6 text-slate-900"
        >
          {t("hsk.vision.title1")} <span className="text-gradient">{t("hsk.vision.title2")}</span>
        </motion.h2>
        <motion.p
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ delay: 0.2 }}
          className="text-lg text-slate-600 text-balance"
        >
          {t("hsk.vision.desc")}
        </motion.p>
      </div>

      <div className="grid md:grid-cols-3 gap-8">
        {hskLearningTools.map(({key, month, status}, idx) => {
          const { Icon, colors } = toolDesign[key];
          const date = releaseMonth.format(new Date(month + '-01T00:00:00Z'));
          return (
            <motion.div
              key={key}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: idx * 0.1 }}
              className="bg-white p-8 rounded-3xl border border-slate-200 shadow-xl shadow-slate-200/50 relative overflow-hidden group hover:border-tech-300 transition-colors"
            >
              <div className="absolute top-0 right-0 w-32 h-32 bg-tech-50 rounded-bl-full -z-0 transition-transform group-hover:scale-110"></div>
              <div className="relative z-10 flex flex-col h-full">
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <time dateTime={month} className="inline-block px-3 py-1 rounded-full bg-slate-100 text-slate-600 text-xs font-bold uppercase tracking-wider mb-3 border border-slate-200">
                      {t('hsk.vision.' + status, {month: date})}
                    </time>
                    <h3 className="text-xl font-bold text-slate-900">{t('hsk.vision.' + key + '.title')}</h3>
                  </div>
                  <div className={`w-14 h-14 rounded-2xl flex items-center justify-center shadow-sm shrink-0 ml-4 -mt-4 -mr-4 ${colors}`}>
                    <Icon className="w-7 h-7" aria-hidden="true"/>
                  </div>
                </div>
                <p className="text-slate-600 leading-relaxed text-sm mt-1">{t('hsk.vision.' + key + '.desc')}</p>
              </div>
            </motion.div>
          );
        })}
      </div>
    </section>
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

