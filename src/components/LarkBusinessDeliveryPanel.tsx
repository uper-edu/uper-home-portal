import {useEffect,useState} from 'react';
import type {CrmLanguage} from '../utils/crmLanguage';
import {formatCrmEventTime} from '../utils/crmOperatingTime';
import {AdminField} from './AdminForm';
import {AdminFormFeedback,AdminFormSection,AdminFormSummary} from './AdminFormLayout';
import {AdminListState} from './admin/AdminList';
import {AdminEditor} from './admin/AdminEditor';
import {AdminConfirmation} from './admin/AdminConfirmation';
import {AdminSingleSelect} from './admin/AdminSingleSelect';
import {AdminStatus} from './AdminStatus';

type Settings={enabled:boolean;revision:number;updatedAt?:string;updatedBy?:string;liveAfter?:string};
type Data={settings:Settings;environment:string;isolated:boolean;updatedByName?:string};
const path='/api/admin/integration-credentials/lark-business-delivery';
const pendingKey='uper-lark-business-operation';
async function request(url:string,body?:object){
  const r=await fetch(url,{method:body?'POST':'GET',cache:'no-store',headers:body?{'Content-Type':'application/json'}:undefined,
    ...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
  const value=await r.json();if(!r.ok)throw Object.assign(Error(value.error),{status:r.status});return value;
}
export function LarkBusinessDeliveryPanel({lang,isLight,onDraftChange,onBusyChange,refreshKey=0}:{
  lang:CrmLanguage;isLight:boolean;onDraftChange:(dirty:boolean)=>void;onBusyChange:(busy:boolean)=>void;refreshKey?:number;
}){
  const t=(en:string,id:string,zh:string)=>lang==='zh'?zh:lang==='id'?id:en;
  const [data,setData]=useState<Data>(),[loading,setLoading]=useState(true),[failure,setFailure]=useState<'error'|'denied'>();
  const [editing,setEditing]=useState(false),[draft,setDraft]=useState(false),[revision,setRevision]=useState(0);
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[confirm,setConfirm]=useState<'save'|'discard'>();
  const [pending,setPending]=useState(()=>sessionStorage.getItem(pendingKey)||'');
  const dirty=editing&&!!data&&draft!==data.settings.enabled;
  const denied=(e:unknown)=>[401,403].includes((e as {status?:number}).status||0);
  const load=async()=>{
    setLoading(true);
    try{setData(await request(path));setFailure(undefined);}
    catch(e){setFailure(denied(e)?'denied':'error');if(denied(e)){setData(undefined);setEditing(false);}}
    finally{setLoading(false);}
  };
  useEffect(()=>{void load();},[refreshKey]);
  useEffect(()=>{onDraftChange(dirty||!!pending);return ()=>onDraftChange(false);},[dirty,pending,onDraftChange]);
  useEffect(()=>{onBusyChange(busy);return ()=>onBusyChange(false);},[busy,onBusyChange]);
  const forgetPending=()=>{sessionStorage.removeItem(pendingKey);setPending('');};
  const saved=async(settings:Settings)=>{
    if(!Number.isSafeInteger(settings?.revision))throw Error('unknown');
    forgetPending();setEditing(false);setNotice('saved');await load();
  };
  const save=async()=>{
    if(!data||busy||loading||failure||pending||!dirty||revision!==data.settings.revision)return;
    setConfirm(undefined);setBusy(true);setNotice('');
    const requestId=crypto.randomUUID();sessionStorage.setItem(pendingKey,requestId);setPending(requestId);
    try{await saved((await request(path,{requestId,settings:{enabled:draft,revision},confirmed:true})).settings);}
    catch(e){
      const status=(e as {status?:number}).status;
      if(status&&status<500){forgetPending();setNotice((e as Error).message);if(denied(e)){setFailure('denied');setData(undefined);setEditing(false);}else if(status===409)await load();}
      else setNotice('unknown');
    }finally{setBusy(false);}
  };
  const check=async()=>{
    if(!pending||busy)return;setBusy(true);
    try{const result=await request(path+'/results/'+pending);if(result.state==='committed')await saved(result.settings);else setNotice('unconfirmed');}
    catch(e){setNotice('unknown');if(denied(e)){setFailure('denied');setData(undefined);setEditing(false);}}
    finally{setBusy(false);}
  };
  const environment=data?.environment==='prod'?t('Production','Produksi','生产环境'):data?.environment==='test'?t('Company test','Pengujian perusahaan','公司 test'):data?.environment==='dev'?t('Local development','Pengembangan lokal','本地开发'):t('Unspecified environment','Lingkungan tidak ditentukan','环境未指定');
  const mode=(enabled:boolean)=>enabled?t('Live permitted','Pengiriman nyata diizinkan','允许实发'):t('Simulation only','Hanya simulasi','仅模拟');
  const messages:Record<string,string>={
    credential_conflict:t('Changed elsewhere. Review the current mode before editing again.','Diubah di tempat lain. Tinjau mode saat ini sebelum mengedit lagi.','配置已在别处更新，请核对当前模式后重新编辑。'),
    credential_lark_environment_unavailable:t('The environment is unspecified; changes are unavailable.','Lingkungan belum ditentukan; pengubahan tidak tersedia.','当前运行环境未正确指定，不能修改。'),
    credential_lark_enable_confirmation_required:t('Live delivery is unavailable in isolated fixtures.','Pengiriman nyata tidak tersedia di uji terisolasi.','隔离模拟环境不能开启真实发送。'),
    unknown:t('Save outcome unknown. Check the result before submitting again.','Hasil simpan belum pasti. Periksa hasil sebelum mengirim lagi.','保存结果待确认，请先核对操作结果，不要重复提交。'),
    unconfirmed:t('No receipt yet. Check again; no automatic retry will occur.','Tanda terima belum ada. Periksa lagi; tanpa pengulangan otomatis.','尚未查到回执，请稍后再次核对；系统不会自动重试。'),
    saved:t('Business delivery mode saved.','Mode pengiriman bisnis disimpan.','业务发送模式已保存。'),
  };
  const scope=t('Controls business notifications to Lark groups and employees in this environment. Email, in-app messages and manual channel tests are separate.','Mengatur notifikasi bisnis ke grup dan staf Lark di lingkungan ini. Email, pesan dalam aplikasi, dan uji kanal manual diatur terpisah.','控制本环境发往 Lark 群和员工的业务通知。邮件、站内消息和手动渠道测试单独控制。');
  const history=t('Only new events after activation may be sent. Old, simulated, failed and unknown messages are not replayed. Channel mode, policy status, credentials and recipient checks still apply.','Hanya peristiwa baru setelah pengaktifan yang dapat dikirim. Pesan lama, simulasi, gagal, dan belum pasti tidak dikirim ulang. Mode kanal, kebijakan, kredensial, dan penerima tetap diperiksa.','开启仅作用于开启后发生的新事件，不补发旧消息、模拟记录、失败或结果未知的消息。仍需渠道模式、策略启用、凭证和接收条件全部满足。');
  const close=()=>{if(!busy&&!pending){if(dirty)setConfirm('discard');else setEditing(false);}};
  return <>
    <AdminFormSection title={t('Business notifications','Notifikasi bisnis','业务通知')} variant="card" actions={data&&!failure&&<button type="button" className="crm-work-button" disabled={busy||loading||!!pending||!data.environment} onClick={()=>{
      setDraft(data.settings.enabled);setRevision(data.settings.revision);setNotice('');setEditing(true);
    }}>{t('Change mode','Ubah mode','更改模式')}</button>}>
      {failure?<AdminListState lang={lang} state={failure} onRetry={load}/>:!data?<AdminListState lang={lang} state="loading"/>:<>
        <div className="lark-business-status"><AdminStatus tone={data.settings.enabled?'info':'neutral'}>{mode(data.settings.enabled)}</AdminStatus><span className="integration-note">{environment}</span></div>
        <p className="integration-note">{scope}</p>
        <p className="integration-note">{data.settings.enabled?history:t('Business notifications are simulated only. Saved channel modes and policy status are retained.','Notifikasi bisnis hanya disimulasikan. Mode kanal dan status kebijakan tetap tersimpan.','业务通知仅记录模拟结果，不向 Lark 外发。保留各渠道模式和策略启停状态。')}</p>
        {data.settings.updatedAt&&<p className="integration-note">{t('Last changed','Terakhir diubah','最近修改')}：{formatCrmEventTime(data.settings.updatedAt)} · {data.updatedByName||data.settings.updatedBy}</p>}
      </>}
      {notice&&!editing&&<AdminFormFeedback lang={lang} state={pending?'unknown':notice==='saved'?'saved':'error'}>{messages[notice]||t('Could not save the mode.','Mode gagal disimpan.','无法保存发送模式。')}</AdminFormFeedback>}
      {pending&&<button type="button" className="crm-work-button" disabled={busy} onClick={()=>void check()}>{t('Check operation result','Periksa hasil operasi','核对操作结果')}</button>}
    </AdminFormSection>
    {editing&&data&&<AdminEditor lang={lang} light={isLight} title={t('Lark business delivery','Pengiriman bisnis Lark','Lark 业务发送')} description={environment} busy={busy} closeDisabled={!!pending} onClose={close}
      onSubmit={e=>{e.preventDefault();e.stopPropagation();if(dirty&&!pending&&!failure)setConfirm('save');}}
      footer={<><button type="button" disabled={busy||!!pending} onClick={close}>{t('Cancel','Batal','取消')}</button><button type="submit" data-primary="" disabled={!dirty||busy||loading||!!pending||!!failure||revision!==data.settings.revision}>{t('Save','Simpan','保存')}</button></>}>
      <AdminField>{t('Business sending mode','Mode pengiriman bisnis','业务发送模式')}<AdminSingleSelect lang={lang} isLight={isLight} label={t('Business sending mode','Mode pengiriman bisnis','业务发送模式')} value={draft?'live':'simulation'} disabled={busy||!!pending}
        onChange={v=>{setDraft(v==='live');setNotice('');}} options={[{value:'simulation',label:mode(false)},{value:'live',label:mode(true),disabled:data.isolated,description:data.isolated?t('Isolated fixture: simulation only','Uji terisolasi: hanya simulasi','隔离测试仅允许模拟'):undefined}]}/></AdminField>
      <p className="integration-note">{scope}</p><p className="integration-note">{history}</p>
      <p className="integration-note">{t('Stopping blocks requests that have not started. Requests already in flight cannot be recalled.','Penghentian memblokir permintaan yang belum dimulai. Permintaan yang sedang berjalan tidak dapat ditarik.','关闭会阻止尚未开始的发送；已发出的请求无法撤回。')}</p>
      {notice&&<AdminFormFeedback lang={lang} state={pending?'unknown':'error'}>{messages[notice]||t('Could not save. Your selection is retained.','Gagal menyimpan. Pilihan tetap disimpan.','无法保存，选择已保留。')}</AdminFormFeedback>}
      {revision!==data.settings.revision&&<><AdminFormSummary fields={[[t('Current saved mode','Mode tersimpan saat ini','当前已保存模式'),mode(data.settings.enabled)]]}/><button type="button" className="crm-work-button" onClick={()=>{setDraft(data.settings.enabled);setRevision(data.settings.revision);setNotice('');}}>{t('Use current configuration','Gunakan konfigurasi saat ini','使用当前配置')}</button></>}
      {pending&&<button type="button" className="crm-work-button" disabled={busy} onClick={()=>void check()}>{t('Check operation result','Periksa hasil operasi','核对操作结果')}</button>}
    </AdminEditor>}
    {confirm==='save'&&<AdminConfirmation light={isLight} busy={busy} title={draft?t('Permit live Lark delivery?','Izinkan pengiriman Lark nyata?','允许 Lark 业务实发？'):t('Switch to simulation only?','Beralih ke simulasi saja?','改为仅模拟？')}
      description={<>{environment} · {draft?history:t('Stops business messages before the next request. Saved channel modes and policy status remain unchanged.','Menghentikan pesan bisnis sebelum permintaan berikutnya. Mode kanal dan status kebijakan tetap.','将停止尚未发出的业务消息，各渠道模式和策略启停保持不变。')}</>}
      cancelLabel={t('Cancel','Batal','取消')} confirmLabel={draft?t('Permit live delivery','Izinkan pengiriman nyata','允许实发'):t('Use simulation only','Hanya simulasi','改为仅模拟')} onCancel={()=>setConfirm(undefined)} onConfirm={()=>void save()}/>}
    {confirm==='discard'&&<AdminConfirmation light={isLight} title={t('Discard changes?','Buang perubahan?','放弃修改？')} description={t('The saved mode remains unchanged.','Mode tersimpan tidak berubah.','已保存的模式保持不变。')} cancelLabel={t('Keep editing','Lanjutkan mengedit','继续编辑')} confirmLabel={t('Discard','Buang','放弃修改')}
      onCancel={()=>setConfirm(undefined)} onConfirm={()=>{setConfirm(undefined);setEditing(false);}}/>}
  </>;
}
