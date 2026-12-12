import {useEffect,useRef,useState} from 'react';
import {AdminSingleSelect} from './admin/AdminSingleSelect';
import {AdminDateField} from './admin/AdminDateField';
import {larkDeliveryReason} from '../utils/larkDeliveryDiagnostics';
import {formatCrmEventTime} from '../utils/crmOperatingTime';
import type {CrmLanguage} from '../utils/crmLanguage';
import './sales-operations.css';
export function NotificationIssues({lang,isLight,revision=0}:{lang:CrmLanguage;isLight:boolean;revision?:number}){
 const t=(zh:string,en:string,id:string)=>({zh,en,id})[lang];
 const initial=useRef(new URLSearchParams(typeof window==='undefined'?'':window.location.search)).current;
 const [day,setDay]=useState(()=>initial.get('issueDay')||new Date(Date.now()+7*3600000).toISOString().slice(0,10));
 const [view,setView]=useState(initial.get('issueView')||'failed'),[cursor,setCursor]=useState(initial.get('issueCursor')||''),[trail,setTrail]=useState<string[]>(()=>{if(typeof window==='undefined')return [];const saved=window.history.state?.uperIssuePaging;return saved?.cursor===initial.get('issueCursor')&&Array.isArray(saved.trail)?saved.trail.filter((x:unknown)=>typeof x==='string'&&x.length<=191):[];}),[channel,setChannel]=useState(initial.get('issueChannel')||''),[reason,setReason]=useState(initial.get('issueReason')||'');
 const [data,setData]=useState<any>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false);
 const seq=useRef(0);
 useEffect(()=>{const url=new URL(window.location.href);for(const [key,value] of Object.entries({issueDay:day,issueView:view,issueCursor:cursor,issueChannel:channel,issueReason:reason})){if(value)url.searchParams.set(key,value);else url.searchParams.delete(key);}window.history.replaceState({...window.history.state,uperIssuePaging:{cursor,trail}},'',url);},[day,view,cursor,channel,reason,trail]);

 useEffect(()=>{const request=++seq.current,abort=new AbortController();setLoading(true);
  const params=new URLSearchParams({day,view,cursor,channel,reason});
  fetch('/api/crm/notification-issues?'+params,{signal:abort.signal}).then(async r=>{if(!r.ok)throw Object.assign(Error(String(r.status)),{status:r.status});return r.json();}).then(value=>{if(request===seq.current){setData(value);setError('');}}).catch(e=>{if(!abort.signal.aborted&&request===seq.current){setError(e.message);if(['401','403'].includes(e.message))setData(null);}}).finally(()=>{if(request===seq.current)setLoading(false);});
  return()=>abort.abort();
 },[day,view,cursor,channel,reason,revision]);
 const reset=()=>{setCursor('');setTrail([]);setChannel('');setReason('');};
 const labels:Record<string,string>={failed:t('所选日明确失败','Failures on selected day','Gagal pada hari pilihan'),unknown:t('所有日期结果未知','Unknown outcomes · all dates','Hasil tidak diketahui · semua tanggal'),history:t('历史失败与未知','Failure and unknown history','Riwayat gagal dan tidak diketahui'),rate_limit:t('服务商限流','Provider rate limit','Batas penyedia'),timeout:t('连接超时','Connection timeout','Koneksi habis waktu'),provider_11232:t('服务商拒绝 · 11232','Provider rejection · 11232','Penolakan penyedia · 11232'),delivery_error:t('投递异常，查看原始记录','Delivery issue; open record','Masalah pengiriman; buka catatan')};
 const path=(job:string)=>'/crm?tab=policy&policyTopic=notification-jobs&job='+encodeURIComponent(job);
 return <div className="sales-ops" aria-busy={loading}>
  <p className="sales-ops-note">{t('只读排查，不重试、不补发。配置恢复不会改写历史失败。','Read-only diagnostics. No retry or replay. Configuration recovery never rewrites historical failures.','Diagnosis hanya baca. Tanpa mencoba ulang. Pemulihan konfigurasi tidak mengubah riwayat kegagalan.')}</p>
  <a className="admin-record-entry" href="/crm?tab=leads&customerArea=applications">{t('报名与邮箱排查','Application and email diagnostics','Diagnosis pengajuan dan email')}</a>
  {error&&<p role="alert">{error==='401'||error==='403'?t('登录已失效或没有异常排查权限。','Sign-in expired or troubleshooting access is not granted.','Login kedaluwarsa atau izin penelusuran masalah tidak tersedia.'):t('读取失败；现有数据可能已过时，请刷新。','Read failed; displayed data may be stale. Refresh to retry.','Gagal membaca; data mungkin usang. Segarkan.')}</p>}
  {!data&&!error&&<p role="status">{t('正在读取…','Loading…','Memuat…')}</p>}
  {data&&<>
   <p className="sales-ops-note">{t('查询截至','As of','Hingga')} {formatCrmEventTime(data.asOf)} · {t('运营日','Operating day','Hari operasional')} Asia/Jakarta</p>
   <div className="sales-ops-metrics">
    <div><small>{t('当前配置问题组','Current configuration groups','Grup masalah konfigurasi')}</small><strong>{data.configuration.length}</strong></div>
    <div><small>{labels.failed}</small><strong>{data.failed}</strong></div>
    <div><small>{labels.unknown}</small><strong>{data.unknown}</strong></div>
   </div>
   {!data.businessContext.enabled&&<p className="sales-ops-note">{t('业务实发关闭：这是当前发送模式，不算异常。','Business delivery is off; this is a mode, not a failure.','Pengiriman bisnis nonaktif; ini mode, bukan kegagalan.')}</p>}
   <section><h3>{t('当前配置','Current configuration','Konfigurasi saat ini')}</h3>
    {data.configuration.length?data.configuration.map((r:any)=><div className="sales-ops-row" key={r.channel+r.reason}><strong>{r.channel}</strong><span>{larkDeliveryReason(r.reason,lang)}</span><span>{r.policies.map((p:any)=>p.id).join(' · ')}</span><a href="/crm?tab=policy&policyTopic=notification-rules">{t('核对策略','Review policies','Tinjau kebijakan')}</a></div>):<p>{t('当前未发现配置问题','No current configuration problems','Tidak ada masalah konfigurasi saat ini')}</p>}
   </section>
   <div className="sales-ops-filters">
    <AdminDateField label={t('运营日期','Operating date','Tanggal operasional')} value={day} lang={lang} onChange={v=>{setDay(v);reset();}}/>
    <AdminSingleSelect label={t('记录范围','Record range','Rentang catatan')} value={view} filterBaseline="failed" lang={lang} isLight={isLight} options={['failed','unknown','history'].map(value=>({value,label:labels[value]}))} onChange={v=>{setView(v);reset();}}/>
    {(channel||reason)&&<button type="button" onClick={reset}>{t('清除问题组筛选','Clear group filter','Hapus filter grup')}</button>}
   </div>
   <section><h3>{t('按渠道与原因归并','Grouped by channel and reason','Dikelompokkan menurut kanal dan penyebab')}</h3>
    <div className="sales-ops-table"><table><thead><tr>{[t('渠道／接收目标','Channel / target','Kanal / tujuan'),t('问题','Issue','Masalah'),t('作业数','Jobs','Pekerjaan'),t('累计尝试数','Total attempts','Total percobaan'),t('查看','View','Lihat')].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>
    {data.groups.map((r:any)=><tr key={r.state+r.channel+r.recipient+r.reason}><td>{r.channel} · {r.recipient}</td><td>{r.state==='unknown'?labels.unknown:labels[r.reason]}</td><td>{r.jobs}</td><td>{r.attempts}</td><td><button type="button" onClick={()=>{setCursor('');setTrail([]);setView(r.state==='unknown'?'unknown':'failed');setChannel(r.recipient);setReason(r.reason);}}>{t('查看记录','View records','Lihat catatan')}</button></td></tr>)}</tbody></table></div>
    {!data.groups.length&&<p>{t('所选日没有明确失败，所有日期也没有未知结果。历史记录仍可查询。','No failures on the selected day and no unknown outcomes. History remains searchable.','Tidak ada kegagalan pada hari pilihan atau hasil tidak diketahui. Riwayat tetap tersedia.')}</p>}
   </section>
   <section><h3>{labels[view]} · {data.total}</h3><div className="sales-ops-table"><table><thead><tr>{[t('发送记录','Delivery record','Catatan pengiriman'),t('策略／渠道','Policy / channel','Kebijakan / kanal'),t('状态／原因','State / reason','Status / penyebab'),t('尝试数','Attempts','Percobaan'),t('完成时间','Completed at','Waktu selesai')].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>
    {data.rows.map((r:any)=><tr key={r.id}><td><a href={path(r.id)}>{r.id}</a></td><td>{r.rule_id} · {r.channel}</td><td>{r.state==='unknown'?labels.unknown:labels[r.reason]}{r.historicalHold&&' · '+t('历史保留','Historical hold','Riwayat ditahan')}</td><td>{r.attempts}</td><td>{r.completed_at?formatCrmEventTime(r.completed_at):t('时间未知','Time unknown','Waktu tidak diketahui')}</td></tr>)}</tbody></table></div>
    {!data.rows.length&&<p>{t('没有匹配记录','No matching records','Tidak ada catatan cocok')}</p>}
    <div className="sales-ops-filters"><button type="button" disabled={!trail.length||loading} onClick={()=>{setCursor(trail.at(-1)!);setTrail(v=>v.slice(0,-1));}}>{t('上一页','Previous','Sebelumnya')}</button><button type="button" disabled={!data.next||loading} onClick={()=>{setTrail(v=>[...v,cursor]);setCursor(data.next);}}>{t('下一页','Next','Berikutnya')}</button></div>
   </section>
  </>}
 </div>;
}
