import {useEffect,useRef,useState} from 'react';
import type {CrmLanguage} from '../utils/crmLanguage';
import {metaAdLink,metaEventStates,type MetaSettings} from '../utils/metaConversions';
import {AdminForm,AdminField,AdminRequiredNote} from './AdminForm';
import {AdminFormSection,AdminFormGrid,AdminFormActions,AdminFormFeedback,AdminStaticField} from './AdminFormLayout';
import {AdminSingleSelect} from './admin/AdminSingleSelect';
import {AdminListTable,AdminListState} from './admin/AdminList';
import {AdminStatus} from './AdminStatus';
import {formatCrmEventTime} from '../utils/crmOperatingTime';
import {IntegrationCredentialControl} from './IntegrationCredentials';
import {metaDiagnosticLabel} from '../utils/metaDiagnosticLabels';

const endpoint='/api/admin/integration-credentials/meta-conversions';
const pendingKey='uper-meta-settings-pending';
type State={actorId:string;environment:string;settings:MetaSettings;counts:{state:string;count:number}[];events:any[];sources:any[]};
type Operation={id:string;settings:MetaSettings;actorId:string;environment:string};
async function api(path=endpoint,body?:object){
  const response=await fetch(path,{cache:'no-store',method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:undefined,...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
  const data=await response.json();if(!response.ok)throw Object.assign(Error(data.error),{status:response.status});return data;
}
export function MetaConversionsPanel({lang,isLight,onDraftChange,onBusyChange}:{lang:CrmLanguage;isLight:boolean;onDraftChange:(dirty:boolean)=>void;onBusyChange:(busy:boolean)=>void}){
  const t=(en:string,id:string,zh:string)=>lang==='zh'?zh:lang==='id'?id:en;
  const [data,setData]=useState<State>(),[draft,setDraft]=useState<MetaSettings>(),[loading,setLoading]=useState(true),[failure,setFailure]=useState<'denied'|'error'>();
  const [feedback,setFeedback]=useState<'saved'|'error'|'unknown'>(),[error,setError]=useState(''),[busy,setBusy]=useState(false),[credentialDirty,setCredentialDirty]=useState(false),[credentialBusy,setCredentialBusy]=useState(false);
  const pending=useRef<Operation|null>(null);
  const retain=(operation:Operation|null)=>{pending.current=operation;try{if(operation)sessionStorage.setItem(pendingKey,JSON.stringify(operation));else sessionStorage.removeItem(pendingKey);}catch{/* the in-memory receipt is still usable */}};
  const dirty=!!data&&!!draft&&JSON.stringify(data.settings)!==JSON.stringify(draft);
  const stateLabels:Record<string,string>={
    suppressed:t('Not eligible','Tidak memenuhi syarat','未满足条件'),pending:t('Pending','Menunggu','待发送'),sending:t('Sending','Mengirim','发送中'),accepted:t('API accepted','Diterima API','API 已接受'),simulated:t('Simulated','Disimulasikan','已模拟'),
    rejected:t('Rejected','Ditolak','已拒绝'),failed:t('Failed','Gagal','失败'),unknown:t('Outcome unknown','Hasil belum pasti','结果未知'),cancelled:t('Cancelled','Dibatalkan','已取消'),expired:t('Expired','Kedaluwarsa','已过期'),
  };
  async function load(){
    setLoading(true);setFailure(undefined);
    try{
      const next:State=await api();setData(next);setDraft(previous=>previous??next.settings);
      let stored=pending.current;
      if(!stored){try{stored=JSON.parse(sessionStorage.getItem(pendingKey)||'null');}catch{/* no retained request */}}
      if(stored&&stored.actorId===next.actorId&&stored.environment===next.environment){
        retain(stored);
        const result=await api(endpoint+'/result?id='+encodeURIComponent(stored.id));
        if(result.saved){setDraft(next.settings);setFeedback('saved');retain(null);}
        else {setDraft(stored.settings);setFeedback('unknown');}
      }else retain(null);
    }catch(e:any){setFailure(e.status===401||e.status===403?'denied':'error');if(e.status===401||e.status===403){setData(undefined);setDraft(undefined);}}finally{setLoading(false);}
  }
  useEffect(()=>{void load();},[]);
  useEffect(()=>{onDraftChange(dirty||credentialDirty||!!pending.current);return ()=>onDraftChange(false);},[dirty,credentialDirty,feedback]);
  useEffect(()=>{onBusyChange(busy||credentialBusy);return ()=>onBusyChange(false);},[busy,credentialBusy]);
  async function save(retry=false){
    if(!draft||!data||busy||pending.current&&!retry)return;
    const operation=retry?pending.current:{id:crypto.randomUUID(),settings:draft,actorId:data.actorId,environment:data.environment};
    if(!operation)return;retain(operation);
    setBusy(true);setFeedback(undefined);setError('');
    try{
      const result=await api(endpoint,{settings:operation.settings,requestId:operation.id});
      setData(old=>old?{...old,settings:result.settings}:old);setDraft(result.settings);retain(null);setFeedback('saved');
    }catch(e:any){
      if(e.status&&e.status<500){retain(null);setFeedback('error');setError(e.message);}
      else setFeedback('unknown');
    }finally{setBusy(false);}
  }
  async function refreshDraftRevision(){
    if(busy||pending.current)return;setBusy(true);
    try{const next:State=await api();setData(next);setDraft(previous=>previous?{...next.settings,enabled:previous.enabled,pixelEnabled:previous.pixelEnabled,mode:previous.mode,datasetId:previous.datasetId,testEventCode:previous.testEventCode}:next.settings);setError('');setFeedback(undefined);}
    catch{setFeedback('error');setError('refresh_failed');}finally{setBusy(false);}
  }
  const diagnostics=t('Delivery diagnostics','Diagnostik pengiriman','投递诊断');
  return <>
    <AdminFormSection title={t('Website conversions','Konversi situs web','网站转化')} variant="card" actions={<button className="admin-list-control" type="button" disabled={busy||loading} onClick={()=>void load()}>{t('Refresh / check result','Segarkan / periksa hasil','刷新／核对结果')}</button>}
      description={t('Separate from ad-report access. API acceptance does not establish matching or ad attribution.','Terpisah dari akses laporan iklan. Penerimaan API bukan bukti pencocokan atau atribusi.','与广告报表读取分开。API 接受不代表已匹配，更不代表广告归因成功。')}>
      {failure&&<AdminListState lang={lang} state={failure} onRetry={load}/>}
      {!data&&!failure&&<AdminListState lang={lang} state="loading"/>}
      {data&&draft&&<AdminForm lang={lang} onSubmit={e=>{e.preventDefault();void save();}}>
        <AdminRequiredNote lang={lang}/>
        <AdminFormGrid>
          <AdminStaticField label={t('Environment','Lingkungan','环境')} value={data.environment}/>
          <AdminField>{t('Browser Pixel','Pixel browser','浏览器 Pixel')}<AdminSingleSelect lang={lang} isLight={isLight} label={t('Browser Pixel','Pixel browser','浏览器 Pixel')} value={draft.pixelEnabled?'on':'off'} disabled={busy||!!pending.current} options={[
            {value:'off',label:t('Off','Nonaktif','关闭')},{value:'on',label:t('On, after visitor consent','Aktif setelah izin pengunjung','开启，仅在访客同意后')}]} onChange={value=>setDraft({...draft,pixelEnabled:value==='on'})}/></AdminField>
          <AdminField>{t('Server CAPI delivery','Pengiriman CAPI server','服务端 CAPI 回传')}<AdminSingleSelect lang={lang} isLight={isLight} label={t('Server CAPI delivery','Pengiriman CAPI server','服务端 CAPI 回传')} value={draft.enabled?'on':'off'} disabled={busy||!!pending.current} options={[
            {value:'off',label:t('Off','Nonaktif','关闭')},{value:'on',label:t('On','Aktif','开启')}]} onChange={value=>setDraft({...draft,enabled:value==='on'})}/></AdminField>
          <AdminField>{t('CAPI mode','Mode CAPI','CAPI 发送模式')}<AdminSingleSelect lang={lang} isLight={isLight} label={t('CAPI mode','Mode CAPI','CAPI 发送模式')} value={draft.mode} disabled={busy||!!pending.current} options={[
            {value:'simulation',label:t('Simulation — no Meta requests','Simulasi — tanpa permintaan Meta','模拟，不向 Meta 发送')},
            {value:'test_events',label:t('Meta test events','Peristiwa uji Meta','Meta 测试事件')},
            {value:'live',label:t('Production delivery','Pengiriman produksi','生产实发'),disabled:data.environment!=='prod',description:t('Production only','Khusus produksi','仅生产环境可用')}]} onChange={value=>setDraft({...draft,mode:value as MetaSettings['mode']})}/></AdminField>
          <AdminField required={!!draft.pixelEnabled||draft.enabled&&draft.mode!=='simulation'}>{t('Website Dataset / Pixel ID','ID Dataset / Pixel situs','网站 Dataset／Pixel ID')}
            <input className="admin-text-input" value={draft.datasetId} inputMode="numeric" disabled={busy||!!pending.current} onChange={e=>setDraft({...draft,datasetId:e.target.value})}/></AdminField>
          <AdminField required={draft.enabled&&draft.mode==='test_events'}>{t('Test event code','Kode peristiwa uji','测试事件代码')}
            <input className="admin-text-input" value={draft.testEventCode} disabled={busy||!!pending.current} onChange={e=>setDraft({...draft,testEventCode:e.target.value})}/></AdminField>
        </AdminFormGrid>
        <p>{t('Pixel uses the website ID and visitor consent; it does not need a CAPI token. Pixel and CAPI are independent. CAPI mode applies only to server events. Disabling CAPI cancels queued events; enabling it never replays history.','Pixel menggunakan ID situs dan izin pengunjung, tanpa token CAPI. Pixel dan CAPI terpisah. Mode CAPI hanya berlaku untuk peristiwa server. Menonaktifkan CAPI membatalkan antrean; mengaktifkannya tidak mengirim ulang riwayat.','Pixel 仅需网站 ID 和访客同意，不需要 CAPI Token。两项开关独立；CAPI 发送模式只作用于服务端事件。关闭 CAPI 会取消待发送事件，重新开启不补发历史。')}</p>
        <AdminFormActions><button className="admin-primary-action" type="submit" disabled={!dirty||busy||!!pending.current}>{busy?t('Saving…','Menyimpan…','保存中…'):t('Save','Simpan','保存')}</button></AdminFormActions>
        {feedback&&<AdminFormFeedback state={feedback} lang={lang}>{error?metaDiagnosticLabel(error,lang):undefined}</AdminFormFeedback>}
        {feedback==='unknown'&&<p>{t('Check the result first. If it remains unknown, resend the same save request; this cannot create a second configuration change.','Periksa hasil terlebih dahulu. Jika belum pasti, kirim ulang permintaan simpan yang sama; perubahan konfigurasi tidak akan diduplikasi.','请先核对结果；若仍未知，可重试同一笔保存请求，不会重复修改配置。')} <button className="admin-list-control" type="button" disabled={busy||loading} onClick={()=>void save(true)}>{t('Retry same save','Ulangi simpan yang sama','重试同一笔保存')}</button></p>}
        {error==='credential_conflict'&&<button className="admin-list-control" type="button" disabled={busy} onClick={()=>void refreshDraftRevision()}>{t('Recheck version, keep my draft','Periksa versi, pertahankan draf','重新核对版本并保留草稿')}</button>}
      </AdminForm>}
      {data&&<IntegrationCredentialControl kind="meta-capi" resource="default" lang={lang} isLight={isLight} subject={t('Website conversions','Konversi situs web','网站转化')} onDraftChange={setCredentialDirty} onBusyChange={setCredentialBusy}
        renderSummary={({status,manage})=><div className="integration-setting-row"><div><strong>{t('CAPI token','Token CAPI','CAPI 回传凭证')}</strong>{status}</div>{manage}</div>}/>}
    </AdminFormSection>
    {data&&<AdminFormSection title={diagnostics} variant="card">
      <div className="admin-form-summary"><dl>{metaEventStates.map(state=><div key={state}><dt>{stateLabels[state]}</dt><dd>{Number(data.counts.find(row=>row.state===state)?.count??0)}</dd></div>)}</dl></div>
      <AdminListTable label={diagnostics} headers={[t('Event','Peristiwa','事件'),t('Business record','Catatan bisnis','业务记录'),t('Occurred','Terjadi','发生时间'),t('Status','Status','状态'),t('Reason / attempts','Alasan / upaya','原因／尝试数')]}>
        {data.events.map(event=><tr key={event.id}><td>{event.event_name}</td><td>{event.business_key}</td><td>{formatCrmEventTime(event.occurred_at)}</td><td><AdminStatus tone={event.state==='accepted'||event.state==='simulated'?'success':event.state==='unknown'?'warning':['failed','rejected'].includes(event.state)?'danger':'neutral'}>{stateLabels[event.state]||event.state}</AdminStatus></td><td>{metaDiagnosticLabel(event.reason,lang)} · {event.attempts}</td></tr>)}
      </AdminListTable>{!data.events.length&&<AdminListState lang={lang} state="empty"/>}
    </AdminFormSection>}
    {data&&<AdminFormSection title={t('Recent source evidence','Bukti sumber terbaru','近期来源证据')} variant="card">
      <AdminListTable label={t('Source evidence','Bukti sumber','来源证据')} headers={[t('Record','Catatan','记录'),t('First touch','Sentuhan pertama','首次来源'),t('Latest touch','Sentuhan terakhir','最近来源'),t('Verification','Verifikasi','核实状态')]}>
        {data.sources.map((row,i)=><tr key={i}><td>{row.business_kind} · {row.business_id}</td><td>{JSON.stringify(row.first_source?.parameters??{})}</td><td>{JSON.stringify(row.last_source?.parameters??{})}</td><td>{row.last_source?.status==='verified'?t('Verified against imported ads','Terverifikasi dengan laporan iklan','已与广告报表核实'):row.last_source?.status==='conflict'?t('Conflicting parameters','Parameter bertentangan','参数冲突'):t('Reported, unverified','Dilaporkan, belum diverifikasi','来源声明，未核实')}</td></tr>)}
      </AdminListTable>{!data.sources.length&&<AdminListState lang={lang} state="empty"/>}
    </AdminFormSection>}
    <AdminFormSection title={t('Meta ad URL parameters','Parameter URL iklan Meta','Meta 广告链接参数')} variant="card">
      <p>{t('Configure these in Meta Ads Manager. Creating a CRM Campaign or Link is optional. Keep the brace placeholders unchanged.','Atur di Meta Ads Manager. Campaign atau Link CRM tidak wajib. Jangan ubah placeholder dalam kurung kurawal.','在 Meta 广告管理工具中配置。无需先创建 CRM Campaign 或 Link；保留花括号占位符。')}</p>
      {(['/enrollment','/chat'] as const).map(path=><AdminStaticField key={path} label={path} value={<code style={{overflowWrap:'anywhere'}}>{metaAdLink(path,lang)}</code>}/>)}
    </AdminFormSection>
  </>;
}
