import {useEffect,useId,useRef,useState} from 'react';
import type {CrmLanguage} from '../utils/crmLanguage';
import {metaAdLink,metaEventStates,type MetaSettings} from '../utils/metaConversions';
import {AdminForm,AdminField,AdminRequiredNote} from './AdminForm';
import {AdminFormSection,AdminFormGrid,AdminFormFeedback,AdminStaticField} from './AdminFormLayout';
import {AdminSingleSelect} from './admin/AdminSingleSelect';
import {AdminDisclosure} from './admin/AdminDisclosure';
import {AdminListTable,AdminListState} from './admin/AdminList';
import {AdminStatus} from './AdminStatus';
import {formatCrmEventTime} from '../utils/crmOperatingTime';
import {IntegrationCredentialControl,type IntegrationCredentialStatus} from './IntegrationCredentials';
import {metaDiagnosticLabel} from '../utils/metaDiagnosticLabels';
import {metaConversionSetup,type MetaSetupBlock} from '../utils/metaConversionSetup';
import './meta-conversions.css';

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
  const [credential,setCredential]=useState<IntegrationCredentialStatus|null>(null);
  const [credentialRefresh,setCredentialRefresh]=useState(0);
  const formId=useId(),deliveryHelp=useId(),targetHelp=useId(),testCodeHelp=useId();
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
    verify_token:t('Verify a token for the saved website ID, then enable CAPI. Pixel does not need this token.','Verifikasi token untuk ID situs tersimpan, lalu aktifkan CAPI. Pixel tidak memerlukan token ini.','请先核验此网站 ID 的 Token，再开启 CAPI。Pixel 不需要此 Token。'),
  }[reason]):undefined;
  const stateLabels:Record<string,string>={
    suppressed:t('Not eligible','Tidak memenuhi syarat','未满足条件'),pending:t('Pending','Menunggu','待发送'),sending:t('Sending','Mengirim','发送中'),accepted:t('API accepted','Diterima API','API 已接受'),simulated:t('Simulated','Disimulasikan','已模拟'),
    rejected:t('Rejected','Ditolak','已拒绝'),failed:t('Failed','Gagal','失败'),unknown:t('Outcome unknown','Hasil belum pasti','结果未知'),cancelled:t('Cancelled','Dibatalkan','已取消'),expired:t('Expired','Kedaluwarsa','已过期'),
  };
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
    if(!draft||!data||busy||loading||credentialBusy||credentialDirty||pending.current&&!retry||!retry&&draft.enabled&&setup?.deliveryBlock)return;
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
    try{const next:State=await api();setData(next);setDraft(previous=>previous?{...next.settings,enabled:previous.enabled,pixelEnabled:previous.pixelEnabled,mode:previous.mode,datasetId:previous.datasetId,testEventCode:previous.testEventCode}:next.settings);setCredentialRefresh(value=>value+1);setError('');setFeedback(undefined);}
    catch{setFeedback('error');setError('refresh_failed');}finally{setBusy(false);}
  }
  const diagnostics=t('Delivery records and troubleshooting','Catatan pengiriman dan pemecahan masalah','回传记录与排查');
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
      {data&&<button className="admin-primary-action" type="submit" form={formId} disabled={!dirty||blocked||credentialDirty||draft?.enabled&&!!setup?.deliveryBlock}>{busy?t('Saving…','Menyimpan…','保存中…'):t('Save settings','Simpan pengaturan','保存配置')}</button>}
    </>}
      description={t('Save the website ID first. Pixel needs no token; CAPI requires a verified token before delivery.','Simpan ID situs terlebih dahulu. Pixel tidak memerlukan token; CAPI memerlukan token terverifikasi sebelum mengirim.','先保存网站 ID。Pixel 无需 Token；CAPI 先核验 Token，再开启回传。')}>
      {failure&&<AdminListState lang={lang} state={failure} onRetry={load}/>}
      <AdminForm id={formId} lang={lang} onSubmit={e=>{e.preventDefault();void save();}}>
        <div data-admin-stack>
        <AdminFormGrid>
          <AdminStaticField label={t('Environment','Lingkungan','环境')} value={data.environment}/>
          <AdminStaticField label={t('Currently applied','Saat ini berlaku','当前已生效')} value={`Pixel ${data.settings.pixelEnabled?t('On','Aktif','开启'):t('Off','Nonaktif','关闭')} · CAPI ${data.settings.enabled?(data.settings.mode==='simulation'?t('Simulation','Simulasi','模拟'):data.settings.mode==='test_events'?t('Test events','Peristiwa uji','测试回传'):t('Live','Produksi','生产实发')):t('Off','Nonaktif','关闭')}`}/>
        </AdminFormGrid>
        <AdminFormSection title={t('1. Website connection','1. Koneksi situs','1. 网站连接')} variant="subgroup"
          description={t('Pixel and CAPI use the same website ID. Saving this ID alone starts no tracking and sends no test event.','Pixel dan CAPI menggunakan ID situs yang sama. Menyimpan ID saja tidak memulai pelacakan atau mengirim uji.','Pixel 和 CAPI 共用此网站 ID。仅保存 ID 不会开启追踪，也不会发送测试事件。')}>
          <AdminFormGrid>
            <AdminField required={!!draft.pixelEnabled||draft.enabled&&draft.mode!=='simulation'}>{t('Website Dataset / Pixel ID','ID Dataset / Pixel situs','网站 Dataset／Pixel ID')}
              <input className="admin-text-input" aria-label={t('Website Dataset / Pixel ID','ID Dataset / Pixel situs','网站 Dataset／Pixel ID')} aria-describedby={setup.targetLocked?targetHelp:undefined} value={draft.datasetId} inputMode="numeric" pattern="[0-9]{5,32}" maxLength={32} disabled={blocked||setup.targetLocked} onChange={e=>edit({datasetId:e.target.value})}/>
              {setup.targetLocked&&<small id={targetHelp}>{t('To change the website ID, turn off Pixel and CAPI and save first.','Untuk mengganti ID situs, nonaktifkan Pixel dan CAPI lalu simpan terlebih dahulu.','更换网站 ID 前，请先关闭 Pixel 和 CAPI 并保存。')}</small>}
            </AdminField>
            <AdminField required={draft.enabled&&draft.mode==='test_events'}>{t('Test event code','Kode peristiwa uji','测试事件代码')}
              <input className="admin-text-input" aria-label={t('Test event code','Kode peristiwa uji','测试事件代码')} aria-describedby={testCodeHelp} value={draft.testEventCode} pattern="[A-Za-z0-9_]{0,100}" maxLength={100} disabled={blocked} onChange={e=>edit({testEventCode:e.target.value})}/>
              <small id={testCodeHelp}>{t('Needed for token verification and CAPI test events. Production CAPI events omit it; it does not control Pixel.','Diperlukan untuk verifikasi token dan uji CAPI. Tidak disertakan pada CAPI produksi dan tidak mengatur Pixel.','核验 Token 和 CAPI 测试回传时使用；生产 CAPI 实发不携带，不控制 Pixel。')}</small>
            </AdminField>
          </AdminFormGrid>
          {setup.connectionDirty&&<p>{t('Save settings above before verifying the token.','Simpan pengaturan di atas sebelum memverifikasi token.','请先点击上方“保存配置”，再核验 Token。')}</p>}
        </AdminFormSection>
        <AdminFormSection title={t('2. Browser Pixel','2. Pixel browser','2. 浏览器 Pixel')} variant="subgroup"
          description={t('Records public-page visits and class views only after visitor consent. No CAPI token required.','Mencatat kunjungan halaman publik dan tampilan kelas setelah izin pengunjung. Tidak memerlukan token CAPI.','仅在访客同意后记录公开页面访问、课程详情浏览；无需 CAPI Token。')}>
          <AdminField>{t('Browser Pixel','Pixel browser','浏览器 Pixel')}<AdminSingleSelect lang={lang} isLight={isLight} label={t('Browser Pixel','Pixel browser','浏览器 Pixel')} value={draft.pixelEnabled?'on':'off'} disabled={blocked} options={[
            {value:'off',label:t('Off','Nonaktif','关闭')},{value:'on',label:t('On, after visitor consent','Aktif setelah izin pengunjung','开启，仅在访客同意后')}]} onChange={value=>edit({pixelEnabled:value==='on'})}/></AdminField>
        </AdminFormSection>
        <AdminFormSection title={t('3. Server CAPI','3. CAPI server','3. 服务端 CAPI')} variant="subgroup"
          description={t('Sends eligible Leads, checkouts and fully verified purchases. Verify a token before enabling real delivery.','Mengirim Lead, checkout, dan pembelian lunas terverifikasi yang memenuhi syarat. Verifikasi token sebelum pengiriman nyata.','回传符合条件的客户登记、报名建单及足额核款。实际回传前，先核验 Token。')}>
          <div className="integration-setting-row"><div><strong>{t('CAPI token','Token CAPI','CAPI 回传凭证')}</strong>{status}</div>{manage}</div>
          {setup.tokenSetupBlock&&<p>{blockMessage(setup.tokenSetupBlock)}</p>}
          <AdminFormGrid>
            <AdminField>{t('CAPI mode','Mode CAPI','CAPI 发送模式')}<AdminSingleSelect lang={lang} isLight={isLight} label={t('CAPI mode','Mode CAPI','CAPI 发送模式')} value={draft.mode} disabled={blocked} options={[
              {value:'simulation',label:t('Simulation — no Meta requests','Simulasi — tanpa permintaan Meta','模拟，不向 Meta 发送')},
              {value:'test_events',label:t('Meta test events','Peristiwa uji Meta','Meta 测试事件')},
              {value:'live',label:t('Production delivery','Pengiriman produksi','生产实发'),disabled:data.environment!=='prod',description:t('Production only','Khusus produksi','仅生产环境可用')}]} onChange={value=>edit({mode:value as MetaSettings['mode']})}/></AdminField>
            <AdminField>{t('Server CAPI delivery','Pengiriman CAPI server','服务端 CAPI 回传')}<AdminSingleSelect lang={lang} isLight={isLight} label={t('Server CAPI delivery','Pengiriman CAPI server','服务端 CAPI 回传')} value={draft.enabled?'on':'off'} disabled={blocked} describedBy={deliveryHelp} options={[
              {value:'off',label:t('Off','Nonaktif','关闭')},{value:'on',label:t('On','Aktif','开启'),disabled:!!setup.deliveryBlock,description:blockMessage(setup.deliveryBlock)}]} onChange={value=>edit({enabled:value==='on'})}/></AdminField>
          </AdminFormGrid>
          <p id={deliveryHelp}>{setup.deliveryBlock?blockMessage(setup.deliveryBlock):draft.mode==='simulation'?t('Simulation does not send to Meta and requires no token.','Simulasi tidak mengirim ke Meta dan tidak memerlukan token.','模拟模式不向 Meta 发送，无需 Token。'):t('Token verified for this website ID. You can enable CAPI and save settings.','Token untuk ID situs ini terverifikasi. Anda dapat mengaktifkan CAPI dan menyimpan pengaturan.','此网站 ID 的 Token 已核验，可以开启 CAPI 并保存配置。')}</p>
          {draft.enabled&&setup.deliveryBlock&&<AdminFormFeedback state="error" lang={lang}>{t('To prepare the connection, turn off CAPI and save first; then verify the token and enable delivery.','Untuk menyiapkan koneksi, nonaktifkan CAPI dan simpan; lalu verifikasi token dan aktifkan pengiriman.','请先把 CAPI 回传设为关闭并保存，完成 Token 核验后再开启。')}</AdminFormFeedback>}
          <small>{t('Disabling CAPI cancels queued events. Re-enabling never replays history. Saving settings sends no diagnostic event; token verification requires a separate confirmation.','Menonaktifkan CAPI membatalkan antrean. Mengaktifkannya tidak mengirim ulang riwayat. Menyimpan pengaturan tidak mengirim uji; verifikasi token memerlukan konfirmasi terpisah.','关闭 CAPI 会取消待发送事件，重新开启不补发历史。保存配置不会发送诊断事件；核验 Token 会另行确认发送。')}</small>
        </AdminFormSection>
        {dirty&&!feedback&&<AdminFormFeedback state="dirty" lang={lang}/>}
        {feedback&&<AdminFormFeedback state={feedback} lang={lang}>{error?metaDiagnosticLabel(error,lang):undefined}</AdminFormFeedback>}
        {feedback==='unknown'&&<p>{t('Check the result first. If it remains unknown, resend the same save request; this cannot create a second configuration change.','Periksa hasil terlebih dahulu. Jika belum pasti, kirim ulang permintaan simpan yang sama; perubahan konfigurasi tidak akan diduplikasi.','请先核对结果；若仍未知，可重试同一笔保存请求，不会重复修改配置。')} <button className="admin-list-control" type="button" disabled={busy||loading} onClick={()=>void save(true)}>{t('Retry same save','Ulangi simpan yang sama','重试同一笔保存')}</button></p>}
        {error==='credential_conflict'&&<button className="admin-list-control" type="button" disabled={blocked||credentialDirty} onClick={()=>void refreshDraftRevision()}>{t('Recheck version, keep my draft','Periksa versi, pertahankan draf','重新核对版本并保留草稿')}</button>}
        </div>
      </AdminForm>
    </AdminFormSection>
    }/>}
    {data&&<AdminDisclosure heading={diagnostics} density="panel">
      <p>{t('Why events were sent or skipped. API acceptance proves receipt only, not user matching, Processed status or ad attribution. Counts cover this environment; the table shows the latest 50 records.','Alasan peristiwa dikirim atau dilewati. Penerimaan API hanya membuktikan penerimaan, bukan pencocokan, status Processed, atau atribusi iklan. Jumlah mencakup lingkungan ini; tabel menampilkan 50 catatan terbaru.','用于查看事件为何发送或未发送。API 接受仅证明接口收到，不代表用户匹配、Processed 或广告归因成功。数量统计当前环境；表格显示最近 50 条记录。')}</p>
      <div className="admin-form-summary"><dl>{metaEventStates.map(state=><div key={state}><dt>{stateLabels[state]}</dt><dd>{Number(data.counts.find(row=>row.state===state)?.count??0)}</dd></div>)}</dl></div>
      <AdminListTable label={diagnostics} headers={[t('Event','Peristiwa','事件'),t('Business record','Catatan bisnis','业务记录'),t('Occurred','Terjadi','发生时间'),t('Status','Status','状态'),t('Reason / attempts','Alasan / upaya','原因／尝试数')]}>
        {data.events.map(event=><tr key={event.id}><td>{event.event_name}</td><td>{event.business_key}</td><td>{formatCrmEventTime(event.occurred_at)}</td><td><AdminStatus tone={event.state==='accepted'||event.state==='simulated'?'success':event.state==='unknown'?'warning':['failed','rejected'].includes(event.state)?'danger':'neutral'}>{stateLabels[event.state]||event.state}</AdminStatus></td><td>{metaDiagnosticLabel(event.reason,lang)} · {event.attempts}</td></tr>)}
      </AdminListTable>{!data.events.length&&<AdminListState lang={lang} state="empty"/>}
    </AdminDisclosure>}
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
