import {CrmMetaSource} from './CrmMetaSource';
import {formatCurrency} from '../../utils/currency';
import {CrmCustomerInsights} from './CrmCustomerInsights';
import {useCrmUiText} from './CrmUiLanguage';
import { CrmCurrentField, CrmContactPreferences, CrmLearningGoals, CrmReportedLevel } from "./CrmProfileFields";
import { campaignUi } from "../../utils/campaignI18n";
import { CrmBuyingEvidence } from "./CrmBuyingEvidence";
import { AdminDisclosure } from "../admin/AdminDisclosure";
import { crmId } from "../../utils/crmIndonesian";
import React, { useEffect, useState } from "react";
import type { CrmLeadRecord } from "../../types/crmLead";
import {
  crmValue,
  crmError,
  crmLocale,
  type CrmLanguage,
} from "../../utils/crmLanguage";
import { CrmConversationTimeline } from "./CrmConversationTimeline";
import type {
  ConversationMessage,
  ConversationRecord,
  ConversationTask,
} from "../../utils/crmConversations";
import {
  formatCrmOperatingTime,
  viewerTimeZone,
} from "../../utils/crmOperatingTime";
import { customerCity, customerOutcome } from "../../utils/crmWorkspace";
type DetailProps = {
  lead: CrmLeadRecord;
  lang: CrmLanguage;
  timezone: string;
};
const knownDate = (
  date: string | undefined,
  timezone: string,
  lang: CrmLanguage,
) =>
  date && Date.parse(date) > 0
    ? formatCrmOperatingTime(date, viewerTimeZone())
    : lang === "id"
      ? crmId("Unknown time")
      : lang === "zh"
        ? "未知时间"
        : "Unknown time";
function Facts({ items }: { items: Array<[string, React.ReactNode]> }) {
  return (
    <dl className="crm-customer-facts">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value === "" || value == null ? "—" : value}</dd>
        </div>
      ))}
    </dl>
  );
}
export function CrmCustomerProfile({
  lead,
  lang,
  timezone,
  dynamicProfile,
  basicActions,
  contactFields,
  participation,
  identity,
  signalFocus,
  onSignalSource,
  onInsightSource,
  onInsightsRefresh,
  onSignalTask,
}: DetailProps & {
  ownership?: React.ReactNode;
  dynamicProfile?: React.ReactNode;
  basicActions?: (node: HTMLDivElement | null) => void;
  contactFields?: (node: HTMLDivElement | null) => void;
  participation?: React.ReactNode;
  identity?: React.ReactNode;
  signalFocus?: { id: string; token: number };
  onSignalSource?: (e: any) => void;
  onInsightSource?: (e: any) => void;
  onInsightsRefresh?: () => void;
  onSignalTask?: (id: string) => void;
}) {
  const ui=useCrmUiText(lang);
  const t = (en: string, zh: string) =>
    lang === "id" ? crmId(en) : lang === "zh" ? zh : en;
  const u = campaignUi(lang);
  const tierSources: Record<string, [string, string]> = {
    initial_registration: ["Initial registration", "首次登记自动分类"],
    predicted: ["Rule-based", "规则判断"],
    sales_confirmed: ["Sales confirmed", "销售确认"],
    behaviour_override: ["Customer activity", "客户行为"],
    buying_signal: ["Buying signal", "购买信号"],
  };
  const hasValue = (value: unknown) =>
    typeof value === "string" && Boolean(value.trim());
  const manualSource = lead.promotionReview?.status === 'linked' ? lead.promotionReview : null;
  const adoptedCampaign = manualSource?.campaignName || manualSource?.campaignCode || manualSource?.campaignId || lead.campaign;
  const adoptedLink = manualSource ? manualSource.linkId : lead.promotionLinkId;
  const rawParameters = lead.rawPromotionParameters ?? [];
  const parameterKeys = [...new Set(rawParameters.map(parameter => parameter.key))];
  const sourceItems: Array<[string, React.ReactNode]> = [];
  if (manualSource || lead.promotionLinkStatus) {
    sourceItems.push([u("Attribution method"), u(manualSource ? "Manually confirmed"
      : lead.promotionLinkStatus === 'verified' ? "System identified"
      : lead.promotionReview?.status === 'invalid' ? "Invalid promotion attribution" : "Unverified promotion")]);
  }
  if (!manualSource && hasValue(lead.entryPoint)) {
    sourceItems.push([t("Acquisition entry", "获客入口"), lead.entryPoint === 'unverified_source'
      ? u("Unverified promotion") : crmValue(lead.entryPoint, lang)]);
  }
  if (adoptedCampaign || hasValue(lead.campaignId)) {
    sourceItems.push([t("Campaign", "营销活动"), adoptedCampaign || t("Campaign name not recorded", "活动名称未记录")]);
  }
  if (adoptedLink) sourceItems.push([u("Promotion link"),
    manualSource?.snapshot?.name ? <>{manualSource.snapshot.name} · <code>{adoptedLink}</code></> : <code>{adoptedLink}</code>]);
  if (hasValue(lead.submittedAt))
    sourceItems.push([
      t("Registered", "登记时间"),
      knownDate(lead.submittedAt, timezone, lang),
    ]);
  const outcomeItems: Array<[string, React.ReactNode]> = [
    ...(hasValue(lead.outcome)
      ? [
          [t("Outcome", "结果"), customerOutcome(lead.outcome, lang)] as [
            string,
            React.ReactNode,
          ],
        ]
      : []),
    ...(hasValue(lead.enrolledClass)
      ? [
          [t("Enrolled class", "报名班级"), lead.enrolledClass] as [
            string,
            React.ReactNode,
          ],
        ]
      : []),
    ...(typeof lead.revenue === "number" && Number.isFinite(lead.revenue)
      ? [
          [
            t("Recorded amount", "登记金额"),
            formatCurrency(lead.revenue,lang),
          ] as [string, React.ReactNode],
        ]
      : []),
  ];
  const trackingItems: Array<[string, React.ReactNode]> = [
    ...(!manualSource && hasValue(lead.campaignId)
      ? [
          [t("Campaign ID", "活动标识"), lead.campaignId] as [
            string,
            React.ReactNode,
          ],
        ]
      : []),
    ...(!manualSource && hasValue(lead.placement)
      ? [
          [
            t("Link placement", "链接投放位置"),
            lang === "en" && lead.placement === "unrecorded"
              ? "Not recorded"
              : crmValue(lead.placement, lang),
          ] as [string, React.ReactNode],
        ]
      : []),
    ...(hasValue(lead.hookType)
      ? [
          [
            t("Acquisition content", "获客引导内容"),
            crmValue(lead.hookType, lang),
          ] as [string, React.ReactNode],
        ]
      : []),
    ...(hasValue(lead.hookContext)
      ? [
          [
            t("Acquisition context", "获客场景"),
            crmValue(lead.hookContext, lang),
          ] as [string, React.ReactNode],
        ]
      : []),
  ];
  const activityRecords = (lead.attendanceRecords || []).filter(
    (record) => record && typeof record === "object",
  );
  return (
    <div className="crm-customer-sections crm-customer-profile">
      {Boolean(lead.identitySources?.length)&&<section>
        <h3>{lang==='zh'?'归入的登记记录':lang==='id'?'Pendaftaran yang digabungkan':'Consolidated registrations'}</h3>
        <p className="crm-work-muted">{lang==='zh'?'后续跟进统一记录在此客户；原始登记、对话、测评和活动来源保留。':lang==='id'?'Tindak lanjut dicatat pada pelanggan ini; pendaftaran, percakapan, asesmen, dan sumber kampanye asli tetap disimpan.':'Follow-up is recorded on this customer; original registrations, conversations, assessments and campaign sources are retained.'}</p>
        {lead.identitySources!.map((source:any)=><Facts key={source.id} items={[
          [lang==='zh'?'原登记记录':lang==='id'?'Pendaftaran asli':'Original registration',`${source.fullName||''} · ${source.businessNumber||source.id}`],
          [lang==='zh'?'登记时间':lang==='id'?'Waktu pendaftaran':'Registered',knownDate(source.submittedAt,timezone,lang)],
          [lang==='zh'?'原始活动来源':lang==='id'?'Sumber kampanye asli':'Original campaign source',source.campaignId||source.campaign||'—'],
        ]}/>)}</section>}
      <section>
        <header className="crm-profile-section-heading">
          <h3>{t("Basic details", "基本资料")}</h3>
          <div ref={basicActions} />
        </header>
        <dl className="crm-profile-basic-fields">{['fullName','currentStatus','parentContact','city'].map(field=><CrmCurrentField key={field} lead={lead} field={field} timezone={timezone}/>)}</dl>
        <Facts items={[["WhatsApp",lead.whatsapp],[t("Email","电子邮件"),lead.email]].filter(([,v])=>v!=null&&v!=='') as Array<[string,React.ReactNode]>}/>
        <div ref={contactFields}>{!contactFields&&<CrmContactPreferences lead={lead} timezone={timezone}/>}</div>
        {identity}
      </section>
      {dynamicProfile ? React.cloneElement(dynamicProfile as React.ReactElement<any>,{insightContent:<CrmCustomerInsights embedded lead={lead} lang={lang} onSource={onInsightSource} onRefresh={onInsightsRefresh}/>}) : (
        <section aria-label={ui('客户洞察')}>
          <h3>{ui('客户洞察')}</h3>
          {(lead.reportedLevel||lead.goal||lead.goals?.length||lead.mode)&&<div className="crm-insights-group"><h4>{ui('学习需求与偏好')}</h4>
          {lead.reportedLevel&&<dl><CrmReportedLevel lead={lead} lang={lang}/></dl>}
          <dl><CrmLearningGoals lead={lead} timezone={timezone}/></dl>
          <Facts
            items={[
              [t("Learning format", "授课方式"), crmValue(lead.mode, lang)],
            ]}
          /></div>}
          <CrmCustomerInsights embedded lead={lead} lang={lang} onSource={onInsightSource} onRefresh={onInsightsRefresh}/>
        </section>
      )}
      {outcomeItems.length > 0 && <section className="crm-profile-outcome">
        <header className="crm-profile-section-heading"><h3>{t("Recorded outcome", "已登记业务结果")}</h3></header>
        <Facts items={outcomeItems}/>
      </section>}
      <section className="crm-profile-origin">
        <header className="crm-profile-section-heading"><h3>{t("Customer source and group", "客户来源与分组")}</h3></header>
            <Facts items={[
              ...sourceItems,
              [t("Current group", "当前分组"), hasValue(lead.tier) ? crmValue(lead.tier, lang) : t("Not recorded", "未记录")],
              [t("Classification method", "分类方式"), (lang === "id" ? crmId(tierSources[lead.tierSource]?.[0]) : tierSources[lead.tierSource]?.[lang === "zh" ? 1 : 0]) || t("Historical basis not recorded", "历史依据未记录")],
              ...(hasValue(lead.tierUpdatedAt) ? [[t("Group updated", "分组更新时间"), knownDate(lead.tierUpdatedAt, timezone, lang)] as [string,React.ReactNode]] : []),
              ...trackingItems,
            ]}/>
        <CrmMetaSource source={lead.metaAdvertisingSource} lang={lang}/>
        {(lead.promotionReview || lead.rawPromotionLinkId !== undefined || activityRecords.length > 0 || lead.attendanceConfirmed !== undefined) && <AdminDisclosure className="crm-acquisition-records" heading={t("Source and activity evidence", "来源与活动依据")}>
          <div className="crm-acquisition-body">
            {(lead.promotionReview || lead.rawPromotionLinkId !== undefined) && (
              <section className="crm-detail-subsection">
                <h4>{u("Source evidence")}</h4>
                <Facts items={[
                  [u("Original promotion ID (p)"), lead.rawPromotionLinkId || lead.promotionReview?.rawPromotionLinkId || u("(empty value)")],
                  ...parameterKeys.flatMap((key): Array<[string, React.ReactNode]> => {
                    const values = rawParameters.filter(parameter => parameter.key === key).map(parameter => parameter.value);
                    return key === 'p' && values.length === 1 ? [] : [[key, values.map((value, index) =>
                      <code key={index}>{index > 0 && " · "}{value || u("(empty value)")}</code>)]];
                  }),
                  ...(lead.promotionReview ? [
                    [u("Review reason"), lead.promotionReview.reason],
                    [u("Reviewed by / time"), lead.promotionReview.actor + " · " + knownDate(lead.promotionReview.at, timezone, lang)],
                  ] as Array<[string, React.ReactNode]> : []),
                ]} />
              </section>
            )}
            {(activityRecords.length > 0 ||
              lead.attendanceConfirmed !== undefined) && (
              <section className="crm-detail-subsection crm-participation-history">
                <h4>{t("Saved activity records", "已保存活动记录")}</h4>
                {activityRecords.map((record, index) => (
                  <article key={record.campaignId || index}>
                    <Facts
                      items={[
                        [t("Campaign ID", "活动标识"), record.campaignId],
                        [
                          t("Participation status", "参与记录状态"),
                          record.confirmed === true
                            ? t("Confirmed", "已确认")
                            : record.confirmed === false
                              ? t("Withdrawn", "已撤销")
                              : t("Not recorded", "未记录"),
                        ],
                        [
                          t("Participation mode", "参与方式"),
                          record.mode === "onsite"
                            ? t("Onsite", "现场")
                            : record.mode === "online"
                              ? t("Online", "线上")
                              : t("Not recorded", "未记录"),
                        ],
                        [t("Recorded by", "记录人"), record.actor],
                        [
                          t("Recorded", "记录时间"),
                          knownDate(record.recordedAt, timezone, lang),
                        ],
                        [
                          t("Evidence / reason", "确认依据／原因"),
                          <span className="crm-participation-note">
                            {record.reason}
                          </span>,
                        ],
                      ]}
                    />
                  </article>
                ))}
                {lead.attendanceConfirmed !== undefined && (
                  <Facts
                    items={[
                      [
                        t(
                          "Legacy attendance flag (unscoped)",
                          "历史出席标记（未关联活动）",
                        ),
                        lead.attendanceConfirmed
                          ? t("Yes", "是")
                          : t("No", "否"),
                      ],
                    ]}
                  />
                )}
              </section>
            )}

          </div>
        </AdminDisclosure>}
          {signalFocus && (
            <CrmBuyingEvidence
              lead={lead}
              lang={lang}
              timezone={timezone}
              focus={signalFocus}
              onSource={onSignalSource}
              onTask={onSignalTask}
            />
          )}

        {participation}
      </section>
    </div>
  );
}
export { CrmCustomerAssessment } from "./CrmAssessmentDetails";
export function CrmCustomerConversations({
  lead,
  lang,
  timezone,
  onOpenTask,
  conversationContext,
  isLight,
}: DetailProps & {
  isLight: boolean;
  onOpenTask: (taskId: string, message: ConversationMessage) => void;
  conversationContext?: {
    conversationId?: string;
    messageId?: string;
    requestId?: string;
  };
}) {
  const t = (en: string, zh: string) =>
    lang === "id" ? crmId(en) : lang === "zh" ? zh : en;
  const [data, setData] = useState<{
    leadId: string;
    messages: ConversationMessage[];
    conversations: ConversationRecord[];
    tasks: ConversationTask[];
  } | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError("");
    const read = async (url: string) => {
      const r = await fetch(url, { signal: controller.signal });
      const d = await r.json();
      if (!r.ok) throw Error(d.error || String(r.status));
      return d;
    };
    Promise.all([
      read(`/api/crm/leads/${encodeURIComponent(lead.id)}`),
      read(`/api/crm/leads/${encodeURIComponent(lead.id)}/conversations`),
      read(`/api/crm/leads/${encodeURIComponent(lead.id)}/tasks`),
    ])
      .then(([detail, conversations, tasks]) => {
        if (!controller.signal.aborted)
          setData({
            leadId: lead.id,
            messages:
              detail.chatTranscript || detail.lead?.chatTranscript || [],
            conversations,
            tasks,
          });
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [lead.id, lead.attention?.latest?.at, lead.updatedAt, retry]);
  if (error)
    return (
      <div role="alert">
        {crmError(error, lang)}{" "}
        <button
          type="button"
          className="crm-work-link"
          onClick={() => setRetry((v) => v + 1)}
        >
          {t("Retry", "重试")}
        </button>
      </div>
    );
  if (!data || data.leadId !== lead.id)
    return <p role="status">{t("Loading conversations…", "正在加载对话…")}</p>;
  return (
    <CrmConversationTimeline
      key={lead.id}
      lead={lead}
      lang={lang}
      timezone={timezone}
      isLight={isLight}
      messages={data.messages}
      conversations={data.conversations}
      tasks={data.tasks}
      onOpenTask={onOpenTask}
      conversationContext={conversationContext}
    />
  );
}
