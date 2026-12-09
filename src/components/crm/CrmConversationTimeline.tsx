import {targetUnavailable} from '../../utils/crmNotificationTarget';
import React, { useState, useEffect, useRef } from "react";
import {AdminStatus} from '../AdminStatus';
import {AdminPageAction} from '../admin/AdminPageAction';
import {customerConversationAuthor,customerConversationChannel} from '../../utils/customerConversations';
import {receptionDeliveryLabel} from './ReceptionDiagnostics';
import {WhatsAppInteractiveMessage} from './WhatsAppInteractiveMessage';
import {
  ArrowDown,
  History,
  RefreshCw,
  UserRound,
  LockKeyhole,
  Bot,
  MessageCircle,
  Workflow,
  ArrowUpRight,
} from "lucide-react";
import type { CrmLeadRecord } from "../../types/crmLead";
import { crmId } from "../../utils/crmIndonesian";
import { crmLocale, crmValue, type CrmLanguage } from "../../utils/crmLanguage";
import {
  crmMessageTimestamp,
  crmMessageTimeLabel,
} from "../../utils/crmMessageTime";
import { formatCrmOperatingTime,viewerTimeZone,crmInstant } from "../../utils/crmOperatingTime";

import {
  conversationGroups,
  conversationRole,
  conversationRequestSource,
  type ConversationMessage,
  type ConversationRecord,
  type ConversationTask,
} from "../../utils/crmConversations";
import { AdminSingleSelect } from "../admin/AdminSingleSelect";
import { AdminDisclosure } from "../admin/AdminDisclosure";
import { presentFollowUpTask } from "../../utils/crmTaskPresentation";

export function CrmConversationTimeline({
  lead,
  messages,
  conversations,
  tasks,
  lang,
  timezone,
  isLight,
  onOpenTask,
  conversationContext,
  history,
}: {
  history?: {selectedId:string;onSelect:(id:string)=>void;loading:boolean;hasOlder:boolean;olderBusy:boolean;onLoadOlder:()=>void;onRefresh:()=>void;error?:string};
  lead: CrmLeadRecord;
  messages: ConversationMessage[];
  conversations: ConversationRecord[];
  tasks: ConversationTask[];
  lang: CrmLanguage;
  timezone: string;
  isLight: boolean;
  onOpenTask: (taskId: string, message: ConversationMessage) => void;
  conversationContext?: {
    conversationId?: string;
    messageId?: string;
    requestId?: string;
  };
}) {
  timezone=viewerTimeZone();
  const t = (en: string, zh: string) =>
    lang === "id" ? crmId(en) : lang === "zh" ? zh : en;
  const groups = conversationGroups(messages, conversations);
  const [selected, setSelected] = useState(
    conversationContext?.conversationId || "",
  );
  useEffect(() => {
    if (conversationContext?.conversationId)
      setSelected(conversationContext.conversationId);
  }, [conversationContext]);
  const selectedKey=history?.selectedId??selected;
  const focusedContext=useRef('');
  const activeGroup =
    groups.find((value) => value.id === selectedKey) || (conversationContext?.conversationId?undefined:groups[0]);
  useEffect(() => {
    if (!activeGroup || !conversationContext) return;
    const focusKey=JSON.stringify([activeGroup.id,conversationContext]);
    if(focusedContext.current===focusKey)return;
    const message = activeGroup.messages.find((value) =>
      conversationContext.messageId
        ? value.id === conversationContext.messageId
        : value.role === "user" &&
          value.request_id === conversationContext.requestId,
    );
    if (!message && (conversationContext.messageId||conversationContext.requestId)) return;
    const frame = requestAnimationFrame(() => {
      const node = document.getElementById(message ? "crm-message-" + message.id : "crm-conversation-"+activeGroup.id);
      node?.scrollIntoView({ block: "center" });
      node?.focus({ preventScroll: true });
      if(node)focusedContext.current=focusKey;
    });
    return () => cancelAnimationFrame(frame);
  }, [activeGroup?.id, activeGroup?.messages.length, conversationContext]);
  const group = groups.find((value) => value.id === selectedKey) || (conversationContext?.conversationId?undefined:groups[0]);
  if (!group)
    return (
      <div className="crm-conversation-empty" role="status"><MessageCircle size={24} aria-hidden="true"/><p>{conversationContext?.conversationId?targetUnavailable(lang):t("No conversations recorded", "暂无对话记录")}</p></div>
    );
  const fullTime = (message: ConversationMessage) =>
    crmMessageTimeLabel(message, lang, (value) =>
      formatCrmOperatingTime(value, timezone),
    );
  const day = (message: ConversationMessage) => {
    const timestamp = crmMessageTimestamp(message);
    return timestamp
      ? formatCrmOperatingTime(timestamp, timezone).slice(0, 10)
      : "unknown";
  };
  const dayLabel = (message: ConversationMessage) => {
    const timestamp = crmMessageTimestamp(message);
    return timestamp
      ? new Intl.DateTimeFormat(crmLocale(lang), {
          timeZone: timezone,
          day: "numeric",
          month: "long",
          year: "numeric",
        }).format(crmInstant(timestamp)!)
      : t("Unknown time", "未知时间");
  };
  const latestUser = group.messages
    .filter(
      (message) => message.role === "user" && crmMessageTimestamp(message),
    )
    .reduce<ConversationMessage | undefined>(
      (latest, message) =>
        !latest ||
        Date.parse(crmMessageTimestamp(message)!) >=
          Date.parse(crmMessageTimestamp(latest)!)
          ? message
          : latest,
      undefined,
    );
  const failed = (message: ConversationMessage) =>
    ["failed", "interrupted"].includes(message.status || "");
  const statusLabel = (message: ConversationMessage) =>
    message.status === "failed"
      ? t("Reply failed", "回复失败")
      : message.status === "interrupted"
        ? t("Reply interrupted", "回复已中断")
        : t("Reply pending", "等待回复");
  const roleLabel = (message: ConversationMessage) => customerConversationAuthor(message,lang);
  const stateLabel=(message:ConversationMessage)=>{
    const special:Record<string,[string,string,string]>={legacy:['历史记录','Historical record','Catatan historis'],interrupted:['回复已中断','Reply interrupted','Balasan terputus'],generating:['生成中','Generating','Membuat'],delivery_unknown:['发送结果未知','Delivery unknown','Pengiriman belum pasti'],delivery_failed:['发送失败','Delivery failed','Pengiriman gagal']};
    if(special[message.status??''])return special[message.status!][lang==='zh'?0:lang==='id'?2:1];
    return message.role==='user'&&['saved','completed','received'].includes(message.status??'')?(lang==='zh'?'已接收':lang==='id'?'Diterima':'Received'):receptionDeliveryLabel(message.status==='completed'&&message.actor&&message.actor!=='ai'?'saved':message.status??'',lang);
  };
  const statusTone=(state?:string)=>['failed','interrupted','rejected'].includes(state??'')?'danger':['unknown','delivery_unknown'].includes(state??'')?'warning':['read','delivered','sent'].includes(state??'')?'success':'neutral';
  const eventLabel = (message: ConversationMessage) => {
    switch (message.metadata?.followupAction) {
      case "handoff":
        return t("Advisor contact request recorded", "顾问联系请求已记录");
      case "booking":
        return t("Booking request recorded", "预约请求已记录");
      case "enrollment":
        return t("Enrollment interest recorded", "报名意向已记录");
      default:
        return t("Follow-up request recorded", "跟进请求已记录");
    }
  };
  const renderRequest = (message: ConversationMessage) => {
    const task = tasks.find((value) => value.id === message.metadata?.taskId);
    const view = task && presentFollowUpTask(task, lang, timezone);
    return (
      <>
        <p className="crm-conversation-event-label">
          {eventLabel(message)}
        </p>
        {task && view ? (
          <button
            type="button"
            className="crm-conversation-task-reference"
            onClick={() =>
              onOpenTask(
                task.id,
                conversationRequestSource(message, messages) || message,
              )
            }
          >
            <ArrowUpRight size={15} aria-hidden="true" />
            <span>
              {view.action} · {view.status}
            </span>
          </button>
        ) : message.metadata?.taskId ? (
          <p className="crm-conversation-task-unavailable">
            {t(
              "Linked task unavailable; no deadline or completion can be confirmed.",
              "关联任务暂不可用，无法确认截止时间或完成状态。",
            )}
          </p>
        ) : null}
      </>
    );
  };

  return (
    <div className="crm-customer-conversations" id={"crm-conversation-"+group.id} tabIndex={-1} data-notification-focused={!!conversationContext?.conversationId&&!conversationContext?.messageId||undefined}>
      <header className="crm-conversation-header">
        <div className="crm-conversation-heading">
          <MessageCircle size={18} aria-hidden="true" />
          <div>
            <h3>{group.channel?customerConversationChannel(group,lang):crmValue(group.source, lang)}</h3>
            <p className="crm-work-muted">
              {group.latest
                ? formatCrmOperatingTime(
                    new Date(group.latest).toISOString(),
                    timezone,
                  )
                : t("Unknown time", "未知时间")}
              <span aria-hidden="true"> · </span>
              {history?(lang==='zh'?'已加载 ':lang==='id'?'Dimuat ':'Loaded '):''}{group.messages.length}{" "}
              {t(
                group.messages.length === 1 ? "message" : "messages",
                "条消息",
              )}

            </p>
          </div>
        </div>
        {groups.length > 1 && (
          <AdminSingleSelect
            label={t("Conversation history", "历史对话")}
            displayValue={`${t("Conversation history", "历史对话")} (${groups.length})`}
            value={group.id}
            onChange={history?.onSelect??setSelected}
            lang={lang}
            isLight={isLight}
            options={groups.map((value) => ({
              value: value.id,
              label: `${value.channel?customerConversationChannel(value,lang):crmValue(value.source, lang)} · ${value.latest ? formatCrmOperatingTime(new Date(value.latest).toISOString(), timezone) : t("Unknown time", "未知时间")}`,
            }))}
          />
        )}
        {latestUser && (
          <button
            type="button"
            className="crm-conversation-jump"
            onClick={() => {
              const target = document.getElementById(
                "crm-message-" + latestUser.id,
              );
              target?.scrollIntoView({ block: "center" });
              target?.focus({ preventScroll: true });
            }}
          >
            <ArrowDown size={15} aria-hidden="true" />
            {t("Latest customer message", "最新客户消息")}
          </button>
        )}
        {history&&<><AdminPageAction icon={ArrowUpRight} label={lang==='zh'?'打开客户会话':lang==='id'?'Buka percakapan pelanggan':'Open conversation'} href={'/crm?tab=whatsapp&thread='+encodeURIComponent(group.id)}/><AdminPageAction icon={RefreshCw} label={lang==='zh'?'刷新':lang==='id'?'Muat ulang':'Refresh'} iconOnly loading={history.loading} onClick={history.onRefresh}/></>}
      </header>
      {history?.error&&<div role="alert">{history.error} <AdminPageAction icon={RefreshCw} label={lang==='zh'?'重试':lang==='id'?'Coba lagi':'Retry'} onClick={history.onRefresh}/></div>}
      {history?.loading&&<p className="crm-work-muted" role="status">{lang==='zh'?'正在更新消息…':lang==='id'?'Memperbarui pesan…':'Updating messages…'}</p>}
      {history?.hasOlder&&<div className="crm-conversation-history-action"><AdminPageAction icon={History} label={lang==='zh'?'加载更早消息':lang==='id'?'Muat pesan sebelumnya':'Load earlier messages'} loading={history.olderBusy} disabled={history.loading} onClick={history.onLoadOlder}/></div>}
      {!group.messages.length&&!history?.loading&&!history?.error&&<p className="crm-work-muted">{lang==='zh'?'此会话暂无消息记录。':lang==='id'?'Belum ada pesan dalam percakapan ini.':'No messages recorded in this conversation.'}</p>}
      {!history?.loading&&conversationContext?.messageId&&!group.messages.some(m=>m.id===conversationContext.messageId)&&<p role="status">{targetUnavailable(lang)}</p>}
      <ol
        className="crm-conversation-stream"
        aria-label={t("Message history", "消息记录")}
      >
        {group.messages.map((message, index) => {
          const role = conversationRole(message),
            timestamp = crmMessageTimestamp(message);
          const Icon =
            message.metadata?.internalNote?LockKeyhole:role === "assistant"
              ? message.actor&&message.actor!=='ai'?UserRound:Bot
              : role === "system"
                ? Workflow
                : MessageCircle;
          return (
            <React.Fragment key={(message.direction||role)+':'+(message.id || index)}>
              {(index === 0 ||
                day(message) !== day(group.messages[index - 1])) && (
                <li className="crm-conversation-date">
                  <span>{dayLabel(message)}</span>
                </li>
              )}
              <li className="crm-conversation-item" data-role={role}>
                <article
                  data-notification-focused={conversationContext?.messageId===message.id||undefined}
                  id={"crm-message-" + message.id}
                  tabIndex={-1}
                  className="crm-conversation-message"
                  data-role={role}
                  data-internal={message.metadata?.internalNote||undefined}
                  aria-label={`${roleLabel(message)} · ${fullTime(message)}`}
                >
                  <div className="crm-conversation-meta">
                    <span className="crm-conversation-role">
                      <Icon size={14} aria-hidden="true" />
                      {roleLabel(message)}
                    </span>
                    {message.metadata?.internalNote&&<AdminStatus tone="warning" showDot={false}>{lang==='zh'?'内部备注':lang==='id'?'Catatan internal':'Internal note'}</AdminStatus>}
                    {message.channel&&<span className="crm-conversation-channel">{customerConversationChannel({channel:message.channel,source:message.source??''},lang)}</span>}
                    {message.status&&<span className="crm-conversation-message-state" data-state={message.status}><AdminStatus tone={statusTone(message.status)} showDot={false}>{stateLabel(message)}</AdminStatus></span>}
                    <time
                      dateTime={timestamp || undefined}
                      title={fullTime(message)}
                      aria-label={fullTime(message)}
                    >
                      {timestamp
                        ? formatCrmOperatingTime(timestamp, timezone).slice(
                            11,
                            19,
                          )
                        : t("Unknown time", "未知时间")}
                    </time>
                  </div>
                  {role === "system" && message.metadata?.followupAction ? (
                    renderRequest(message)
                  ) : message.content ? (
                    <p className="crm-conversation-original">
                      {message.content}
                    </p>
                  ) : null}
                  {message.kind&&['image','audio','video','document','sticker','unsupported'].includes(message.kind)&&<p className="crm-work-muted">{lang==='zh'?'附件':lang==='id'?'Lampiran':'Attachment'} · {message.metadata?.media?.filename||message.kind}{message.metadata?.media?.mime?' · '+message.metadata.media.mime:''}</p>}
                  {message.direction==='out'&&message.kind==='interactive'&&<WhatsAppInteractiveMessage value={message.metadata?.interactive}/>}
                  {message.kind==='reaction'&&message.metadata?.reaction?.emoji&&<p>{message.metadata.reaction.emoji}</p>}
                  {!message.channel&&["failed", "interrupted", "pending", "generating"].includes(
                    message.status || "",
                  ) && (
                    <div
                      className="crm-conversation-reply-status"
                      data-tone={
                        message.status === "failed"
                          ? "failure"
                          : message.status === "interrupted"
                            ? "review"
                            : "normal"
                      }
                      role={failed(message) ? "status" : undefined}
                    >
                      {statusLabel(message)}
                    </div>
                  )}
                </article>
              </li>
            </React.Fragment>
          );
        })}
      </ol>

      {group.messages.some(
        (message) => message.metadata?.followupAction && message.content,
      ) && (
        <AdminDisclosure
          className="crm-conversation-receipt"
          heading={t("Original request confirmations", "请求确认原文")}
        >
          <p className="crm-work-muted">
            {t(
              "This acknowledgement records receipt of the request; it does not confirm a response to the customer.",
              "此处保留当时的请求确认原文，不代表已回应客户。",
            )}
          </p>
          <ol className="crm-conversation-confirmation-history">
            {group.messages
              .filter(
                (message) =>
                  message.metadata?.followupAction && message.content,
              )
              .map((message) => (
                <li key={message.id}>
                  <p className="crm-work-muted">
                    {fullTime(message)} · {eventLabel(message)}
                  </p>
                  <p className="crm-conversation-original">{message.content}</p>
                </li>
              ))}
          </ol>
        </AdminDisclosure>
      )}

      <AdminDisclosure
        className="crm-conversation-reference"
        heading={t("Conversation details", "会话详情")}
      >
        <dl className="crm-customer-facts">
          <dt>{t("Conversation reference", "会话标识")}</dt>
          <dd>
            <code>{group.id}</code>
          </dd>

        </dl>
      </AdminDisclosure>
    </div>
  );
}
