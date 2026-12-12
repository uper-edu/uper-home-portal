import {PublicContentLink} from '../components/PublicContentLink';
import React, { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft, Calendar, ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import { client } from '../cmsClient';
import imageUrlBuilder from '../cmsClient';
import { PortableText } from '@portabletext/react';
import { Skeleton } from '../components/ui/Skeleton';
import { SEO } from '../components/SEO';
import { useTranslation } from 'react-i18next';
import { useDesignStyle } from '../utils/theme';

const builder = imageUrlBuilder(client);
function urlFor(source: any) {
  try {
    if (!source) {
      const emptyHelper: any = {
        width: () => emptyHelper,
        height: () => emptyHelper,
        fit: () => emptyHelper,
        auto: () => emptyHelper,
        url: () => ''
      };
      return emptyHelper;
    }
    if (typeof source === 'string') {
      const stringHelper: any = {
        width: () => stringHelper,
        height: () => stringHelper,
        fit: () => stringHelper,
        auto: () => stringHelper,
        url: () => source
      };
      return stringHelper;
    }
    if (!source.asset || !source.asset._ref) {
      const emptyHelper: any = {
        width: () => emptyHelper,
        height: () => emptyHelper,
        fit: () => emptyHelper,
        auto: () => emptyHelper,
        url: () => ''
      };
      return emptyHelper;
    }
    return builder.image(source);
  } catch (e) {
    const emptyHelper: any = {
      width: () => emptyHelper,
      height: () => emptyHelper,
      fit: () => emptyHelper,
      auto: () => emptyHelper,
      url: () => ''
    };
    return emptyHelper;
  }
}

const ptComponents = {
  types: {
    image: ({ value }: any) => {
      if (!value?.asset?._ref) {
        return null;
      }
      return (
        <img
          alt={value.alt || ' '}
          loading="lazy"
          src={urlFor(value)?.width(800).fit('max').auto('format').url() || ''}
          className="rounded-2xl my-8 w-full object-cover"
          referrerPolicy="no-referrer"
        />
      );
    },
  },
  block: {
    h1: ({ children }: any) => <h1 className="text-4xl font-bold mt-12 mb-6 text-slate-900">{children}</h1>,
    h2: ({ children }: any) => <h2 className="text-3xl font-bold mt-10 mb-5 text-slate-900">{children}</h2>,
    h3: ({ children }: any) => <h3 className="text-2xl font-bold mt-8 mb-4 text-slate-900">{children}</h3>,
    normal: ({ children }: any) => <p className="text-lg text-slate-700 leading-relaxed mb-6">{children}</p>,
    blockquote: ({ children }: any) => {
      const isApple = document.documentElement.getAttribute('data-design-style') === 'apple';
      return (
        <blockquote className={`border-l-4 pl-6 italic text-slate-600 my-8 text-xl ${
          isApple ? 'border-slate-300' : 'border-primary-500'
        }`}>
          {children}
        </blockquote>
      );
    },
  },
  list: {
    bullet: ({ children }: any) => <ul className="list-disc pl-6 mb-6 text-lg text-slate-700 space-y-2">{children}</ul>,
    number: ({ children }: any) => <ol className="list-decimal pl-6 mb-6 text-lg text-slate-700 space-y-2">{children}</ol>,
  },
};

function getShortLink(urlStr: string) {
  try {
    const url = new URL(urlStr);
    return url.hostname.replace('www.', '');
  } catch (e) {
    return urlStr;
  }
}

const FALLBACK_NEWS_DETAILS = [];

export default function NewsDetail() {
  const { t, i18n } = useTranslation();
  const { isApple } = useDesignStyle();
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const [newsItem, setNewsItem] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [metadataUnavailable, setMetadataUnavailable] = useState(false);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);

  useEffect(() => {
    if (slug) {
      setMetadataUnavailable(false);
      client.fetch(`*[_type == "news" && slug.current == $slug][0]`, { slug })
        .then((data) => {
          if (data) {
            setNewsItem(data);
          } else {
            const fallbackItem = FALLBACK_NEWS_DETAILS.find((item: any) => item.slug?.current === slug);
            setNewsItem(fallbackItem || null);
          }
          setLoading(false);
        })
        .catch((err) => {
          setMetadataUnavailable(true);
        console.error("Error fetching news:", err);
          const fallbackItem = FALLBACK_NEWS_DETAILS.find((item: any) => item.slug?.current === slug);
          setNewsItem(fallbackItem || null);
          setLoading(false);
        });
    }
  }, [slug]);

  useEffect(() => {
    if (!newsItem) return;
    const imagesList = (newsItem.images && newsItem.images.length > 0)
      ? newsItem.images
      : ((newsItem.image || newsItem.mainImage) ? [newsItem.image || newsItem.mainImage].filter(Boolean) : []);

    if (imagesList.length <= 1) return;

    const timer = setInterval(() => {
      setCurrentImageIndex((prev) => (prev + 1) % imagesList.length);
    }, 2500);

    return () => clearInterval(timer);
  }, [newsItem]);

  if (loading) {
    return (
      <article className="pt-32 pb-24 min-h-screen">

        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <Skeleton className="h-6 w-32 mb-8" />
          <Skeleton className="h-4 w-40 mb-4" />
          <Skeleton className="h-12 w-full mb-4" />
          <Skeleton className="h-12 w-3/4 mb-8" />
          <Skeleton className="h-[400px] w-full rounded-2xl mb-12" />
          <div className="space-y-4">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-4 w-full mt-8" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
          </div>
        </div>
      </article>
    );
  }

  if (!newsItem) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center">
        <SEO title="" description="" notFound={!metadataUnavailable} unavailable={metadataUnavailable}/>
        <h1 className="text-3xl font-bold text-slate-900 mb-4">{t("details.notFound", "News not found")}</h1>
        <button onClick={() => navigate(-1)} className={`font-semibold flex items-center gap-2 transition-colors ${
          isApple ? 'text-[#0071e3] hover:text-[#0077ed]' : 'text-primary-600 hover:text-primary-700'
        }`}>
          <ArrowLeft className="w-4 h-4" /> {t("common.backToList", "Back to News")}
        </button>
      </div>
    );
  }

  return (
    <article className="pt-32 pb-24 min-h-screen">
      <SEO
        type={"article"}
        lastUpdated={newsItem._updatedAt}
        title={newsItem.title}
        description={newsItem.summary || newsItem.title}
        image={newsItem.images?.length > 0 ? urlFor(newsItem.images[0])?.width(1200).height(630).url() : (newsItem.image ? urlFor(newsItem.image)?.width(1200).height(630).url() : undefined)}
      />
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
        <button onClick={() => navigate(-1)} className={`inline-flex items-center gap-2 text-slate-500 transition-colors mb-8 font-medium ${
          isApple ? 'hover:text-[#0071e3]' : 'hover:text-primary-600'
        }`}>
          <ArrowLeft className="w-4 h-4" /> {t("details.allNews", "Back to all news")}
        </button>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
        >
          <h1 className="text-4xl md:text-5xl font-bold text-slate-900 mb-8 leading-tight">
            {newsItem.title}
          </h1>

          {(() => {
            const imagesList = (newsItem.images && newsItem.images.length > 0) ? newsItem.images : ((newsItem.image || newsItem.mainImage) ? [newsItem.image || newsItem.mainImage].filter(Boolean) : []);
            if (imagesList.length === 0) return null;

            const nextImage = () => setCurrentImageIndex((prev) => (prev + 1) % imagesList.length);
            const prevImage = () => setCurrentImageIndex((prev) => (prev - 1 + imagesList.length) % imagesList.length);

            return (
              <div className={`relative rounded-2xl overflow-hidden mb-6 group bg-slate-100 aspect-video w-full flex items-center justify-center transition-all duration-300 ${
                isApple ? 'border border-slate-200/50 shadow-none' : 'shadow-lg'
              }`}>
                <AnimatePresence>
                  <motion.img
                    key={currentImageIndex}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.3 }}
                    src={urlFor(imagesList[currentImageIndex])?.width(1200).url() || ''}
                    alt={`${newsItem.title} - ${currentImageIndex + 1}`}
                    className="absolute inset-0 w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </AnimatePresence>

                {imagesList.length > 1 && (
                  <>
                    <button
                      onClick={(e) => { e.preventDefault(); prevImage(); }}
                      className="absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/80 backdrop-blur-sm text-slate-800 shadow-md flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-white transition-all transform hover:scale-110 z-10"
                    >
                      <ChevronLeft className="w-6 h-6" />
                    </button>
                    <button
                      onClick={(e) => { e.preventDefault(); nextImage(); }}
                      className="absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/80 backdrop-blur-sm text-slate-800 shadow-md flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-white transition-all transform hover:scale-110 z-10"
                    >
                      <ChevronRight className="w-6 h-6" />
                    </button>

                    <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2 z-10 bg-black/40 backdrop-blur-sm px-3 py-2 rounded-full">
                      {imagesList.map((_: any, idx: number) => (
                        <button
                          key={idx}
                          onClick={() => setCurrentImageIndex(idx)}
                          className={`w-2 h-2 rounded-full transition-all ${idx === currentImageIndex ? 'bg-white w-4' : 'bg-white/50 hover:bg-white/80'}`}
                        />
                      ))}
                    </div>
                  </>
                )}
              </div>
            );
          })()}

          {/* Unified Metadata Row containing Date, Type, and Optional External Link */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-6 mb-8 border-b border-slate-100">
            <div className="flex items-center gap-3 text-sm text-slate-500">
              <div className="flex items-center gap-1.5 font-medium">
                <Calendar className="w-4 h-4 text-slate-400" />
                <span>{newsItem.publishedAt ? new Date(newsItem.publishedAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : ''}</span>
              </div>
              <span className="text-slate-200">|</span>
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider ${
                isApple ? 'bg-slate-100 text-slate-700 border border-slate-200/50' : 'bg-primary-50 text-primary-700'
              }`}>{t("news.newsBadge", "News")}</span>
            </div>

            {newsItem.source && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  {t('news.externalSource', 'External Press / Coverage')}:
                </span>
                <a
                  href={newsItem.source}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center gap-1.5 text-xs font-bold px-3.5 py-1.5 rounded-xl border transition-all font-mono shadow-xs ${
                    isApple
                      ? 'text-slate-800 bg-slate-100 border-slate-200/50 hover:bg-slate-200'
                      : 'text-indigo-600 bg-indigo-50/50 hover:bg-indigo-150 border-indigo-100/60 hover:border-indigo-200'
                  }`}
                >
                  <span>{getShortLink(newsItem.source)}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}
          </div>

          <div className={`prose prose-lg prose-slate max-w-none prose-headings:font-display prose-img:rounded-xl ${
            isApple ? 'prose-a:text-[#0071e3] hover:prose-a:text-[#0077ed]' : 'prose-a:text-primary-600 hover:prose-a:text-primary-700'
          }`}>
            {newsItem.body ? (
              <PortableText value={newsItem.body} components={{...ptComponents,marks:{link:({value,children}:any)=><PublicContentLink href={value?.href} source={window.location.search} language={i18n.language} surface="/news">{children}</PublicContentLink>}}} />
            ) : (
              <p className="text-slate-500 italic">{t("news.noNews", "No content available.")}</p>
            )}
          </div>
        </motion.div>
      </div>
    </article>
  );
}
