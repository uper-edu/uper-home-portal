import {useState,useRef} from 'react';
import {Mail,Eye,Send,ClipboardCheck} from 'lucide-react';
import {AdminEditor} from '../admin/AdminEditor';
import {AdminSingleSelect} from '../admin/AdminSingleSelect';
import {AdminPageAction} from '../admin/AdminPageAction';
import {AdminListState} from '../admin/AdminList';
import {AdminFormSection,AdminFormSummary,AdminFormFeedback} from '../AdminFormLayout';
import {AdminDiscardDialog} from '../admin/AdminDiscardDialog';
import type {CrmLanguage} from '../../utils/crmLanguage';
import {enrollmentCourseTitle} from '../../utils/enrollmentCatalog';
import {enrollmentWallClockInstant,enrollmentDateFormatter,enrollmentTimeZoneLabel,isEnrollmentClassTimeZone} from '../../utils/enrollmentDateFormat';
type Options={recipient:string;language:'en'|'id';mode:string;classes:any[]};
/** A per-conversation, explicitly reviewed email to an existing confirmed
 * subscriber. No implicit consent, mode change or automatic campaign exists. */
export function CourseEmailControl({threadKey,lang,isLight}:{threadKey:string;lang:CrmLanguage;isLight:boolean}){
 const t=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
 const classStart=(c:any)=>{const zone=isEnrollmentClassTimeZone(c.timeZone)?c.timeZone:'Asia/Jakarta';const instant=enrollmentWallClockInstant(c.firstLesson,zone);return instant?enrollmentDateFormatter(lang,'dateTime',zone).format(instant)+' '+enrollmentTimeZoneLabel(zone):'';};
 const path='/api/crm/reception/'+threadKey.split('/').map(encodeURIComponent).join('/')+'/course-email';
 const [opened,setOpened]=useState(false),[options,setOptions]=useState<Options>(),[classIds,setClassIds]=useState<string[]>([]),[busy,setBusy]=useState(false),[failure,setFailure]=useState(false),[discard,setDiscard]=useState(false);
 const [preview,setPreview]=useState<{previewKey:string;preview:{subject:string;html:string}}>(),[result,setResult]=useState<string>(),[unknown,setUnknown]=useState(false),requestId=useRef<string|undefined>(undefined);
 async function read(){setBusy(true);setFailure(false);try{const r=await fetch(path,{cache:'no-store'});if(!r.ok)throw Error();setOptions(await r.json());}catch{setFailure(true);}finally{setBusy(false);}}
 async function act(action:'preview'|'queue'){
  if(busy||unknown||!classIds.length||!options)return;
  setBusy(true);setFailure(false);if(action==='queue')requestId.current??=crypto.randomUUID();
  try{const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,classIds,language:options.language,previewKey:preview?.previewKey,requestId:requestId.current}),signal:AbortSignal.timeout(15000)});if(!r.ok){if(r.status>=500&&action==='queue')setUnknown(true);throw Error();}const data=await r.json();if(action==='preview')setPreview(data);else setResult(data.state);
  }catch(e){setFailure(true);if(action==='queue'&&((e as Error).name==='TypeError'||(e as Error).name==='TimeoutError'))setUnknown(true);}finally{setBusy(false);}
 }
 async function check(){if(!requestId.current||busy)return;setBusy(true);try{const r=await fetch(path+'/results/'+requestId.current,{cache:'no-store'});if(!r.ok)throw Error();const data=await r.json();if(data.state!=='unconfirmed'){setResult(data.state);setUnknown(false);setFailure(false);}}catch{setFailure(true);}finally{setBusy(false);}}
 const close=()=>{if(busy||unknown)return;if(classIds.length&&!result)setDiscard(true);else setOpened(false);};
 const safeHtml=preview?.preview.html;
 return <div className="consultation-course-email"><AdminPageAction icon={Mail} label={t('发送课程更新邮件','Email course updates','Kirim informasi kelas via email')} onClick={()=>{setOpened(true);setClassIds([]);setPreview(undefined);setResult(undefined);setUnknown(false);requestId.current=undefined;void read();}}/>
  {opened&&<AdminEditor title={t('课程更新邮件','Course updates email','Email informasi kelas')} description={t('仅发给已确认订阅的收件人。先预览，再确认；不改变发送模式。','Only for a confirmed subscriber. Preview before confirming; delivery mode stays unchanged.','Hanya untuk penerima yang telah mengonfirmasi langganan. Pratinjau sebelum konfirmasi; mode pengiriman tetap sama.')} variant="drawer" lang={lang} light={isLight} busy={busy} closeDisabled={unknown} onClose={close} footer={<>
   <button type="button" className="admin-action-button" disabled={busy||unknown} onClick={close}>{t('关闭','Close','Tutup')}</button>
   {unknown?<AdminPageAction icon={ClipboardCheck} label={t('核对发送结果','Check result','Periksa hasil')} onClick={()=>void check()} disabled={busy}/>:!result&&<><AdminPageAction icon={Eye} label={t('预览邮件','Preview email','Pratinjau email')} disabled={busy||!classIds.length||!options} onClick={()=>void act('preview')}/><AdminPageAction icon={Send} variant="primary" label={options?.mode==='simulation'?t('确认模拟发送','Confirm simulated send','Konfirmasi simulasi'):t('确认发送','Confirm send','Konfirmasi pengiriman')} disabled={busy||!preview} onClick={()=>void act('queue')}/></>}
  </>}>
   {!options?<AdminListState lang={lang} state={failure?'error':'loading'} onRetry={read}/>:<>
    <AdminFormSection title={t('收件人与用途','Recipient and purpose','Penerima dan tujuan')}><AdminFormSummary fields={[[t('收件邮箱','Recipient','Penerima'),options.recipient],[t('邮件语言','Email language','Bahasa email'),options.language==='en'?'English':'Bahasa Indonesia'],[t('当前模式','Current mode','Mode saat ini'),options.mode==='simulation'?t('仅模拟','Simulation only','Hanya simulasi'):t('沿用当前邮件投递设置','Current mail delivery settings','Pengaturan pengiriman email saat ini')]]}/></AdminFormSection>
    <AdminFormSection title={t('公开班次','Published classes','Kelas tersedia')}><AdminSingleSelect label={t('选择班次','Select classes','Pilih kelas')} value="" multiple values={classIds} onChange={()=>{}} onValuesChange={values=>{setClassIds(values);setPreview(undefined);}} options={options.classes.map(c=>({value:c.id,label:enrollmentCourseTitle(c,lang)+' · '+classStart(c)}))} lang={lang} isLight={isLight} searchable disabled={busy||unknown||!!result}/></AdminFormSection>
    {preview&&<AdminFormSection title={preview.preview.subject}><iframe title={t('课程邮件预览','Course email preview','Pratinjau email kelas')} sandbox="" srcDoc={safeHtml} style={{width:'100%',height:650,border:'1px solid var(--admin-border)'}}/></AdminFormSection>}
    {unknown&&<AdminFormFeedback state="unknown" lang={lang}/>}
    {failure&&!unknown&&<p role="alert">{t('操作未完成。请核对订阅、最新班次及是否已有对应报名；更新预览后再确认。','Could not complete the action. Check the subscription, current classes and any existing enrollment; refresh the preview before confirming.','Tindakan belum selesai. Periksa langganan, kelas terbaru, dan pendaftaran yang sudah ada; perbarui pratinjau sebelum konfirmasi.')}</p>}
    {result&&<p role="status">{result==='unknown'?t('投递结果未知，请核对回执，不要重复发送。','Delivery is unconfirmed. Check the receipt; do not resend.','Hasil pengiriman belum pasti. Periksa tanda terima; jangan kirim ulang.'):['failed','cancelled','stopped'].includes(result)?t('原请求未完成投递，请核对当前需求和订阅状态。','The original request did not complete. Review the current needs and subscription.','Permintaan awal belum selesai. Periksa kebutuhan dan status langganan saat ini.'):result==='simulated'?t('模拟完成，没有发送真实邮件。','Simulation complete. No real email was sent.','Simulasi selesai. Tidak ada email nyata yang dikirim.'):t('请求已保存，实际投递结果请在本会话中核对。','Request saved. Check this conversation for the delivery outcome.','Permintaan tersimpan. Periksa hasil pengiriman di percakapan ini.')}</p>}
   </>}
  </AdminEditor>}
  {discard&&<AdminDiscardDialog lang={lang} isLight={isLight} onKeep={()=>setDiscard(false)} onDiscard={()=>{setDiscard(false);setOpened(false);}}/>}
 </div>;
}
