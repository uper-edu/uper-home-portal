import {conversionMatchingFields} from '../utils/conversionDiagnostics';
import './meta-conversion-sources.css';
import {AdminRecordEntry} from './admin/AdminListControl';
import {useEffect,useId,useRef,useState} from 'react';
import type {CrmLanguage} from '../utils/crmLanguage';
import {metaAdLink,metaEventStates,type MetaSettings} from '../utils/metaConversions';
import {AdminForm,AdminField,AdminRequiredNote} from './AdminForm';
import {AdminFormSection,AdminFormGrid,AdminFormFeedback,AdminStaticField} from './AdminFormLayout';
import {AdminDisclosure} from './admin/AdminDisclosure';
import {AdminListTable,AdminListState} from './admin/AdminList';
import {AdminStatus} from './AdminStatus';
import {formatCrmEventTime} from '../utils/crmOperatingTime';
import {IntegrationCredentialControl,type IntegrationCredentialStatus} from './IntegrationCredentials';
import {metaDiagnosticLabel} from '../utils/metaDiagnosticLabels';
import {metaConversionSetup,type MetaSetupBlock} from '../utils/metaConversionSetup';

const endpoint='/api/admin/integration-credentials/meta-conversions';
const pendingKey='uper-meta-settings-pending';
type State={actorId:string;environment:string;settings:MetaSettings;counts:{state:string;count:number}[];events:any[];viewCounts?:{state:string;count:number}[];views?:any[];sources:any[]};
type Operation={id:string;settings:MetaSettings;actorId:string;environment:string};
type Text=(en:string,id:string,zh:string)=>string;
const text=(lang:CrmLanguage):Text=>(en,id,zh)=>lang==='zh'?zh:lang==='id'?id:en;
function metaStateLabels(t:Text):Record<string,string>{
  return {
    suppressed:t('Not eligible','Tidak memenuhi syarat','未满足条件'),pending:t('Pending','Menunggu','待发送'),sending:t('Sending','Mengirim','发送中'),accepted:t('API accepted','Diterima API','API 已接受'),simulated:t('Simulated','Disimulasikan','已模拟'),
    rejected:t('Rejected','Ditolak','已拒绝'),failed:t('Failed','Gagal','失败'),unknown:t('Outcome unknown','Hasil belum pasti','结果未知'),cancelled:t('Cancelled','Dibatalkan','已取消'),expired:t('Expired','Kedaluwarsa','已过期'),
  };
}
const eventTone=(state:string)=>state==='accepted'||state==='simulated'?'success':state==='unknown'?'warning':['failed','rejected'].includes(state)?'danger':'neutral';
async function api(path=endpoint,body?:object){
  const response=await fetch(path,{cache:'no-store',method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:undefined,...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
  const data=await response.json();if(!response.ok)throw Object.assign(Error(data.error),{status:response.status});return data;
}
export function MetaConversionsPanel({lang,isLight,onDraftChange,onBusyChange}:{lang:CrmLanguage;isLight:boolean;onDraftChange:(dirty:boolean)=>void;onBusyChange:(busy:boolean)=>void}){
  const t=text(lang);
  const [data,setData]=useState<State>(),[draft,setDraft]=useState<MetaSettings>(),[loading,setLoading]=useState(true),[failure,setFailure]=useState<'denied'|'error'>();
  const [feedback,setFeedback]=useState<'saved'|'error'|'unknown'>(),[error,setError]=useState(''),[busy,setBusy]=useState(false),[credentialDirty,setCredentialDirty]=useState(false),[credentialBusy,setCredentialBusy]=useState(false);
  const [credential,setCredential]=useState<IntegrationCredentialStatus|null>(null);
  const [credentialRefresh,setCredentialRefresh]=useState(0);
  const formId=useId(),testCodeHelp=useId();
  const pending=useRef<Operation|null>(null);
  const retain=(operation:Operation|null)=>{pending.current=operation;try{if(operation)sessionStorage.setItem(pendingKey,JSON.stringify(operation));else sessionStorage.removeItem(pendingKey);}catch{/* the in-memory receipt is still usable */}};
  const dirty=!!data&&!!draft&&JSON.stringify(data.settings)!==JSON.stringify(draft);
  const setup=data&&draft?metaConversionSetup(data.settings,draft,credential):undefined;
  const blocked=busy||loading||credentialBusy||!!pending.current;
  function edit(patch:Partial<MetaSettings>){setDraft(previous=>previous?{...previous,...patch}:previous);setFeedback(undefined);setError('');}
  const blockMessage=(reason?:MetaSetupBlock)=>reason?({
    save_target:t('Save a website Dataset / Pixel ID first.','Simpan ID Dataset / Pixel situs terlebih dahulu.','请先填写并保存网站 Dataset／Pixel ID。'),
    save_test_code:t('Enter and save a test event code to verify the token or send CAPI test events.','Isi dan simpan kode uji untuk memverifikasi token atau mengirim peristiwa uji CAPI.','请填写并保存测试事件代码，用于核验 Token 或发送 CAPI 测试事件。'),
    save_connection:t('Save the changed website ID and test code before verifying the token.','Simpan perubahan ID situs dan kode uji sebelum memverifikasi token.','网站 ID 或测试代码有未保存修改，请先保存，再核验 Token。'),
    credential_loading:t('Token status is unconfirmed. Refresh to check.','Status token belum terkonfirmasi. Segarkan untuk memeriksa.','尚未确认 Token 状态，请刷新核对。'),
    verify_token:t('Verify a token for the saved website ID, CAPI starts automatically when ready. Pixel does not need this token.','Verifikasi token untuk ID situs tersimpan, CAPI berjalan otomatis saat siap. Pixel tidak memerlukan token ini.','请先核验此网站 ID 的 Token。Pixel 不需要此 Token。'),
  }[reason]):undefined;
  async function load(){
    setLoading(true);setFailure(undefined);
    try{
      const next:State=await api();setData(next);setDraft(previous=>!previous||JSON.stringify(previous)===JSON.stringify(data?.settings)?next.settings:previous);setCredentialRefresh(value=>value+1);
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
    if(!draft||!data||busy||loading||credentialBusy||credentialDirty||pending.current&&!retry)return;
    const operation=retry?pending.current:{id:crypto.randomUUID(),settings:draft,actorId:data.actorId,environment:data.environment};
    if(!operation)return;retain(operation);
    setBusy(true);setFeedback(undefined);setError('');
    try{
      const result=await api(endpoint,{settings:operation.settings,requestId:operation.id});
      setData(old=>old?{...old,settings:result.settings}:old);setDraft(result.settings);setCredentialRefresh(value=>value+1);retain(null);setFeedback('saved');
    }catch(e:any){
      if(e.status&&e.status<500){retain(null);setFeedback('error');setError(e.message);if(e.message==='credential_meta_key_required')setCredentialRefresh(value=>value+1);}
      else setFeedback('unknown');
    }finally{setBusy(false);}
  }
  async function refreshDraftRevision(){
    if(blocked||credentialDirty)return;setBusy(true);
    try{const next:State=await api();setData(next);setDraft(previous=>previous?{...next.settings,datasetId:previous.datasetId,testEventCode:previous.testEventCode}:next.settings);setCredentialRefresh(value=>value+1);setError('');setFeedback(undefined);}
    catch{setFeedback('error');setError('refresh_failed');}finally{setBusy(false);}
  }
  return <>
    {!data&&<AdminFormSection title={t('Website conversions','Konversi situs web','网站转化')} variant="card">
      <AdminListState lang={lang} state={failure??'loading'} onRetry={load}/>
    </AdminFormSection>}
    {data&&draft&&setup&&<IntegrationCredentialControl kind="meta-capi" resource="default" lang={lang} isLight={isLight} subject={t('Website conversions','Konversi situs web','网站转化')}
      disabled={busy||loading||!!pending.current} refreshKey={credentialRefresh} setupBlockedReason={blockMessage(setup.tokenSetupBlock)} onStatusChange={setCredential}
      onDraftChange={setCredentialDirty} onBusyChange={setCredentialBusy}
      renderSummary={({status,manage})=>
    <AdminFormSection className="meta-conversion-settings" title={<>{t('Website conversions','Konversi situs web','网站转化')}<AdminRequiredNote lang={lang} inline/></>} variant="card" actions={<>
      <button className="admin-list-control" type="button" disabled={busy||loading||credentialBusy} onClick={()=>void load()}>{t('Refresh / check result','Segarkan / periksa hasil','刷新／核对结果')}</button>
      {data&&<button className="admin-primary-action" type="submit" form={formId} disabled={!dirty||blocked||credentialDirty}>{busy?t('Saving…','Menyimpan…','保存中…'):t('Save settings','Simpan pengaturan','保存配置')}</button>}
    </>}
      description={t('Pixel runs automatically with the website ID; CAPI requires a verified token.','Pixel berjalan otomatis dengan ID situs; CAPI memerlukan token terverifikasi.','保存网站 ID 后 Pixel 自动工作；CAPI 在 Token 有效时自动回传。')}>
      {failure&&<AdminListState lang={lang} state={failure} onRetry={load}/>}
      <AdminForm id={formId} lang={lang} onSubmit={e=>{e.preventDefault();void save();}}>
        <div data-admin-stack>
        <AdminFormGrid>
          <AdminStaticField label={t('Environment','Lingkungan','环境')} value={data.environment}/>
          <AdminStaticField label={t('Delivery','Pengiriman','回传方式')} value={data.environment==='prod'?t('Automatic production delivery','Pengiriman produksi otomatis','自动生产回传'):t('Automatic test events','Peristiwa uji otomatis','自动测试回传')}/>

        </AdminFormGrid>
        <AdminFormSection title={t('1. Website connection','1. Koneksi situs','1. 网站连接')} variant="subgroup"
          description={t('Pixel and CAPI use the same website ID. Saving the ID enables automatic public-page tracking, without a diagnostic send.','Pixel dan CAPI menggunakan ID situs yang sama. Menyimpan ID memulai pencatatan halaman publik otomatis, tanpa uji diagnostik.','Pixel 和 CAPI 共用此网站 ID。保存网站 ID 后会自动记录公开页面访问；保存配置本身不发送诊断事件。')}>
          <AdminFormGrid>
            <AdminField required>{t('Website Dataset / Pixel ID','ID Dataset / Pixel situs','网站 Dataset／Pixel ID')}
              <input className="admin-text-input" aria-label={t('Website Dataset / Pixel ID','ID Dataset / Pixel situs','网站 Dataset／Pixel ID')} value={draft.datasetId} inputMode="numeric" pattern="[0-9]{5,32}" maxLength={32} disabled={blocked} onChange={e=>edit({datasetId:e.target.value})}/>
            </AdminField>
            <AdminField required={data.environment!=='prod'}>{t('Test event code','Kode peristiwa uji','测试事件代码')}
              <input className="admin-text-input" aria-label={t('Test event code','Kode peristiwa uji','测试事件代码')} aria-describedby={testCodeHelp} value={draft.testEventCode} pattern="[A-Za-z0-9_]{0,100}" maxLength={100} disabled={blocked} onChange={e=>edit({testEventCode:e.target.value})}/>
              <small id={testCodeHelp}>{t('Needed for token verification and CAPI test events. Production CAPI events omit it; it does not control Pixel.','Diperlukan untuk verifikasi token dan uji CAPI. Tidak disertakan pada CAPI produksi dan tidak mengatur Pixel.','核验 Token 和 CAPI 测试回传时使用；生产 CAPI 实发不携带，不控制 Pixel。')}</small>
            </AdminField>
          </AdminFormGrid>
          {setup.connectionDirty&&<p>{t('Save settings above before verifying the token.','Simpan pengaturan di atas sebelum memverifikasi token.','请先点击上方“保存配置”，再核验 Token。')}</p>}
        </AdminFormSection>
        <AdminFormSection title="Pixel" variant="subgroup"><p>{t('Public page and course views are recorded automatically when the website ID is configured. The server then sends a copy under the same event ID, so Meta can deduplicate the pair.','Kunjungan halaman publik dan kelas dicatat otomatis setelah ID situs dikonfigurasi. Server lalu mengirim salinannya dengan ID peristiwa yang sama, agar Meta dapat melakukan deduplikasi.','配置网站 ID 后，自动记录公开页面及课程浏览；服务端再按同一事件编号重复上报，供 Meta 去重。')}</p></AdminFormSection>
        <AdminFormSection title={t('3. Server CAPI','3. CAPI server','3. 服务端 CAPI')} variant="subgroup"
          description={t('Sends page and course view copies, plus eligible Leads, checkouts and fully verified purchases. A verified token is required for real delivery.','Mengirim salinan kunjungan halaman dan kelas, serta Lead, checkout, dan pembelian lunas terverifikasi yang memenuhi syarat. Token terverifikasi diperlukan untuk pengiriman nyata.','回传页面及课程浏览的副本，以及符合条件的客户登记、报名建单及足额核款。实际回传前，先核验 Token。')}>
          <div className="integration-setting-row"><div><strong>{t('CAPI token','Token CAPI','CAPI 回传凭证')}</strong>{status}</div>{manage}</div>
          {setup.tokenSetupBlock&&<p>{blockMessage(setup.tokenSetupBlock)}</p>}
          <p>{t('Eligible business events are sent automatically with a verified token. Development and test use test events; production omits the test code.','Peristiwa bisnis yang memenuhi syarat dikirim otomatis dengan token terverifikasi. Pengembangan dan pengujian memakai peristiwa uji; produksi tanpa kode uji.','有效 Token 配置后，符合条件的业务事件自动回传。开发及测试固定使用测试事件，生产不携带测试代码。')}</p>
        </AdminFormSection>
        {dirty&&!feedback&&<AdminFormFeedback state="dirty" lang={lang}/>}
        {feedback&&<AdminFormFeedback state={feedback} lang={lang}>{error?metaDiagnosticLabel(error,lang):undefined}</AdminFormFeedback>}
        {feedback==='unknown'&&<p>{t('Check the result first. If it remains unknown, resend the same save request; this cannot create a second configuration change.','Periksa hasil terlebih dahulu. Jika belum pasti, kirim ulang permintaan simpan yang sama; perubahan konfigurasi tidak akan diduplikasi.','请先核对结果；若仍未知，可重试同一笔保存请求，不会重复修改配置。')} <button className="admin-list-control" type="button" disabled={busy||loading} onClick={()=>void save(true)}>{t('Retry same save','Ulangi simpan yang sama','重试同一笔保存')}</button></p>}
        {error==='credential_conflict'&&<button className="admin-list-control" type="button" disabled={blocked||credentialDirty} onClick={()=>void refreshDraftRevision()}>{t('Recheck version, keep my draft','Periksa versi, pertahankan draf','重新核对版本并保留草稿')}</button>}
        </div>
      </AdminForm>
    </AdminFormSection>
    }/>}
    {data&&<MetaConversionDiagnostics data={data} lang={lang}/>}
    {data&&<AdminFormSection title={t('Recent source evidence','Bukti sumber terbaru','近期来源证据')} variant="card">
      <p>{t('Field presence describes saved contact evidence, not what Meta matched or attributed. No contact hashes or click values are shown.','Kelengkapan kolom menjelaskan bukti kontak tersimpan, bukan hasil pencocokan atau atribusi Meta. Hash kontak dan nilai klik tidak ditampilkan.','这里只显示已保存资料是否齐全，不代表 Meta 已匹配或归因；不展示联系方式摘要或点击标识原值。')}</p>
      <AdminListTable className="meta-source-table" label={t('Source evidence','Bukti sumber','来源证据')} headers={[t('Record','Catatan','记录'),t('First touch','Sentuhan pertama','首次来源'),t('Latest touch','Sentuhan terakhir','最近来源'),t('Verification','Verifikasi','核实状态'),t('Saved matching data','Data pencocokan tersimpan','保存的匹配资料')]}>
        {data.sources.map((row,i)=><tr key={i}><td>{row.business_kind==="order"||row.business_kind==="project"?t("Order attribution record","Catatan atribusi pesanan","订单归因记录"):t("Source record","Catatan sumber","来源记录")} · {row.business_kind} · {row.business_kind==='visitor_source'?row.id:row.business_id}{row.lead_id&&row.canOpenCustomer&&<div><AdminRecordEntry href={'/crm?tab=leads&lead='+encodeURIComponent(row.lead_id)}>{t('Customer','Pelanggan','客户')} · {String(row.lead_id).slice(0,8)}</AdminRecordEntry></div>}{row.opportunityId&&<div><AdminRecordEntry href={'/crm?'+new URLSearchParams({tab:'opportunities',opportunity:row.opportunityId,...(row.business_kind==='order'?{enrollmentRecord:row.business_id}:{})})}>{t('Opportunity / order','Peluang / pesanan','商机／订单')}</AdminRecordEntry></div>}</td><td>{JSON.stringify(row.first_source?.parameters??{})}{row.first_source?.observedAt&&<div><small>{formatCrmEventTime(row.first_source.observedAt)}</small></div>}</td><td>{JSON.stringify(row.last_source?.parameters??{})}{row.last_source?.observedAt&&<div><small>{formatCrmEventTime(row.last_source.observedAt)}</small></div>}{Object.entries(row.last_source?.sourceProjection?.providers??{}).map(([provider,value]:[string,any])=><div key={provider}><small>{provider}: {Object.entries(value.last.source.parameters).map(([key,item])=>key+'='+item).join(' · ')}{value.last.source.observedAt?' · '+formatCrmEventTime(value.last.source.observedAt):''}</small></div>)}</td><td>{row.last_source?.status==='verified'?t('Verified against imported ads','Terverifikasi dengan laporan iklan','已与广告报表核实'):row.last_source?.status==='conflict'?t('Conflicting parameters','Parameter bertentangan','参数冲突'):t('Reported, unverified','Dilaporkan, belum diverifikasi','来源声明，未核实')}</td><td>
          <span>{row.matchingStatus?metaDiagnosticLabel(row.matchingStatus,lang):''}</span>
          {(['present','missing','expired','excluded','unavailable'] as const).map(status=>{
            const keys=conversionMatchingFields.filter(key=>row.coverage?.[key]===status);if(!keys.length)return null;
            const label=status==='present'?t('Present','Ada','有'):status==='missing'?t('Missing','Tidak ada','缺'):status==='expired'?t('Expired','Kedaluwarsa','过期'):status==='excluded'?t('Excluded','Dikecualikan','排除'):t('Unavailable','Tidak tersedia','不可读取');
            return <div key={status}><small>{label}: {keys.join(' · ')}</small></div>;
          })}
          {row.matchingCapturedAt&&<small>{formatCrmEventTime(row.matchingCapturedAt)}</small>}
        </td></tr>)}
      </AdminListTable>{!data.sources.length&&<AdminListState lang={lang} state="empty"/>}
    </AdminFormSection>}
    <AdminFormSection title={t('Meta ad URL parameters','Parameter URL iklan Meta','Meta 广告链接参数')} variant="card">
      <p>{t('Configure these in Meta Ads Manager. Creating a CRM Campaign or Link is optional. Keep the brace placeholders unchanged.','Atur di Meta Ads Manager. Campaign atau Link CRM tidak wajib. Jangan ubah placeholder dalam kurung kurawal.','在 Meta 广告管理工具中配置。无需先创建 CRM Campaign 或 Link；保留花括号占位符。')}</p>
      {(['/enrollment','/chat'] as const).map(path=><AdminStaticField key={path} label={path} value={<code style={{overflowWrap:'anywhere'}}>{metaAdLink(path,lang)}</code>}/>)}
    </AdminFormSection>
  </>;
}

export function MetaConversionDiagnostics({data,lang}:{data:Pick<State,'counts'|'events'|'viewCounts'|'views'>;lang:CrmLanguage}){
  const t=text(lang),stateLabels=metaStateLabels(t);
  const business=t('Business events','Peristiwa bisnis','业务事件');
  const copies=t('Page and course view copies','Salinan kunjungan halaman dan kelas','页面与课程浏览回传');
  const views=data.views??[];
  const status=(state:string)=><td><AdminStatus tone={eventTone(state)}>{stateLabels[state]||state}</AdminStatus></td>;
  const reason=(code:unknown,attempts:number)=><td>{metaDiagnosticLabel(code,lang)} · {attempts}</td>;
  return <AdminDisclosure heading={t('Delivery records and troubleshooting','Catatan pengiriman dan pemecahan masalah','回传记录与排查')} density="panel">
    <p>{t('Why events were sent or skipped. API acceptance proves receipt only, not user matching, Processed status or ad attribution. Counts cover this environment; the table shows the latest 50 business events.','Alasan peristiwa dikirim atau dilewati. Penerimaan API hanya membuktikan penerimaan, bukan pencocokan, status Processed, atau atribusi iklan. Jumlah mencakup lingkungan ini; tabel menampilkan 50 peristiwa bisnis terbaru.','用于查看事件为何发送或未发送。API 接受仅证明接口收到，不代表用户匹配、Processed 或广告归因成功。数量统计当前环境；表格显示最近 50 条业务事件。')}</p>
    <div className="admin-form-summary"><p className="admin-form-summary-title">{business}</p><dl>{metaEventStates.map(state=><div key={state}><dt>{stateLabels[state]}</dt><dd>{Number(data.counts.find(row=>row.state===state)?.count??0)}</dd></div>)}</dl></div>
    <AdminListTable label={business} headers={[t('Event','Peristiwa','事件'),t('Business record','Catatan bisnis','业务记录'),t('Occurred','Terjadi','发生时间'),t('Status','Status','状态'),t('Reason / attempts','Alasan / upaya','原因／尝试数')]}>
      {data.events.map(event=><tr key={event.id}><td>{event.event_name}</td><td>{event.business_key}</td><td>{formatCrmEventTime(event.occurred_at)}</td>{status(event.state)}{reason(event.reason,event.attempts)}</tr>)}
    </AdminListTable>{!data.events.length&&<AdminListState lang={lang} state="empty"/>}
    <div className="admin-form-summary"><p className="admin-form-summary-title">{copies}</p><dl>{metaEventStates.map(state=><div key={state}><dt>{stateLabels[state]}</dt><dd>{Number(data.viewCounts?.find(row=>row.state===state)?.count??0)}</dd></div>)}</dl></div>
    <p>{t('Each Pixel PageView / ViewContent is sent again from the server under the same event ID, so Meta can deduplicate the pair. The event ID is the deduplication key in Events Manager; its coverage rate is a 7-day average, so it rises over several days. The table shows the latest 20.','Setiap PageView / ViewContent Pixel dikirim ulang dari server dengan ID peristiwa yang sama, agar Meta dapat melakukan deduplikasi. ID peristiwa adalah kunci deduplikasi di Events Manager; tingkat cakupannya adalah rata-rata 7 hari, sehingga naik dalam beberapa hari. Tabel menampilkan 20 peristiwa terbaru.','每次 Pixel PageView／ViewContent 都由服务端按同一事件编号重复上报，供 Meta 去重。事件编号即事件管理工具中的去重键；覆盖率为 7 天平均值，发布后需数日回升。表格显示最近 20 条。')}</p>
    <AdminListTable label={copies} headers={[t('Event ID','ID peristiwa','事件编号'),t('Event','Peristiwa','事件'),t('Occurred','Terjadi','发生时间'),t('Status','Status','状态'),t('Reason / attempts','Alasan / upaya','原因／尝试数')]}>
      {views.map(view=><tr key={view.id}><td><code style={{overflowWrap:'anywhere'}}>{view.id}</code></td><td>{view.event_name}</td><td>{formatCrmEventTime(view.occurred_at)}</td>{status(view.state)}{reason(view.reason,view.attempts)}</tr>)}
    </AdminListTable>{!views.length&&<AdminListState lang={lang} state="empty"/>}
  </AdminDisclosure>;
}
