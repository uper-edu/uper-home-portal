import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Save,RotateCcw,MessagesSquare,SearchCheck} from 'lucide-react';
import {AdminTopicHeader} from './admin/AdminTopicHeader';
import {AdminPageAction} from './admin/AdminPageAction';
import {AdminRefreshAction} from './admin/AdminRefreshAction';
import {AdminConfirmation} from './admin/AdminConfirmation';
import {AdminListState} from './admin/AdminList';
import {AdminSingleSelect} from './admin/AdminSingleSelect';
import {AdminDisclosure} from './admin/AdminDisclosure';
import {AdminForm,AdminField,AdminRequiredNote} from './AdminForm';
import {AdminFormSection,AdminFormGrid,AdminFormSummary,AdminFormFeedback,type AdminFeedbackState} from './AdminFormLayout';
import type {CrmLanguage} from '../utils/crmLanguage';
import {emptyWhatsAppSettings,type WhatsAppSettings} from '../utils/whatsapp';
import {whatsappNotice} from '../utils/whatsappNotices';

export function WhatsAppIntegrationPanel({lang,isLight,onDraftChange,onBusyChange,credential}:{lang:CrmLanguage;isLight:boolean;onDraftChange:(v:boolean)=>void;onBusyChange:(v:boolean)=>void;credential:(revision:number,onChanged:()=>void)=>ReactNode}){
  const t=(en:string,id:string,zh:string)=>lang==='zh'?zh:lang==='id'?id:en;
  const [environment,setEnvironment]=useState('');
  const [credentialConfigured,setCredentialConfigured]=useState(false);
  const [saved,setSaved]=useState<WhatsAppSettings>(),[draft,setDraft]=useState(emptyWhatsAppSettings());
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[readFailure,setReadFailure]=useState<'error'|'denied'>();
  const [pending,setPending]=useState(''),[feedback,setFeedback]=useState<AdminFeedbackState>(),[discard,setDiscard]=useState(false),[templateCount,setTemplateCount]=useState<number>();
  const form=useRef<HTMLFormElement>(null),changed=!!saved&&JSON.stringify(saved)!==JSON.stringify(draft),changedRef=useRef(changed);changedRef.current=changed;
  useEffect(()=>{onDraftChange(changed||!!pending);return()=>onDraftChange(false);},[changed,pending,onDraftChange]);
  useEffect(()=>{onBusyChange(busy);return()=>onBusyChange(false);},[busy,onBusyChange]);
  async function load(){
    setLoading(true);
    try{
      const r=await fetch('/api/admin/whatsapp',{cache:'no-store'}),data=await r.json();
      if(!r.ok){if(r.status===401||r.status===403){setSaved(undefined);setDraft(emptyWhatsAppSettings());setReadFailure('denied');}else setReadFailure('error');throw Error(data.error);}
      setEnvironment(data.environment);setCredentialConfigured(data.credentialConfigured===true);setSaved(data.settings);if(!changedRef.current)setDraft(data.settings);setReadFailure(undefined);setError('');
    }catch(e){setReadFailure(current=>current??'error');setError((e as Error).message);}finally{setLoading(false);}
  }
  useEffect(()=>{void load();},[]);
  async function save(){
    if(busy||pending||!saved||readFailure)return;
    setBusy(true);setError('');setFeedback('saving');const requestId=crypto.randomUUID();
    try{
      const r=await fetch('/api/admin/whatsapp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId,settings:draft}),signal:AbortSignal.timeout(20000)}),data=await r.json();
      if(!r.ok){if(r.status>=500)setPending(requestId);setFeedback(r.status>=500?'unknown':'error');throw Error(data.error);}
      setSaved(data.settings);setDraft(data.settings);setFeedback('saved');await load();
    }catch(e){if((e as Error).name==='TimeoutError'||e instanceof TypeError){setPending(requestId);setFeedback('unknown');}else setFeedback(current=>current==='unknown'?'unknown':'error');setError((e as Error).message);}
    finally{setBusy(false);}
  }
  async function reconcile(){
    if(busy||!pending)return;setBusy(true);
    try{const r=await fetch('/api/admin/whatsapp/results/'+pending,{cache:'no-store'}),data=await r.json();if(!r.ok)throw Error(data.error);setSaved(data.settings);setDraft(data.settings);setPending('');setError('');setFeedback('saved');}catch(e){setError((e as Error).message);setFeedback('unknown');}finally{setBusy(false);}
  }
  async function syncTemplates(){
    setBusy(true);setError('');setFeedback(undefined);
    try{const r=await fetch('/api/admin/whatsapp/templates/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}),data=await r.json();if(!r.ok)throw Error(data.error);setTemplateCount(data.count);}
    catch(e){setError((e as Error).message);setFeedback('error');}finally{setBusy(false);}
  }
  const blocked=busy||loading||!!pending||!!readFailure;
  const edit=(key:keyof WhatsAppSettings,value:unknown)=>{setDraft(current=>({...current,[key]:value}));setError('');setFeedback(undefined);};
  const field=(key:keyof WhatsAppSettings,label:string,fullWidth=false,required=false)=><AdminField key={key} required={required} data-admin-full-width={fullWidth||undefined}>{label}<input className="admin-text-input" value={String(draft[key])} disabled={blocked} maxLength={key==='displayNumber'?64:100} onChange={e=>edit(key,e.target.value)}/></AdminField>;
  const requiredConnection=draft.mode!=='simulation';
  return <div className="integration-settings-body" data-admin-form="">
    <AdminTopicHeader isLight={isLight} title={<>WhatsApp{saved&&<AdminRequiredNote lang={lang} inline/>}</>}
      subtitle={t('Configure the Cloud API account, delivery and encrypted credentials.','Atur akun Cloud API, pengiriman, dan kredensial terenkripsi.','配置 Cloud API 账号、发送方式和加密凭证。')}
      actions={readFailure!=='denied'&&<>
        <AdminRefreshAction label={t('Refresh','Segarkan','刷新')} loading={loading} disabled={busy||!!pending} onClick={()=>void load()}/>
        {changed&&!pending&&<AdminPageAction icon={RotateCcw} label={t('Discard changes','Batalkan perubahan','放弃修改')} disabled={blocked} onClick={()=>setDiscard(true)}/>}
        {pending?<AdminPageAction icon={SearchCheck} label={t('Check save result','Periksa hasil simpan','查询保存结果')} variant="primary" disabled={busy} onClick={()=>void reconcile()}/>:
          saved&&<AdminPageAction icon={Save} label={t('Save','Simpan','保存')} variant="primary" loading={busy&&feedback==='saving'} disabled={blocked||!changed} onClick={()=>form.current?.requestSubmit()}/>}
      </>}/>
    {(!saved||readFailure)&&<AdminListState lang={lang} state={readFailure??'loading'} onRetry={()=>void load()}/>}
    {saved&&!readFailure&&<>
      {(feedback||error)&&<AdminFormFeedback lang={lang} state={pending?'unknown':feedback??'error'}>{error?whatsappNotice(error,lang):undefined}</AdminFormFeedback>}
      <AdminForm ref={form} lang={lang} onSubmit={(e:React.FormEvent)=>{e.preventDefault();void save();}} className="integration-settings-body">
        <AdminFormSection title={t('Account and number','Akun dan nomor','账号与号码')} variant="card">
          <AdminFormGrid>
            {field('businessId','Business portfolio ID',false,requiredConnection)}
            {field('appId','Meta App ID',false,requiredConnection)}
            {field('wabaId','WhatsApp Business Account ID',false,requiredConnection)}
            {field('phoneNumberId','Phone Number ID',false,requiredConnection)}
            {field('displayNumber',t('Display number','Nomor tampilan','显示号码'))}
            {field('apiVersion',t('Graph API version','Versi Graph API','Graph API 版本'),false,true)}
            {field('enrollmentOrigin',t('Enrollment website origin','Asal situs pendaftaran','报名网站地址'),true,true)}
          </AdminFormGrid>
        </AdminFormSection>
        <AdminFormSection title={t('Website WhatsApp entry','Tautan WhatsApp situs','官网 WhatsApp 入口')} variant="card"
          description={t('Controls public website links only. Does not change API delivery, existing conversations or the number in sent emails.','Hanya mengatur tautan situs publik. Tidak mengubah pengiriman API, percakapan lama, atau nomor dalam email terkirim.','只决定官网入口去向，不改变 API 发送方式、已有会话或已发送邮件中的号码。')}>
          <AdminSingleSelect label={t('Destination number','Nomor tujuan','目标号码')} value={draft.websiteDestination??'legacy'} options={[
            {value:'legacy',label:t('Existing hotline · +62 811-1661-2062','Hotline lama · +62 811-1661-2062','现有热线 · +62 811-1661-2062')},
            {value:'cloud_api',label:t('Configured Cloud API number','Nomor Cloud API yang dikonfigurasi','当前配置的 Cloud API 号码'),disabled:!draft.phoneNumberId||!draft.displayNumber,description:draft.displayNumber||t('Configure the API number first','Konfigurasikan nomor API dahulu','请先配置 API 号码')},
          ]} onChange={value=>edit('websiteDestination',value)} lang={lang} isLight={isLight} disabled={blocked}/>
        </AdminFormSection>
        <AdminFormSection title={t('Delivery and webhook','Pengiriman dan webhook','发送与回调')} variant="card"
          description={t('Simulation does not send messages. Saving credentials does not enable delivery.','Simulasi tidak mengirim pesan. Menyimpan kredensial tidak mengaktifkan pengiriman.','仅模拟不发送消息；保存凭证不会启用发送。')}>
          <AdminSingleSelect label={t('Delivery mode','Mode pengiriman','发送模式')} value={draft.mode} options={[
            {value:'simulation',label:t('Simulate only','Hanya simulasi','仅模拟')},
            {value:'test',label:t('Allowlisted test recipients','Penerima uji yang diizinkan','限定测试收件人')},
            {value:'live',label:t('Production delivery','Pengiriman produksi','正式发送'),disabled:environment!=='prod',description:environment!=='prod'?t('Available only in production','Hanya tersedia di produksi','仅生产环境可用'):undefined},
          ]} onChange={v=>edit('mode',v)} lang={lang} isLight={isLight} disabled={blocked}/>
          {(draft.mode==='test')&&<AdminField required={draft.mode==='test'}>{t('Allowed test recipients (one ID per line)','Penerima uji yang diizinkan (satu ID per baris)','允许测试的收件人（每行一个 ID）')}<textarea className="admin-text-input" value={draft.testRecipients.join('\n')} disabled={blocked} onChange={e=>edit('testRecipients',e.target.value.split('\n').filter(Boolean))}/></AdminField>}
          <AdminFormSummary fields={[[t('Webhook address','Alamat webhook','Webhook 地址'),<code>{location.origin}/api/integrations/whatsapp/webhook</code>,'wide']]}/>
          <p className="integration-note">{t('Meta requires a public HTTPS webhook. This localhost address is for local configuration only.','Meta memerlukan webhook HTTPS publik. Alamat localhost ini hanya untuk konfigurasi lokal.','Meta 回调需要公网 HTTPS 地址；当前 localhost 地址仅用于本地配置。')}</p>
        </AdminFormSection>
        <AdminDisclosure heading={t('Messaging conversions','Konversi perpesanan','消息转化回传')} density="compact">
          <p className="integration-note">{t('Use a Dataset associated with this WABA. Website events and ad groups are unchanged.','Gunakan Dataset yang terkait dengan WABA ini. Peristiwa situs dan grup iklan tidak berubah.','使用与本 WABA 关联的数据源；网站事件和广告组保持不变。')}</p>
          <AdminFormGrid>
            {field('messagingDatasetId',t('Messaging Dataset ID','ID Dataset perpesanan','消息转化 Dataset ID'))}
            {field('pageId','Facebook Page ID')}
            {field('messagingTestCode',t('CAPI test event code','Kode peristiwa uji CAPI','CAPI 测试事件代码'),true)}
          </AdminFormGrid>
        </AdminDisclosure>
      </AdminForm>
      {credential(saved.revision,()=>void load())}
      <AdminFormSection title={t('Approved message templates','Templat pesan yang disetujui','获批消息模板')} variant="card"
        actions={<AdminRefreshAction label={t('Refresh templates','Perbarui templat','刷新模板')} loading={busy&&feedback!=='saving'} disabled={blocked||changed||!saved.wabaId||!saved.appId||!credentialConfigured} onClick={()=>void syncTemplates()}/>}
        description={t('Reads template status from Meta. Does not create templates or send messages.','Membaca status templat dari Meta. Tidak membuat templat atau mengirim pesan.','从 Meta 读取模板状态，不创建模板、不发送消息。')}>
        {templateCount===undefined?<p className="integration-note">{credentialConfigured?t('Templates have not been read yet.','Templat belum dibaca.','尚未读取模板。'):t('Save the account and credentials before refreshing.','Simpan akun dan kredensial sebelum memperbarui.','保存账号和凭证后，可刷新获批模板。')}</p>:<AdminFormSummary fields={[[t('Templates read','Templat dibaca','已读取模板'),templateCount]]}/>}
      </AdminFormSection>
      <AdminPageAction href="/crm?tab=whatsapp" icon={MessagesSquare} label={t('Open shared inbox','Buka kotak masuk bersama','打开共享收件箱')}/>
    </>}
    {discard&&<AdminConfirmation light={isLight} title={t('Discard unsaved changes?','Buang perubahan yang belum disimpan?','放弃未保存修改？')}
      description={t('The saved account, credentials and delivery mode will remain unchanged.','Akun, kredensial, dan mode pengiriman tersimpan tidak berubah.','已保存的账号、凭证和发送方式保持不变。')}
      cancelLabel={t('Keep editing','Lanjutkan pengeditan','继续编辑')} confirmLabel={t('Discard changes','Batalkan perubahan','放弃修改')}
      onCancel={()=>setDiscard(false)} onConfirm={()=>{if(saved)setDraft(saved);setDiscard(false);setError('');setFeedback(undefined);}}/>}
  </div>;
}
