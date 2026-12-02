import {useEffect,useState} from 'react';
import type {CrmLanguage} from '../utils/crmLanguage';
import {metaSpendSlots,metaSyncFailureLabel,staleMetaSyncFailure,type MetaSyncSettings,type MetaSyncStatus} from '../utils/metaAdsSpend';
import {AdminFormSection,AdminFormFeedback,AdminFormSummary} from './AdminFormLayout';
import {AdminListState} from './admin/AdminList';
import {AdminRefreshAction} from './admin/AdminRefreshAction';
import {formatCrmEventTime} from '../utils/crmOperatingTime';
import {AdminStatus} from './AdminStatus';

const endpoint='/api/admin/integration-credentials/meta-spend-sync';
type State={supported:boolean;settings:MetaSyncSettings;status:MetaSyncStatus;credentialSavedAt?:string|null};
export function MetaAdsSyncPanel({lang,onBusyChange}:{lang:CrmLanguage;onBusyChange:(busy:boolean)=>void}){
  const t=(en:string,id:string,zh:string)=>lang==='zh'?zh:lang==='id'?id:en;
  const [data,setData]=useState<State>(),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[failed,setFailed]=useState<'denied'|'error'>();
  async function call(body?:object){
    const r=await fetch(endpoint,{method:body?'POST':'GET',cache:'no-store',headers:body?{'Content-Type':'application/json'}:undefined,
      ...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(body?150000:15000)});
    const result=await r.json();
    if(!r.ok)throw Object.assign(Error(result.error),{status:r.status});
    return result;
  }
  async function load(){
    try{setData(await call());setFailed(undefined);return true;}
    catch(error){const denied=[401,403].includes((error as {status?:number}).status??0);setFailed(denied?'denied':'error');if(denied)setData(undefined);return false;}
  }
  useEffect(()=>{void load();},[]);
  useEffect(()=>{onBusyChange(busy);return ()=>onBusyChange(false);},[busy,onBusyChange]);
  async function change(action:'set'|'run'){
    if(busy||!data)return;
    setBusy(true);setNotice('');
    try{
      const result=await call(action==='run'?{action}:{action,revision:data.settings.revision,enabled:!data.settings.enabled});
      const read=await load();
      setNotice(!read?'saved_read_failed':result.error?'sync_failed':result.busy?'running':'saved');
    }catch(error){
      const e=error as Error&{status?:number};
      setNotice(e.message==='credential_meta_key_required'?'key_required':e.status&&e.status<500?'rejected':'unknown');
    }finally{setBusy(false);}
  }
  const messages={
    saved:t('Updated.','Diperbarui.','已更新。'),
    saved_read_failed:t('Operation finished. Refresh to read the latest state.','Operasi selesai. Segarkan untuk membaca status terbaru.','操作已完成，请刷新读取最新状态。'),
    running:t('Another sync is running. Refresh to check its result.','Sinkronisasi lain berjalan. Segarkan untuk melihat hasilnya.','已有同步在运行，请刷新核对结果。'),
    key_required:t('Verify and save the Meta token first.','Verifikasi dan simpan token Meta terlebih dahulu.','请先核验并保存 Meta Token。'),
    rejected:t('Settings changed or access was denied. Refresh before trying again.','Pengaturan berubah atau akses ditolak. Segarkan sebelum mencoba lagi.','配置已变更或无权操作，请刷新后核对。'),
    unknown:t('Outcome unknown. Refresh before retrying.','Hasil belum pasti. Segarkan sebelum mencoba lagi.','结果待确认，请先刷新核对，不要重复提交。'),
    sync_failed:t('Sync failed. Previously saved reports are retained.','Sinkronisasi gagal. Laporan sebelumnya tetap disimpan.','同步失败，已保存的报表保持不变。'),
  };
  const status=data?.status;
  return <AdminFormSection title={t('Spend synchronization','Sinkronisasi belanja','实花同步')} variant="card" actions={<>
    <AdminRefreshAction label={t('Refresh','Segarkan','刷新')} loading={busy} onClick={()=>void load()}/>
    {data?.supported&&<>
      <button type="button" disabled={busy||notice==='unknown'} onClick={()=>void change('set')}>
        {data.settings.enabled?t('Pause scheduled sync','Jeda sinkronisasi terjadwal','暂停定时同步'):t('Enable scheduled sync','Aktifkan sinkronisasi terjadwal','启用定时同步')}</button>
      <button type="button" data-primary disabled={busy||notice==='unknown'} onClick={()=>void change('run')}>{t('Sync now','Sinkronkan sekarang','立即同步')}</button>
    </>}
  </>}>
    {failed&&<AdminListState lang={lang} state={failed} onRetry={load}/>}
    {!data&&!failed&&<AdminListState lang={lang} state="loading"/>}
    {data&&<>
      <AdminFormSummary fields={[
        [t('Scheduled sync','Sinkronisasi terjadwal','定时同步'),<AdminStatus tone={data.settings.enabled?'success':'neutral'}>{data.settings.enabled?t('Enabled','Aktif','已启用'):t('Paused','Dijeda','未启用')}</AdminStatus>],
        [t('Schedule (WIB)','Jadwal (WIB)','同步时间（WIB）'),metaSpendSlots.join(' · ')],
        [t('Latest successful sync','Sinkronisasi terakhir berhasil','最近成功同步'),status?.lastSuccessAt?formatCrmEventTime(status.lastSuccessAt):'—'],
        [t('Reports through (WIB)','Laporan sampai (WIB)','数据截至（WIB）'),status?.through??'—'],
        [t('Last result','Hasil terakhir','最近结果'),status?.state==='running'?t('Running','Berjalan','运行中'):status?.state==='failed'?messages.sync_failed:
          status?.state==='success'?t('Succeeded','Berhasil','成功'):t('Not run','Belum berjalan','尚未运行')],
      ]}/>
      {!data.supported&&<p>{t('Scheduled sync is available on local 3000, company test and production only.','Sinkronisasi terjadwal hanya tersedia di lokal 3000, lingkungan uji perusahaan, dan produksi.','仅在本地 3000、公司 test 和生产开放定时同步。')}</p>}
      <p>{t('First run: seven complete WIB days. Later runs refresh the last three days and catch up missed days. No CRM conversion costs are calculated.',
        'Pertama: tujuh hari WIB lengkap. Berikutnya memperbarui tiga hari terakhir dan mengejar hari yang terlewat. Biaya konversi CRM tidak dihitung.',
        '首次同步最近 7 个完整 WIB 日；之后重取最近 3 天并补齐漏跑日期。不计算 CRM 转化成本。')}</p>
      {status?.error&&(staleMetaSyncFailure(status,data.credentialSavedAt)
        ?<p>{t('The token was verified after the last sync. Sync now or wait for the next scheduled run.',
          'Token diverifikasi setelah sinkronisasi terakhir. Sinkronkan sekarang atau tunggu jadwal berikutnya.',
          'Token 已在上次同步后重新核验，可立即同步或等待下次定时同步。')}</p>
        :<AdminFormFeedback lang={lang} state="error">{metaSyncFailureLabel(status.error,lang)}</AdminFormFeedback>)}
    </>}
    {(busy||notice)&&<AdminFormFeedback lang={lang} state={busy?'saving':notice==='saved'?'saved':['unknown','saved_read_failed','running'].includes(notice)?'unknown':'error'}>
      {busy?t('Synchronizing…','Menyinkronkan…','正在处理…'):messages[notice as keyof typeof messages]}</AdminFormFeedback>}
    {notice==='unknown'&&<button type="button" onClick={async()=>{if(await load())setNotice('');}}>{t('Read current state','Baca status saat ini','读取当前状态')}</button>}
  </AdminFormSection>;
}
