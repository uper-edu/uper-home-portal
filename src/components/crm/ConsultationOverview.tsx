import './consultation-overview.css';
import {useEffect,useState} from 'react';
import {ArrowRight,ArrowUpRight} from 'lucide-react';
import {AdminSingleSelect} from '../admin/AdminSingleSelect';
import {dashboardConsultationMonitor} from '../../utils/crmOperationsDashboard';
import {monitorMaxDateDays,type MonitorChannel} from '../../utils/consultationMonitor';
import type {CrmLanguage} from '../../utils/crmLanguage';

type Channel=MonitorChannel|'all';
type CountKey='anonymous'|'customers'|'noRoute'|'followup';

/** Summary and links use the same conversation channel selection. */
export function ConsultationOverview({lang,isLight=true,from='',to='',channel='all',onChannel,level='',format='',revision=0}:{
  lang:CrmLanguage;isLight?:boolean;from?:string;to?:string;channel?:Channel;
  onChannel?:(value:MonitorChannel|undefined)=>void;level?:string;format?:string;revision?:number;
}){
  const t=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
  const [result,setResult]=useState<{key:string;counts?:Partial<Record<CountKey,number>>}>();
  const channelValue=channel==='all'?'':channel;
  const query=new URLSearchParams({from,to,level,format,channel:channelValue}).toString();
  const current=result?.key===query?result:undefined;
  const monitor=from&&to?dashboardConsultationMonitor(from,to,lang,channel):undefined;
  useEffect(()=>{
    const abort=new AbortController();
    void fetch('/api/crm/reception/consultation-summary?'+query,{cache:'no-store',signal:abort.signal})
      .then(async response=>{
        if(!response.ok)throw Error('unavailable');
        const {counts}=await response.json();
        if(!abort.signal.aborted)setResult({key:query,counts});
      })
      .catch(()=>{if(!abort.signal.aborted)setResult({key:query});});
    return ()=>abort.abort();
  },[query,revision]);
  const metrics=[
    ['anonymous','qualified_anonymous',t('匿名有效咨询单元','Anonymous valid enquiries','Unit konsultasi valid anonim')],
    ['customers','qualified_linked',t('已关联客户','Linked customers','Pelanggan tertaut')],
    ['noRoute','no_route',t('尚无站外联系方式','No offsite contact','Belum ada kontak luar situs')],
    ['followup','requested_followup',t('按请求跟进','Follow up as requested','Tindak lanjut sesuai permintaan')],
  ] as const;
  return <section className="consultation-overview" aria-label={t('咨询留存','Enquiry retention','Penyimpanan konsultasi')}>
    <header>
      <strong>{t('咨询留存','Enquiry retention','Penyimpanan konsultasi')}</strong>
      <small>{from&&to?from+' – '+to+' · WIB':t('全部可访问咨询','All accessible enquiries','Semua konsultasi yang dapat diakses')}</small>
      {monitor&&onChannel&&<div className="consultation-overview-actions">
        <AdminSingleSelect label={t('咨询渠道','Enquiry channel','Kanal konsultasi')} lang={lang} isLight={isLight}
          value={channel} activeFilter={channel!=='all'}
          options={[
            {value:'all',label:t('所有渠道','All channels','Semua kanal')},
            {value:'web',label:t('官网 Chat','Website Chat','Chat situs')},
            {value:'whatsapp',label:'WhatsApp'},
          ]}
          onChange={value=>onChannel(value==='web'||value==='whatsapp'?value:undefined)}/>
        <a className="ops-dash-link" href={monitor.href}>
          {t('查看咨询运营监控','View consultation monitoring','Lihat pemantauan konsultasi')}<ArrowRight size={14} aria-hidden="true"/>
        </a>
      </div>}
    </header>
    {current&&!current.counts
      ? <p role="status">{t('暂时无法读取咨询统计','Enquiry totals are unavailable','Statistik konsultasi belum tersedia')}</p>
      : <div className="consultation-overview-metrics" aria-busy={!current}>
        {metrics.map(([key,filter,label])=><a key={key} href={'/crm?'+new URLSearchParams({
          tab:'whatsapp',conversationFilter:filter,conversationChannel:channelValue,
          consultationFrom:from,consultationTo:to,consultationLevel:level,consultationFormat:format,
        })}><span>{label}</span><strong>{current?.counts?.[key]??'—'}</strong><ArrowUpRight size={14} aria-hidden="true"/></a>)}
      </div>}
    <small>{t('匿名单元不等于独立人数；留有联系方式不等于已验证或已许可营销。','Anonymous units are not unique people; contact details do not prove identity or marketing permission.','Unit anonim bukan jumlah orang unik; kontak tidak membuktikan identitas atau izin pemasaran.')}</small>
    {monitor?.limited&&<div><small>{t(
      `监控最多查看 ${monitorMaxDateDays} 天，将打开所选时段的最后 ${monitorMaxDateDays} 天。`,
      `Monitoring opens the last ${monitorMaxDateDays} days of the selected period.`,
      `Pemantauan membuka ${monitorMaxDateDays} hari terakhir dari periode yang dipilih.`,
    )}</small></div>}
  </section>;
}
