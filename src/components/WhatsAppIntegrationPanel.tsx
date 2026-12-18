import {reportRequestFailure} from '../services/clientDiagnostics';
import {enrollmentWhatsAppDefaults,enrollmentNoticeTemplateBody,type EnrollmentNoticeLanguage} from '../utils/enrollmentWhatsAppNotifications';
import {parseWhatsAppTestRecipients} from '../utils/whatsappRecipients';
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
import {AdminFormSection,AdminFormGrid,AdminFormFeedback,type AdminFeedbackState} from './AdminFormLayout';
import {WhatsAppTemplateList,type TemplatePreview} from './WhatsAppTemplateList';
import type {CrmLanguage} from '../utils/crmLanguage';
import {defaultWorkerConcurrency,emptyWhatsAppSettings,waIdPattern,workerLimits,type WhatsAppSettings} from '../utils/whatsapp';
import {whatsappNotice} from '../utils/whatsappNotices';

export function WhatsAppIntegrationPanel({lang,isLight,onDraftChange,onBusyChange,credential}:{lang:CrmLanguage;isLight:boolean;onDraftChange:(v:boolean)=>void;onBusyChange:(v:boolean)=>void;credential:(revision:number,onChanged:()=>void,accountReady:boolean)=>ReactNode}){
  const t=(en:string,id:string,zh:string)=>lang==='zh'?zh:lang==='id'?id:en;
  const [environment,setEnvironment]=useState('');
  const [recipientText,setRecipientText]=useState('');
  const [enrollmentTemplates,setEnrollmentTemplates]=useState<TemplatePreview[]>([]);
  const [credentialConfigured,setCredentialConfigured]=useState(false);
  const [saved,setSaved]=useState<WhatsAppSettings>(),[draft,setDraft]=useState(emptyWhatsAppSettings());
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[readFailure,setReadFailure]=useState<'error'|'denied'>();
  const [pending,setPending]=useState(''),[feedback,setFeedback]=useState<AdminFeedbackState>(),[discard,setDiscard]=useState(false),[syncFailed,setSyncFailed]=useState(false);
  const form=useRef<HTMLFormElement>(null),changed=!!saved&&JSON.stringify(saved)!==JSON.stringify(draft),changedRef=useRef(changed);changedRef.current=changed;
  useEffect(()=>{onDraftChange(changed||!!pending);return()=>onDraftChange(false);},[changed,pending,onDraftChange]);
  useEffect(()=>{onBusyChange(busy);return()=>onBusyChange(false);},[busy,onBusyChange]);
  async function load(afterSync=false){
    setLoading(true);
    try{
      const r=await fetch('/api/admin/whatsapp',{cache:'no-store'}),data=await r.json();
      if(!r.ok){if(r.status===401||r.status===403){setEnrollmentTemplates([]);setSaved(undefined);setDraft(emptyWhatsAppSettings());setRecipientText('');setReadFailure('denied');return;}throw Error(data.error);}
      setSyncFailed(false);
      setEnrollmentTemplates(data.enrollmentTemplates??[]);setEnvironment(data.environment);setCredentialConfigured(data.credentialConfigured===true);setSaved(data.settings);if(!changedRef.current){setDraft(data.settings);setRecipientText(data.settings.testRecipients.join('\n'));}setReadFailure(undefined);setError('');
    }catch(e){reportRequestFailure(e);if(afterSync)setSyncFailed(true);else{setReadFailure(current=>current??'error');setError((e as Error).message);}}finally{setLoading(false);}
  }
  useEffect(()=>{void load();},[]);
  async function save(){
    if(busy||pending||!saved||readFailure)return;
    if(!draft.adPrefilledMessage.trim()||draft.adPrefilledMessage.length>80){setError('whatsapp_ad_prefill_invalid');setFeedback('error');return;}
    if(draft.testRecipients.length>30||draft.testRecipients.some(v=>!waIdPattern.test(v))){setError('whatsapp_test_recipients_invalid');setFeedback('error');return;}
    setBusy(true);setError('');setFeedback('saving');const requestId=crypto.randomUUID();
    try{
      const r=await fetch('/api/admin/whatsapp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId,settings:draft}),signal:AbortSignal.timeout(20000)}),data=await r.json();
      if(!r.ok){if(r.status>=500)setPending(requestId);setFeedback(r.status>=500?'unknown':'error');throw Error(data.error);}
      setSaved(data.settings);setDraft(data.settings);setRecipientText(data.settings.testRecipients.join('\n'));setFeedback('saved');await load();
    }catch(e){reportRequestFailure(e);if((e as Error).name==='TimeoutError'||e instanceof TypeError){setPending(requestId);setFeedback('unknown');}else setFeedback(current=>current==='unknown'?'unknown':'error');setError((e as Error).message);}
    finally{setBusy(false);}
  }
  async function reconcile(){
    if(busy||!pending)return;setBusy(true);
    try{const r=await fetch('/api/admin/whatsapp/results/'+pending,{cache:'no-store'}),data=await r.json();if(!r.ok)throw Error(data.error);setSaved(data.settings);setDraft(data.settings);setRecipientText(data.settings.testRecipients.join('\n'));setPending('');setError('');setFeedback('saved');}catch(e){reportRequestFailure(e);setError((e as Error).message);setFeedback('unknown');}finally{setBusy(false);}
  }
  async function syncTemplates(){
    setBusy(true);setError('');setFeedback(undefined);
    setSyncFailed(false);
    try{
      const response=await fetch('/api/admin/whatsapp/templates/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
      if(response.status===401||response.status===403){setEnrollmentTemplates([]);setSaved(undefined);setReadFailure('denied');return;}
      if(!response.ok)throw Error('whatsapp_template_read_failed');
      await load(true);
    }catch(error){reportRequestFailure(error);setSyncFailed(true);}finally{setBusy(false);}
  }
  const blocked=busy||loading||!!pending||!!readFailure;
  const edit=(key:keyof WhatsAppSettings,value:unknown)=>{setDraft(current=>({...current,[key]:value}));setError('');setFeedback(undefined);};
  const field=(key:keyof WhatsAppSettings,label:string,fullWidth=false,required=false)=><AdminField key={key} required={required} data-admin-full-width={fullWidth||undefined}>{label}<input className="admin-text-input" value={String(draft[key])} disabled={blocked} maxLength={key==='adPrefilledMessage'?80:key==='displayNumber'?64:100} onChange={e=>edit(key,e.target.value)}/></AdminField>;
  const accountReady=!!(saved?.appId&&saved.wabaId&&saved.phoneNumberId)&&
    saved.businessId===draft.businessId&&saved.appId===draft.appId&&saved.wabaId===draft.wabaId&&saved.phoneNumberId===draft.phoneNumberId;
  const requiredConnection=draft.mode!=='simulation';
  const enrollmentNotices=draft.enrollmentNotices??enrollmentWhatsAppDefaults();
  const selectedTemplateReady=enrollmentTemplates.some(item=>item.compatible&&Object.values(enrollmentNotices.templates).some(value=>value.name===item.name&&value.language===item.language));
  const updateEnrollmentTemplate=(language:EnrollmentNoticeLanguage,value:string)=>{const [name,code]=value.split('|');edit('enrollmentNotices',{...enrollmentNotices,templates:{...enrollmentNotices.templates,[language]:{name,language:code}}});};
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
          description={t('Select the number for NEW website enquiries. Existing API enquiries return to their original API number. Native Meta ad destinations are configured in Meta.','Pilih nomor untuk konsultasi BARU dari situs. Konsultasi API yang sudah ada kembali ke nomor API semula. Tujuan iklan Meta langsung diatur di Meta.','只决定网页新咨询的去向；已有API咨询优先返回原API号码。Meta直达广告的目的号码在Meta中配置。')}>
          <AdminSingleSelect label={t('Destination number','Nomor tujuan','目标号码')} value={draft.websiteDestination??'legacy'} options={[
            {value:'legacy',label:t('Business App · +62 811-1661-2062','Business App · +62 811-1661-2062','Business App旧号 · +62 811-1661-2062')},
            {value:'cloud_api',label:t('Configured Cloud API number','Nomor Cloud API yang dikonfigurasi','当前配置的 Cloud API 号码'),disabled:!draft.phoneNumberId||!draft.displayNumber,description:draft.displayNumber||t('Configure the API number first','Konfigurasikan nomor API dahulu','请先配置 API 号码')},
          ]} onChange={value=>edit('websiteDestination',value)} lang={lang} isLight={isLight} disabled={blocked}/>
        </AdminFormSection>
        <AdminFormSection title={t('Message delivery','Pengiriman pesan','消息发送')} variant="card"
          description={t('Simulation does not send messages. Saving credentials does not enable delivery.','Simulasi tidak mengirim pesan. Menyimpan kredensial tidak mengaktifkan pengiriman.','仅模拟不发送消息；保存凭证不会启用发送。')}>
          <AdminSingleSelect label={t('Delivery mode','Mode pengiriman','发送模式')} value={draft.mode} options={[
            {value:'simulation',label:t('Simulate only','Hanya simulasi','仅模拟')},
            {value:'test',label:t('Allowlisted test recipients','Penerima uji yang diizinkan','限定测试收件人')},
            {value:'live',label:t('Production delivery','Pengiriman produksi','正式发送'),disabled:environment!=='prod',description:environment!=='prod'?t('Available only in production','Hanya tersedia di produksi','仅生产环境可用'):undefined},
          ]} onChange={v=>edit('mode',v)} lang={lang} isLight={isLight} disabled={blocked}/>
          {(draft.mode==='test')&&<AdminField required={draft.mode==='test'}>{t('Allowed test recipients (commas or new lines)','Penerima uji yang diizinkan (pisahkan dengan koma atau baris baru)','允许测试的收件人（逗号或换行分隔）')}<textarea className="admin-text-input" value={recipientText} disabled={blocked} onChange={e=>{setRecipientText(e.target.value);edit('testRecipients',parseWhatsAppTestRecipients(e.target.value));}}/><small>{t('Phone numbers need a country code without +, spaces or dashes. Commas and new lines are supported.','Nomor harus memakai kode negara tanpa +, spasi, atau tanda hubung. Pisahkan dengan koma atau baris baru.','手机号请带国家号，不加 +、空格或横线；支持逗号或换行。')}</small></AdminField>}
        </AdminFormSection>
        <AdminFormSection title={t('AI capacity','Kapasitas AI','AI 处理能力')} variant="card"
          description={t(`Default: ${defaultWorkerConcurrency} per worker process. Check queue time, database capacity and provider limits before increasing.`,`Default ${defaultWorkerConcurrency} per proses. Periksa antrean, kapasitas basis data dan batas penyedia sebelum menaikkan.`,`每个 Worker 进程默认并发 ${defaultWorkerConcurrency}。调高前请检查排队时间、数据库余量和模型限流情况。`)}>
          <AdminSingleSelect label={t('Concurrent WhatsApp tasks','Tugas WhatsApp bersamaan','WhatsApp 并发任务数')} value={String(draft.workerConcurrency??defaultWorkerConcurrency)} options={workerLimits.map(limit=>({value:String(limit),label:String(limit)}))} onChange={value=>edit('workerConcurrency',Number(value))} lang={lang} isLight={isLight} disabled={blocked}/>
        </AdminFormSection>
        <AdminFormSection title={t('AI template messages','Pesan templat AI','AI模板自动发送')} variant="card"
          description={t('Controls AI-originated approved templates only. Proactive follow-up scenarios are not enabled yet; this switch does not schedule contact.','Hanya mengatur templat disetujui yang dikirim AI. Skenario tindak lanjut proaktif belum diaktifkan; sakelar ini tidak menjadwalkan kontak.','只控制AI发送获批模板的权限。主动跟进场景尚未启用，此开关不会安排联系客户。')}>
          <AdminField><span className="flex-1">{t('Allow AI to send approved templates','Izinkan AI mengirim templat disetujui','允许AI自动发送模板')}</span><input className="admin-switch" type="checkbox" role="switch" aria-label={t('AI automatic template sending','Pengiriman templat otomatis oleh AI','AI自动模板发送')} checked={draft.aiTemplateSendingEnabled===true} disabled={blocked} onChange={event=>edit('aiTemplateSendingEnabled',event.target.checked)}/><span className="crm-work-muted">{draft.aiTemplateSendingEnabled?t('On','Aktif','开启'):t('Off','Nonaktif','关闭')}</span></AdminField>
          <p className="integration-note">{t('Off by default. Delivery still checks template approval, contact restrictions, human handling and account delivery mode. Manual templates and enrollment notices use their own controls.','Nonaktif secara bawaan. Pengiriman tetap memeriksa persetujuan templat, batasan kontak, penanganan staf, dan mode akun. Templat manual serta notifikasi pendaftaran tetap terpisah.','默认关闭。发送前仍核对模板获批状态、停联限制、人工接待状态和账号发送模式；人工模板及报名通知沿用各自设置。')}</p>
        </AdminFormSection>
        <AdminFormSection title={t('Enrollment updates','Pembaruan pendaftaran','报名进展通知')} variant="card"
          description={t('Payment progress and important changes for each opted-in order. Email is retained. No promotions or old-notice replay.','Progres pembayaran dan perubahan penting untuk pesanan yang disetujui. Email tetap dikirim. Tanpa promosi atau pengiriman ulang notifikasi lama.','只向已确认接收的订单联系人发送付款进展和重要变更，保留邮件，不含促销、不补发历史通知。')}>
          <AdminSingleSelect label={t('Enrollment notifications','Notifikasi pendaftaran','报名通知')} value={enrollmentNotices.enabled?'enabled':'disabled'} options={[
            {value:'disabled',label:t('Off','Nonaktif','关闭')},
            {value:'enabled',label:t('Use the current delivery mode','Ikuti mode pengiriman saat ini','按当前发送模式发送'),disabled:!selectedTemplateReady,description:!selectedTemplateReady?t('Select at least one compatible approved template first','Pilih minimal satu templat disetujui yang sesuai','请先选择至少一个格式匹配的获批模板'):undefined},
          ]} onChange={value=>edit('enrollmentNotices',{...enrollmentNotices,enabled:value==='enabled'})} lang={lang} isLight={isLight} disabled={blocked}/>
          <p className="integration-note">{t('Uses the account delivery mode and test recipients above. Does not change automatic or staff handling. After 24 hours without a new customer message, delivery requires an approved template in that language.','Mengikuti mode akun dan penerima uji di atas. Tidak mengubah penanganan otomatis atau staf. Setelah 24 jam tanpa pesan baru dari pelanggan, pengiriman memerlukan templat yang disetujui dalam bahasa tersebut.','沿用上方发送模式和测试名单，不改变自动／人工接待。距客户上次来信满 24 小时后，缺少对应语言的获批模板就不发送。')}</p>
          <AdminDisclosure heading={t('Notification templates','Templat notifikasi','通知模板')} density="compact">
            <AdminFormGrid>{(['en','id','zh'] as const).map(language=>{
              const current=enrollmentNotices.templates[language],value=current.name+'|'+current.language;
              const choices=enrollmentTemplates.filter(item=>item.compatible&&item.language.startsWith(language));
              const options=choices.map(item=>({value:item.name+'|'+item.language,label:item.name+' · '+item.language}));
              if(!options.some(item=>item.value===value))options.unshift({value,label:current.name+' · '+current.language,...{disabled:true,description:t('Not synced or incompatible','Belum disinkronkan atau tidak sesuai','未同步或格式不匹配')}} as any);
              return <AdminSingleSelect key={language} label={language==='en'?t('English template','Templat Inggris','英文模板'):language==='id'?t('Indonesian template','Templat Indonesia','印尼文模板'):t('Chinese template','Templat Mandarin','中文模板')} value={value} options={options} onChange={value=>updateEnrollmentTemplate(language,value)} lang={lang} isLight={isLight} disabled={blocked}/>;
            })}</AdminFormGrid>
            <p className="integration-note">{t('Create Utility templates in Meta with the exact body and one URL button below, then refresh templates here. This page does not submit templates or send a test.','Buat templat Utility di Meta dengan isi persis dan satu tombol URL berikut, lalu perbarui templat di sini. Halaman ini tidak mengajukan templat atau mengirim uji.','在 Meta 创建交易服务（Utility）模板，正文和一个网址按钮须符合下方格式，审核后在本页刷新模板。本页不提交模板、不发送测试消息。')}</p>
            <textarea className="admin-text-input" aria-label={t('Template body reference','Referensi isi templat','模板正文参考')} readOnly rows={6} value={enrollmentNoticeTemplateBody[lang]}/>
            <p><code>{draft.enrollmentOrigin+'/go/enrollment/notice/{{1}}'}</code></p>
          </AdminDisclosure>
        </AdminFormSection>
        <AdminDisclosure heading={t('Messaging conversions','Konversi perpesanan','消息转化回传')} density="compact">
          <p className="integration-note">{t('Use a Dataset associated with this WABA. Website events and ad groups are unchanged.','Gunakan Dataset yang terkait dengan WABA ini. Peristiwa situs dan grup iklan tidak berubah.','使用与本 WABA 关联的数据源；网站事件和广告组保持不变。')}</p>
          <p className="integration-note">{t('Use the same neutral greeting in every ad, e.g. Hi. This text alone does not count as a lead. Saving here does not edit Meta ads.','Gunakan sapaan netral yang sama di semua iklan, misalnya Hi. Sapaan ini saja tidak dihitung sebagai prospek. Menyimpan di sini tidak mengubah iklan Meta.','请与所有广告的预填消息保持一致，例如 Hi。单独发送这句问候不计为获客。此处保存不会修改 Meta 广告。')}</p>
          <AdminFormGrid>
            {field('adPrefilledMessage',t('Default ad pre-filled message','Pesan bawaan iklan','广告默认预填消息'),true,true)}
            {field('messagingDatasetId',t('Messaging Dataset ID','ID Dataset perpesanan','消息转化 Dataset ID'))}
            {field('pageId','Facebook Page ID')}
            {field('messagingTestCode',t('CAPI test event code','Kode peristiwa uji CAPI','CAPI 测试事件代码'),true)}
          </AdminFormGrid>
        </AdminDisclosure>
      </AdminForm>
      {!accountReady&&<p className="integration-note" role="status">{t('Save the account and number before editing messaging credentials.',
        'Simpan akun dan nomor sebelum mengedit kredensial pesan.','请先保存账号与号码，再设置消息收发凭证。')}</p>}
      {credential(saved.revision,()=>void load(),accountReady&&!blocked)}
      <AdminFormSection titleId="whatsapp-approved-templates" title={t('Message templates','Templat pesan','消息模板')} variant="card"
        actions={<AdminRefreshAction label={t('Refresh templates','Perbarui templat','刷新模板')} loading={busy&&feedback!=='saving'} disabled={blocked||changed||!saved.wabaId||!saved.appId||!credentialConfigured} onClick={()=>void syncTemplates()}/>}
        description={t('Reads template status from Meta. Does not create templates or send messages.','Membaca status templat dari Meta. Tidak membuat templat atau mengirim pesan.','从 Meta 读取模板状态，不创建模板、不发送消息。')}>
        {syncFailed&&<p role="alert">{t('Refresh failed. Showing the previous list.','Gagal memperbarui. Daftar sebelumnya tetap ditampilkan.','刷新失败，仍显示上次读取的模板。')}</p>}
        <WhatsAppTemplateList lang={lang} templates={enrollmentTemplates}/>
        {!credentialConfigured&&<p className="integration-note">{t('Save the account and credentials before refreshing.','Simpan akun dan kredensial sebelum memperbarui.','保存账号和凭证后可刷新模板。')}</p>}
      </AdminFormSection>
      <AdminPageAction href="/crm?tab=whatsapp" icon={MessagesSquare} label={t('Open shared inbox','Buka kotak masuk bersama','打开共享收件箱')}/>
    </>}
    {discard&&<AdminConfirmation light={isLight} title={t('Discard unsaved changes?','Buang perubahan yang belum disimpan?','放弃未保存修改？')}
      description={t('The saved account, credentials and delivery mode will remain unchanged.','Akun, kredensial, dan mode pengiriman tersimpan tidak berubah.','已保存的账号、凭证和发送方式保持不变。')}
      cancelLabel={t('Keep editing','Lanjutkan pengeditan','继续编辑')} confirmLabel={t('Discard changes','Batalkan perubahan','放弃修改')}
      onCancel={()=>setDiscard(false)} onConfirm={()=>{if(saved){setDraft(saved);setRecipientText(saved.testRecipients.join('\n'));}setDiscard(false);setError('');setFeedback(undefined);}}/>}
  </div>;
}
