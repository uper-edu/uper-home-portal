import {useEffect,useRef,useState} from 'react';
import {Pencil,Save,ClipboardCheck} from 'lucide-react';
import type {CrmLanguage} from '../utils/crmLanguage';
import {type MailBrand,validBrandUrl} from '../utils/mailBrand';
import {AdminPageHeader} from './admin/AdminPageHeader';
import {AdminPageAction} from './admin/AdminPageAction';
import {AdminContentNav} from './admin/AdminContentNav';
import {AdminSingleSelect} from './admin/AdminSingleSelect';
import {AdminListState} from './admin/AdminList';
import {AdminEditor} from './admin/AdminEditor';
import {AdminDiscardDialog} from './admin/AdminDiscardDialog';
import {AdminField} from './AdminForm';
import {AdminFormSection,AdminFormSummary,AdminFormFeedback} from './AdminFormLayout';
type View={revision:number;settings:MailBrand};
const endpoint='/api/admin/enrollment-mail/brand';
const scenarios:Record<string,[string,string,string]>={payment_partial:['部分款已核实','Partial payment verified','Pembayaran sebagian terverifikasi'],order_cancelled:['报名已取消','Enrollment cancelled','Pendaftaran dibatalkan'],seat_reserved:['待付款','Payment pending','Menunggu pembayaran'],proof_received:['凭证已收到','Proof received','Bukti diterima'],payment_confirmed:['报名确认','Enrollment confirmed','Pendaftaran dikonfirmasi'],assistance_confirmation:['协助报名确认','Assisted application','Pengajuan dibantu'],class_cancelled:['班次取消','Class cancelled','Kelas dibatalkan'],transfer_invitation:['转班邀请','Class transfer','Pindah kelas'],refund_accepted:['退款获批','Refund approved','Pengembalian disetujui'],refund_recorded:['退款已发出','Refund sent','Pengembalian dikirim'],waitlist_vacancy:['候补有余位','Waitlist opening','Kursi tersedia'],demand_match:['需求匹配','Matching class','Kelas sesuai'],otp_apply:['报名验证码','Enrollment code','Kode pendaftaran'],otp_mine:['订单恢复验证码','Order recovery code','Kode pemulihan'],summary:['咨询摘要','Enquiry summary','Ringkasan konsultasi'],comparison:['班次比较','Class comparison','Perbandingan kelas'],newsletter:['订阅确认','Subscription confirmation','Konfirmasi langganan'],course_update:['课程营销','Course updates','Informasi kelas']};
export function EmailBrandWorkspace({lang,isLight,canManageInfrastructure,canManageAdmissions,onNavigate=()=>{},onDraft=()=>{},onBusy=()=>{}}:{lang:CrmLanguage;isLight:boolean;canManageInfrastructure:boolean;canManageAdmissions:boolean;onNavigate?:(href:string)=>void;onDraft?:(dirty:boolean)=>void;onBusy?:(busy:boolean)=>void}){
 const t=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en,index=lang==='zh'?0:lang==='id'?2:1;
 const [view,setView]=useState<View>(),[failure,setFailure]=useState<'error'|'denied'>(),[loading,setLoading]=useState(true);
 const [draft,setDraft]=useState<MailBrand>(),revision=useRef(0),[discard,setDiscard]=useState(false),[busy,setBusy]=useState(false),[feedback,setFeedback]=useState<'saved'|'error'|'unknown'>();
 const operation=useRef<string|undefined>(undefined),[kind,setKind]=useState('seat_reserved'),[language,setLanguage]=useState('id'),[preview,setPreview]=useState<{subject:string;html:string;text:string}>(),[previewError,setPreviewError]=useState(false);
 async function refresh(){setLoading(true);try{const response=await fetch(endpoint,{cache:'no-store'});if(!response.ok){setFailure(response.status===403?'denied':'error');return;}const data=await response.json();setView(data);setFailure(undefined);}catch{setFailure('error');}finally{setLoading(false);}}
 useEffect(()=>{if(canManageInfrastructure)void refresh();else{setFailure('denied');setLoading(false);}},[canManageInfrastructure]);
 useEffect(()=>{onDraft(!!draft);return()=>onDraft(false);},[draft,onDraft]);
 useEffect(()=>{onBusy(busy);return()=>onBusy(false);},[busy,onBusy]);
 useEffect(()=>{if(!view)return;const abort=new AbortController();void fetch(endpoint+'/preview',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind,language}),signal:abort.signal}).then(async response=>{if(!response.ok)throw Error();setPreview(await response.json());setPreviewError(false);}).catch(e=>{if(e.name!=='AbortError')setPreviewError(true);});return()=>abort.abort();},[view?.revision,kind,language]);
 async function save(){
  if(!draft||busy||feedback==='unknown'||!validBrandUrl(draft.websiteUrl,true)||!validBrandUrl(draft.logoUrl))return;
  setBusy(true);operation.current??=crypto.randomUUID();setFeedback(undefined);
  try{const response=await fetch(endpoint,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({settings:draft,revision:revision.current,requestId:operation.current}),signal:AbortSignal.timeout(15000)});
   if(!response.ok){setFeedback(response.status>=500?'unknown':'error');if(response.status<500)operation.current=undefined;return;}
   const saved=await response.json();setView(saved);setDraft(undefined);setFeedback('saved');operation.current=undefined;
  }catch{setFeedback('unknown');}finally{setBusy(false);}
 }
 async function check(){if(!operation.current||busy)return;setBusy(true);try{const r=await fetch('/api/admin/enrollment-mail/results/'+operation.current,{cache:'no-store'});if(!r.ok)throw Error();const data=await r.json();if(data.state==='committed'){await refresh();setDraft(undefined);operation.current=undefined;setFeedback('saved');}}catch{setFeedback('unknown');}finally{setBusy(false);}}
 const close=()=>{if(busy||feedback==='unknown')return;if(draft&&JSON.stringify(draft)!==JSON.stringify(view?.settings))setDiscard(true);else setDraft(undefined);};
 return <section className="enrollment-mail-workspace">
  <AdminPageHeader title={t('品牌与邮件模板','Brand and email templates','Merek dan templat email')} subtitle={t('报名通知、咨询、订阅和营销共用品牌布局。预览不发送邮件。','Enrollment, enquiries, subscriptions and marketing share one brand layout. Preview sends no email.','Pendaftaran, konsultasi, langganan, dan pemasaran memakai tata letak merek yang sama. Pratinjau tidak mengirim email.')} actions={view&&canManageInfrastructure&&<AdminPageAction icon={Pencil} label={t('编辑品牌设置','Edit brand settings','Edit pengaturan merek')} onClick={()=>{revision.current=view.revision;setDraft({...view.settings});setFeedback(undefined);operation.current=undefined;}}/>}/>
  <AdminContentNav label={t('邮件设置','Email settings','Pengaturan email')} items={[{href:'/system?tab=mail',current:false,label:t('发件账号','Sending accounts','Akun pengirim')},{href:'/system?tab=mail&mailView=pool',current:false,label:t('发信池','Sending pools','Pool pengiriman')},{href:'/system?tab=mail&mailView=brand',label:t('品牌与模板','Brand and templates','Merek dan templat'),current:true},...(canManageAdmissions?[{href:'/system?tab=mail&mailView=admissions',current:false,label:t('招生邮件','Admissions email','Email pendaftaran')}]:[])]} onNavigate={onNavigate}/>
  {loading&&!view||failure?<AdminListState lang={lang} state={failure??'loading'} onRetry={refresh}/>:view&&<>
   <AdminFormSection title={t('共用品牌','Shared brand','Merek bersama')}><AdminFormSummary fields={[[t('官方网站','Official website','Situs resmi'),view.settings.websiteUrl],[t('官方Logo','Official logo','Logo resmi'),view.settings.logoUrl],[t('缺省邮件语言','Default email language','Bahasa email bawaan'),view.settings.defaultLanguage==='en'?'English':'Bahasa Indonesia']]}/><p>{t('用户明确的语言偏好优先；无法判断时使用缺省。发件账号、凭证和发送模式分别管理。','An explicit recipient preference takes priority; the default is used when unclear. Sender accounts, credentials and delivery mode are managed separately.','Preferensi bahasa penerima didahulukan; bahasa bawaan digunakan jika belum jelas. Akun, kredensial, dan mode pengiriman dikelola terpisah.')}</p></AdminFormSection>
   <AdminFormSection title={t('模板预览','Template preview','Pratinjau templat')}>
    <div className="crm-filter-area" style={{display:'flex',flexWrap:'wrap',gap:12,alignItems:'center'}}><AdminSingleSelect label={t('邮件场景','Email scenario','Jenis email')} value={kind} options={Object.entries(scenarios).map(([value,labels])=>({value,label:labels[index]}))} onChange={setKind} lang={lang} isLight={isLight}/><AdminSingleSelect label={t('正文语言','Message language','Bahasa isi')} value={language} options={[{value:'en',label:'English'},{value:'id',label:'Bahasa Indonesia'}]} onChange={setLanguage} lang={lang} isLight={isLight}/></div>
    {previewError?<AdminListState state="error" lang={lang} onRetry={refresh}/>:preview?<><p><strong>{preview.subject}</strong></p><iframe title={t('虚构邮件预览','Fictional email preview','Pratinjau email fiktif')} sandbox="" srcDoc={preview.html} style={{width:'100%',height:760,border:'1px solid var(--admin-border)',borderRadius:8}}/><details><summary>{t('纯文本版本','Plain-text version','Versi teks biasa')}</summary><pre style={{whiteSpace:'pre-wrap'}}>{preview.text}</pre></details></>:<AdminListState state="loading" lang={lang}/>}
   </AdminFormSection>
  </>}
  {feedback==='saved'&&!draft&&<AdminFormFeedback state="saved" lang={lang}/>}
  {draft&&<AdminEditor title={t('品牌与语言','Brand and language','Merek dan bahasa')} lang={lang} light={isLight} variant="drawer" required busy={busy} closeDisabled={feedback==='unknown'} onClose={close} onSubmit={e=>{e.preventDefault();void save();}} footer={<>
   <button type="button" className="admin-action-button" onClick={close} disabled={busy||feedback==='unknown'}>{t('取消','Cancel','Batal')}</button>
   {feedback==='unknown'?<AdminPageAction icon={ClipboardCheck} label={t('核对保存结果','Check save result','Periksa hasil simpan')} onClick={()=>void check()} disabled={busy}/>:<AdminPageAction icon={Save} variant="primary" label={t('保存','Save','Simpan')} loading={busy} disabled={!validBrandUrl(draft.websiteUrl,true)||!validBrandUrl(draft.logoUrl)||JSON.stringify(draft)===JSON.stringify(view?.settings)} onClick={()=>void save()}/>}
  </>}>
   <AdminFormSection title={t('品牌入口','Brand links','Tautan merek')}><AdminField required>{t('官方网站','Official website','Situs resmi')}<input type="url" required value={draft.websiteUrl} onChange={e=>setDraft({...draft,websiteUrl:e.target.value})}/></AdminField><AdminField required>{t('官方Logo地址','Official logo URL','URL logo resmi')}<input type="url" required value={draft.logoUrl} onChange={e=>setDraft({...draft,logoUrl:e.target.value})}/></AdminField></AdminFormSection>
   <AdminFormSection title={t('语言','Language','Bahasa')}><AdminSingleSelect label={t('缺省邮件语言','Default email language','Bahasa email bawaan')} value={draft.defaultLanguage} options={[{value:'en',label:'English'},{value:'id',label:'Bahasa Indonesia'}]} onChange={value=>setDraft({...draft,defaultLanguage:value as 'en'|'id'})} lang={lang} isLight={isLight}/></AdminFormSection>
   {feedback&&<AdminFormFeedback state={feedback} lang={lang}/>}</AdminEditor>}
  {discard&&<AdminDiscardDialog lang={lang} isLight={isLight} onKeep={()=>setDiscard(false)} onDiscard={()=>{setDraft(undefined);setDiscard(false);operation.current=undefined;}}/>}
 </section>;
}
