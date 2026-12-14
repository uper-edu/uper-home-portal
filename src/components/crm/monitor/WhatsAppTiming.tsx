import {useState,type ReactNode} from 'react';
import {ArrowUpRight} from 'lucide-react';
import {AdminMetricHelp} from '../../admin/AdminMetricHelp';
import {AdminSingleSelect} from '../../admin/AdminSingleSelect';
import type {CrmLanguage} from '../../../utils/crmLanguage';
import type {MonitorMetric,MonitorMetricId} from '../../../utils/consultationMonitor';
import {inboundCritical,inboundWarning,timeStages,type ReplyTiming,type TimeStage} from '../../../utils/whatsappTiming';
import {word,type Words} from './monitorText';

const stages:Record<TimeStage,[Words,Words]>={
  total:[['来信 → 确认送达','Inbound → delivery','Masuk → sampai'],['从客户首条消息到 Meta 记录送达。例如 10 秒后送达、1 分钟后才收到回执，仍计 10 秒。','From first message to Meta delivery. A receipt arriving one minute later for delivery at 10 s still counts as 10 s.','Dari pesan pertama hingga sampai menurut Meta. Jika bukti terlambat semenit untuk pengiriman 10 dtk, tetap 10 dtk.']],
  reply:[['来信 → AI 生成完成','Inbound → AI ready','Masuk → AI siap'],['含抵达前的时间。例如 12 秒才收到，再用 5 秒生成，共 17 秒。','Includes arrival delay. A 12 s delay and 5 s to generate means 17 s.','Termasuk waktu masuk. Jika terlambat 12 dtk lalu AI perlu 5 dtk, total 17 dtk.']],
  processing:[['系统收到 → AI 生成完成','Webhook → AI ready','Webhook → AI siap'],['含入库、排队、前置核对和生成。例如来信抵达前等了 42 秒，收到后 6 秒生成，这里只计 6 秒。','Includes storage, queue, checks and generation. With 42 s before arrival and 6 s after, this counts 6 s.','Termasuk simpan, antre, cek dan pembuatan. Jika 42 dtk sebelum tiba dan 6 dtk setelahnya, hanya 6 dtk dihitung.']],
  arrival:[['来信 → 系统收到','Inbound → webhook','Masuk → webhook'],['例如消息发出 30 秒后才到达接收接口，需排查上游、网络或重试。此时 AI 尚未开始。','If the webhook arrives after 30 s, check upstream, network and retries. AI has not started.','Jika webhook tiba setelah 30 dtk, cek jaringan dan percobaan ulang. AI belum mulai.']],
  beforeAi:[['系统收到 → AI 开始','Webhook → AI start','Webhook → AI mulai'],['包括入库、排队和前置核对。例如排队 2 秒、核对 1 秒，这段至少 3 秒。','Includes persistence, queue and checks. A 2 s queue and 1 s check take at least 3 s.','Termasuk simpan, antre dan pemeriksaan. Antre 2 dtk dan cek 1 dtk berarti minimal 3 dtk.']],
  generation:[['AI 生成回复','AI generation','Proses AI'],['从准备咨询上下文到拿到回复。若调用备用模型，两次尝试的时间都算。','From context preparation to a reply. A fallback includes both attempts.','Dari persiapan konteks hingga jawaban. Model cadangan mencakup kedua percobaan.']],
  prepare:[['生成完成 → 进入发送队列','AI ready → queued','AI siap → antre'],['例如生成后再核对联系许可，耗时计入这一段。','Includes checks after generation, such as contact permission.','Termasuk pemeriksaan setelah AI, misalnya izin kontak.']],
  dispatch:[['进入队列 → 请求 Meta','Queued → Meta request','Antre → permintaan Meta'],['到最后一次发送请求开始。例如重试前等候 1 分钟也会计入。','Until the last request starts. Includes a one-minute retry wait, for example.','Hingga permintaan terakhir dimulai. Termasuk misalnya waktu tunggu coba ulang satu menit.']],
  request:[['Meta 请求耗时','Meta request','Permintaan Meta'],['最后一次请求的往返耗时。例如平台在 0.4 秒后接受请求，客户可能仍未收到。','Last API round trip. Acceptance in 0.4 s can still await delivery.','Durasi permintaan terakhir. Diterima platform dalam 0,4 dtk bisa masih menunggu sampai.']],
  delivery:[['请求 Meta → 确认送达','Meta request → delivery','Permintaan Meta → sampai'],['从请求开始计算，和请求耗时重叠。例如请求耗时 1 秒、3 秒送达，此处计 3 秒。','Overlaps request time. A 1 s request with delivery after 3 s counts as 3 s.','Termasuk waktu permintaan. Permintaan 1 dtk dengan pengiriman 3 dtk dihitung 3 dtk.']],
};
const statuses:Record<ReplyTiming['status'],Words>={
  delivered:['已确认送达','Delivered','Sudah sampai'],readOnly:['已读，缺少送达时刻','Read, no delivery timestamp','Dibaca, waktu sampai tidak tersedia'],
  noTimestamp:['送达时间不可核对','Delivery time unavailable','Waktu sampai tidak dapat diperiksa'],
  waiting:['已提交，等待送达回执','Submitted, awaiting receipt','Terkirim, menunggu bukti'],
  unknown:['发送结果未确认','Send result unconfirmed','Hasil kirim belum pasti'],failed:['发送失败或已取消','Failed or cancelled','Gagal atau dibatalkan'],
  pending:['等待发送','Awaiting dispatch','Menunggu dikirim'],other:['由人工或系统回复','Staff or service reply','Balasan petugas atau sistem'],
  missing:['未关联到回复','No linked reply','Belum ada balasan terkait']
};
const fmt=(s:number)=>s===0?'0':s<.01?'<0.01':String(Number(s.toFixed(2)));
export const arrivalTone=(s?:number)=>s==null||s<inboundWarning?undefined:s>=inboundCritical?'danger':'warning';
export const replyStatus=(lang:CrmLanguage,timing:ReplyTiming)=>word(lang,statuses[timing.status]);

export function TimingEvidence({lang,timing}:{lang:CrmLanguage;timing:ReplyTiming}){
  return <dl className="wa-timing-evidence">{timeStages.map(key=>{
    const seconds=timing.seconds[key];
    if(seconds==null)return null;
    return <div key={key} data-tone={key==='arrival'?arrivalTone(seconds):undefined}>
      <dt>{word(lang,stages[key][0])}</dt><dd>{fmt(seconds)} s</dd></div>;
  })}</dl>;
}

export function WhatsAppTiming({items,lang,light,name,open}:{
  items:MonitorMetric[];lang:CrmLanguage;light:boolean;name:(m:MonitorMetric,place:string)=>ReactNode;open:(id:MonitorMetricId)=>void;
}){
  const t=(...w:Words)=>word(lang,w);
  const [filter,setFilter]=useState('wa_first'),[help,setHelp]=useState<TimeStage>();
  const metric=items.find(m=>m.id===filter);
  if(!metric)return null;
  const rows=metric.timings??[];
  return <section className="monitor-chart wa-timing">
    <div className="monitor-chart-heading">
      <h3>{t('WhatsApp 首次回复耗时','WhatsApp first reply time','Waktu balasan pertama WhatsApp')}</h3>
      <AdminSingleSelect label={t('首次来信来源','First message source','Sumber pesan pertama')} lang={lang} isLight={light}
        value={filter} activeFilter={filter!=='wa_first'} onChange={setFilter} options={[
          {value:'wa_first',label:t('全部来源','All sources','Semua sumber')},
          {value:'wa_ad_first',label:t('Meta 广告直达','Direct Meta ads','Iklan Meta langsung')}]}/>
      {name(metric,'timing')}<strong>{metric.value}</strong>
      {!!metric.value&&<button type="button" className="monitor-inline" onClick={()=>open(filter as MonitorMetricId)}>{t('逐条核对','Inspect messages','Periksa pesan')}<ArrowUpRight size={14}/></button>}
    </div>
    {!!metric.value&&!rows.length&&<p className="monitor-notice">{t('当前会话缺少可计算的时间记录，请逐条核对。','No measured stages. Inspect message details.','Waktu belum tercatat. Periksa rincian pesan.')}</p>}
    {rows.length>0&&<div className="monitor-table-wrap"><table><thead><tr>
      <th>{t('阶段（秒）','Stage (s)','Tahap (dtk)')}</th><th>{t('样本','Samples','Sampel')}</th><th>{t('平均','Mean','Rata-rata')}</th>
      <th>{t('中位数','Median','Median')}</th><th>{t('最短','Min','Min')}</th><th>{t('最长','Max','Maks')}</th><th>P95</th></tr></thead>
      <tbody>{rows.map(row=>{
        const [label,description]=stages[row.stage];
        return <tr key={row.stage} className={['total','reply','processing'].includes(row.stage)?'wa-total':undefined}>
          <th scope="row"><span className="monitor-metric-name">{word(lang,label)}
            <AdminMetricHelp label={t('解读指标','Explain metric','Jelaskan metrik')+' · '+word(lang,label)} title={word(lang,label)}
              open={help===row.stage} onOpen={on=>setHelp(on?row.stage:undefined)} closeLabel={t('关闭','Close','Tutup')}>
              <p>{word(lang,description)}</p>
              <p>{t('P95 表示按耗时从短到长排列，至少 95% 的样本在此时间内完成。','At least 95% of samples finish within P95.','Setidaknya 95% sampel selesai dalam waktu P95.')}</p>
            </AdminMetricHelp></span></th>
          <td>{row.n}</td>{(['mean','median','min','max','p95'] as const).map(k=><td key={k} data-tone={row.stage==='arrival'?arrivalTone(row[k]):undefined}>{fmt(row[k])}</td>)}
        </tr>;
      })}</tbody></table></div>}
    <p className="monitor-muted">{!metric.value?t('所选范围内没有首次来信。','No first messages in scope.','Tidak ada pesan pertama dalam periode ini.'):
      t('各阶段只统计时间可核对的记录。仅有已读或仍在等回执的消息不计送达耗时。部分阶段重叠，请勿相加。','Each stage needs both timestamps. Read-only and pending receipts are excluded from delivery times. Overlapping stages cannot be added.','Setiap tahap perlu kedua waktu. Bukti baca saja dan yang masih menunggu tidak dihitung untuk waktu sampai. Tahap tumpang tindih tidak dijumlahkan.')}</p>
  </section>;
}
