import {overviewSectionHtml} from '../../utils/marketingOverviewSvg';
import React from "react";
import content from "./marketingPlaybook.json";
import type { GuideLanguage } from "./CrmGuideContent";

export const marketingPlaybookTitle = [
  "Marketing acquisition & CRM feedback",
  "Akuisisi pemasaran & umpan balik CRM",
  "营销获客与CRM转化反馈体系",
];
const sectionTitles = [
  ["Executive summary", "Ringkasan eksekutif"],
  ["Architecture and data flow", "Arsitektur dan alur data"],
  ["Concepts and UPER examples", "Konsep dan contoh UPER"],
  ["Website / Purchase campaigns, ad sets and ads", "Kampanye, ad set, dan iklan Website / Purchase"],
  ["Lead qualification and feedback boundaries", "Kualifikasi Lead dan batas umpan balik"],
  ["Customers, opportunities, states and events", "Pelanggan, peluang, status, dan peristiwa"],
  ["Meta events and CRM mapping", "Peristiwa Meta dan pemetaan CRM"],
  ["Three interfaces and five checks", "Tiga antarmuka dan lima pemeriksaan"],
  ["Example: from ad to payment", "Contoh: dari iklan hingga pembayaran"],
  ["Review of 245 conversations and 46 uploaded rows", "Tinjauan 245 percakapan dan 46 baris unggahan"],
  ["Measurement and experiments", "Pengukuran dan eksperimen"],
  ["Roadmap, responsibilities and open questions", "Rencana, tanggung jawab, dan pertanyaan terbuka"],
  ["Appendix, revisions and sources", "Lampiran, revisi, dan sumber"],
  ["Course consultation, recommendations and enrollment", "Konsultasi kursus, rekomendasi, dan pendaftaran"],
];
export const marketingPlaybookSections = content.sections.map((section, index) => ({
  ...section,
  title: [...sectionTitles[index], section.title],
  searchText: (index === 0 ? content.preamble : "") + section.html,
}));
// Nested policy anchors and source references stay in their owning chapter.
const nestedAnchorSections = new Map(content.sections.flatMap(section =>
  [...section.html.matchAll(/id="crm-guide-(marketing-playbook-[^"]+)"/g)]
    .map(match => [match[1], section.key] as const),
));
export const isMarketingPlaybookAnchor = (key: string) =>
  key === "marketing-playbook" || marketingPlaybookSections.some(section => section.key === key) || nestedAnchorSections.has(key);
export const marketingPlaybookNavKey = (key: string) => nestedAnchorSections.get(key) || key;

export function CrmMarketingPlaybook({ lang, onChoose }: {
  lang: GuideLanguage;
  onChoose: (key: string) => void;
}) {
  return (
    <section className="crm-doc-card crm-doc-section" id="crm-guide-marketing-playbook" tabIndex={-1}>
      <h3>{content.title}</h3>
      <div className="crm-doc-playbook-overview" lang="zh-CN">
        <p className="crm-doc-playbook-subtitle">官网与WhatsApp获客、多路径成交归因、咨询服务与Purchase反馈</p>
        <p className="crm-doc-playbook-meta">{content.version} · 修订 {content.revisionDate} · 历史资料 {content.sourceDate} · 本地实现／生产待核验／经营建议分开</p>
        <dl className="crm-doc-playbook-stats">
          <div><dt>Campaign</dt><dd><strong>3</strong><p>报告涉及的广告活动</p></dd></div>
          <div><dt>Conversations</dt><dd><strong>245</strong><p>确切指标口径仍需核实</p></dd></div>
          <div><dt>CSV行接收成功</dt><dd><strong>46</strong><p>不等于匹配、归因或优化成功</p></dd></div>
        </dl>
        <p className="crm-doc-playbook-stat-note">以上为2026-10阶段报告陈述，非当前账户统计、非后台独立审计。详见第10节证据台账。</p>
      </div>
      {lang !== "zh" && <p className="crm-doc-source-language">
        {lang === "en"
          ? "Chinese source document · Updated for website and WhatsApp acquisition, conversion paths and Purchase feedback. Local implementation, production verification, recommendations and historical evidence are stated separately."
          : "Dokumen sumber berbahasa Mandarin · Diperbarui untuk akuisisi situs web dan WhatsApp, jalur transaksi, dan umpan balik Purchase. Implementasi lokal, verifikasi produksi, rekomendasi, dan bukti historis dijelaskan secara terpisah."}
      </p>}
      <div className="crm-doc-playbook" lang="zh-CN" onClick={event => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const target = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="#crm-guide-marketing-playbook"]') : null;
        if (!target) return;
        const key = target.hash.replace(/^#crm-guide-/, "");
        if (isMarketingPlaybookAnchor(key)) {
          event.preventDefault();
          onChoose(key);
        }
      }}>
        {/* Build-time reviewed, allowlisted HTML snapshot; never runtime/user HTML. */}
        <div dangerouslySetInnerHTML={{ __html: content.preamble
          .replace(/^\s*<p>[\s\S]*?<\/p>/, '')
          .replace('<br>\n<strong>主文件：Markdown；配套 HTML 为同一内容的离线图文阅读版。</strong>', '')
          .replace('；Markdown 阅读器不支持 Mermaid 时，可打开配套 HTML 阅读已渲染的流程图。', '。') }} />
        {marketingPlaybookSections.map((section, index) => <section
          key={section.key} id={"crm-guide-" + section.key} tabIndex={-1}
          className="crm-doc-section"
        >
          <h4><span className="crm-doc-playbook-number">{index + 1}.</span> {section.title[2]}</h4>
          <div dangerouslySetInnerHTML={{ __html: (index===1?overviewSectionHtml(section.html):section.html).replace(/<hr>\s*$/, "") }} />
        </section>)}
      </div>
    </section>
  );
}
