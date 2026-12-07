import {ExternalLink} from 'lucide-react';
import {AdminDisclosure} from '../admin/AdminDisclosure';
import {CrmCustomerEnrollmentProgress} from './CrmEnrollmentProgress';
import {listLearningNeeds} from '../../utils/crmLeadPresentation';
import {crmValue,type CrmLanguage} from '../../utils/crmLanguage';
import {receptionNeedsAttention,type ReceptionHelp} from '../../utils/reception';
import type {EnrollmentBusinessProgress} from '../../utils/crmEnrollmentProgress';

/** Read-only facts. Empty fields never stand in for a customer's next action. */
export function ReceptionCustomerContext({thread,customerId,progress,lang,sourceLabel}:{
 thread:any;customerId?:string|null;progress?:EnrollmentBusinessProgress|null;lang:CrmLanguage;sourceLabel:string;
}){
 const t=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
 const profile=thread.profile??{},help:ReceptionHelp|undefined=thread.help;
 const contact=[
  {label:t('邮箱','Email','Email'),value:profile.email},
  {label:t('电话','Phone','Telepon'),value:profile.whatsapp},
 ].filter(row=>typeof row.value==='string'&&row.value.trim());
 const needs=listLearningNeeds(profile,lang);
 const level=typeof profile.targetHskLevel==='string'&&profile.targetHskLevel.trim();
 const hasProgress=!!progress&&(progress.recordCount>0||progress.opportunityCount>0);
 const source=thread.source?.first??thread.source;
 const hasSource=source&&typeof source==='object'&&Object.keys(source).length>0;
 const customerLink=customerId?'/crm?'+new URLSearchParams({tab:'leads',lead:customerId}):undefined;
 return <>
  {receptionNeedsAttention(help)&&<section className="reception-context-section reception-context-attention" aria-label={t('当前求助','Current help request','Bantuan saat ini')}>
   <h3>{t('当前求助','Current help request','Bantuan saat ini')}</h3><p>{help!.reason}</p>
   <small>{help!.owner?t('查看对话中的回复和处理状态。','Check the replies and handling status in this conversation.','Periksa balasan dan status penanganan percakapan ini.'):t('在对话顶部接手后回复客户。','Take over at the top of the conversation to reply.','Ambil percakapan di bagian atas untuk membalas.')}</small>
  </section>}
  {profile.identityLifecycle==='pending'&&<section className="reception-context-section"><h3>{t('身份待核对','Identity needs review','Identitas perlu diperiksa')}</h3><p>{t('可以继续咨询；查看历史资料或关联报名之前，先核对身份。','Continue the conversation; review identity before accessing past records or linking enrolments.','Percakapan dapat dilanjutkan; periksa identitas sebelum membuka riwayat atau menautkan pendaftaran.')}</p></section>}
  {contact.length>0&&<section className="reception-context-section"><h3>{t('联系方式','Contact details','Kontak')}</h3><dl>{contact.map(row=><div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl></section>}
  {(level||needs.length>0)&&<section className="reception-context-section"><h3>{t('课程意向','Learning needs','Kebutuhan belajar')}</h3><dl>{level&&<div><dt>{t('目标级别','Target level','Target level')}</dt><dd>{crmValue(level,lang)}</dd></div>}{needs.map(row=><div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl></section>}
  {hasProgress&&<section className="reception-context-section"><h3>{t('报名进展','Enrolment progress','Progres pendaftaran')}</h3><CrmCustomerEnrollmentProgress progress={progress!} customerId={customerId!} lang={lang}/></section>}
  {customerLink&&<section className="reception-context-section">
   {profile.owner&&<dl><div><dt>{t('客户负责人','Customer owner','Pemilik pelanggan')}</dt><dd>{profile.owner}</dd></div></dl>}
   <a href={customerLink} target="_blank" rel="noopener noreferrer">{t('打开客户档案','Open customer record','Buka profil pelanggan')} <ExternalLink size={14}/></a>
  </section>}
  {!contact.length&&!needs.length&&!level&&!hasProgress&&<p className="reception-context-hint">{t('继续了解课程需求，并在合适时确认联系方式。','Clarify the learning needs and confirm contact details when appropriate.','Pahami kebutuhan belajar dan konfirmasikan kontak pada saat yang tepat.')}</p>}
  {hasSource&&<section className="reception-context-section"><h3>{t('进入来源','Entry source','Sumber masuk')}</h3><p>{sourceLabel}</p><AdminDisclosure heading={t('查看来源依据','View source evidence','Lihat bukti sumber')} density="compact"><pre>{JSON.stringify(thread.source,null,2)}</pre></AdminDisclosure></section>}
  {thread.channel==='whatsapp'&&<a href={'/crm?tab=whatsapp&legacy=1&conversation='+encodeURIComponent(thread.id)} target="_blank" rel="noopener noreferrer">{t('WhatsApp模板与许可','WhatsApp templates and permissions','Templat dan izin WhatsApp')} <ExternalLink size={14}/></a>}
 </>;
}
