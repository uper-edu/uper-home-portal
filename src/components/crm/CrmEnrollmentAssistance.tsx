import {previewEnrollmentClassSchedule,enrollmentScheduledMeetingStart} from '../../utils/enrollmentClassSchedule';
import type {EnrollmentClassConfig} from '../../utils/enrollmentCatalog';
import {AdminConfirmation} from '../admin/AdminConfirmation';
import {EnrollmentTeacherLabel} from '../EnrollmentTeacherLabel';
import {enrollmentClassOptionLabel,type EnrollmentClassIdentity} from '../../utils/enrollmentCatalog';
import {CrmEnrollmentAttribution} from './CrmEnrollmentAttribution';
import type {EnrollmentAssistedAttribution} from '../../utils/enrollmentAssistedAttribution';
import {useEnrollmentPhoneField} from '../useEnrollmentPhoneField';
import * as phoneValidation from '../../utils/contactPhone';
import {AdminCopyAction} from '../admin/AdminRecordActions';
import {useEffect,useMemo,useState} from 'react';
import {AdminField,AdminForm,AdminRequiredNote} from '../AdminForm';
import {AdminFormActions,AdminFormFeedback,AdminFormGrid,type AdminFeedbackState} from '../AdminFormLayout';
import {enrollmentCopy} from '../../utils/enrollmentCatalog';
import {enrollmentPost} from '../../services/enrollmentSession';
import {CrmOperationLayer} from './CrmOperationLayer';
import { AdminDiscardDialog } from '../admin/AdminDiscardDialog';
import {AdminSingleSelect} from '../admin/AdminSingleSelect';
import {formatCrmEventTime} from '../../utils/crmOperatingTime';
import {formatCurrency} from '../../utils/currency';
import type {CrmLanguage} from '../../utils/crmLanguage';
import {AdminStatus} from '../AdminStatus';
import {assistanceCapacityStatus,canRetryEnrollmentAssistanceMail,maxAssistanceAmount,validAssistanceAmount,type EnrollmentAssistanceMail} from '../../utils/enrollmentAssistance';

type PaidOrder={id:string;received:number;learnerName:string};
type Choice=EnrollmentClassIdentity & Pick<EnrollmentClassConfig,'weeklySchedule'|'sessions'|'minutes'|'holidayDates'|'firstLesson'> & {id:string;revision:number;price:number;schedule:string;remaining:number;occupied:number;capacity:number;paidOrders:PaidOrder[];opened:boolean;teacherType?:'local'|'foreign'};
export type AssistanceResult={id:string;classId:string;amountDue:number;classPriceAtIssue?:number;expiresAt:string;lang:string;confirmationUrl?:string;mail?:EnrollmentAssistanceMail;attribution?:EnrollmentAssistedAttribution};
const mailLabels={
  simulated:['确认邮件已模拟发送','Confirmation email simulated','Email konfirmasi disimulasikan'],
  accepted:['SMTP 已接收确认邮件，无需重发。','SMTP accepted the confirmation email. No resend needed.','Email konfirmasi telah diterima SMTP. Tidak perlu dikirim ulang.'],
  queued:['确认邮件正在排队投递。','Confirmation email is queued for delivery.','Email konfirmasi dalam antrean pengiriman.'],
  unknown:['确认邮件投递结果待确认。','Confirmation email delivery is unconfirmed.','Hasil pengiriman email konfirmasi belum pasti.'],
  failed:['确认邮件发送失败。','Confirmation email failed to send.','Pengiriman email konfirmasi gagal.'],
  cancelled:['确认邮件投递已取消。','Confirmation email delivery was cancelled.','Pengiriman email konfirmasi dibatalkan.'],
} as const satisfies Record<EnrollmentAssistanceMail['state'],readonly [string,string,string]>;
export const assistanceMailLabel=(lang:CrmLanguage,mail?:EnrollmentAssistanceMail)=>enrollmentCopy(lang,
  (mail&&mailLabels[mail.state])??['暂无确认邮件投递记录。','No confirmation email delivery record yet.','Belum ada catatan pengiriman email konfirmasi.']);

export function CrmEnrollmentAssistance({opportunityId,level,customerName,contacts,lang,isLight,onDone,onClose,initial}:{
  opportunityId:string;level:string;customerName:string;contacts:{email:string;phone:string};
  lang:CrmLanguage;isLight:boolean;onDone:()=>void;onClose:()=>void;initial?:AssistanceResult;
}){
  const t=(zh:string,en:string,id:string)=>enrollmentCopy(lang,[zh,en,id]);
  const [classes,setClasses]=useState<Choice[]>();
  const [classId,setClassId]=useState('');
  const [phone,setPhone]=useState(contacts.phone);
  const phoneField=useEnrollmentPhoneField(lang,phone,phoneValidation);
  const [result,setResult]=useState(initial);
  const [requestId,setRequestId]=useState(()=>crypto.randomUUID());
  const [admitting,setAdmitting]=useState<PaidOrder>();
  const [amount,setAmount]=useState('');
  const [replacement,setReplacement]=useState<AssistanceResult>();
  const [pending,setPending]=useState(false);
  const [reload,setReload]=useState(0);
  const [loadFailed,setLoadFailed]=useState(false);
  const [expired,setExpired]=useState(false);
  useEffect(()=>{
    if(!result)return;
    const remaining=Date.parse(result.expiresAt)-Date.now();
    setExpired(remaining<=0);
    const timer=setTimeout(()=>setExpired(true),Math.max(0,remaining));
    return ()=>clearTimeout(timer);
  },[result]);
  const [busy,setBusy]=useState(false);
  const [dirty,setDirty]=useState(false);
  const [discard,setDiscard]=useState(false);
  const [needsMailCheck,setNeedsMailCheck]=useState(false);
  const [mailRetryAllowed,setMailRetryAllowed]=useState(true);
  const [feedback,setFeedback]=useState<{state:AdminFeedbackState;message:string}>();
  const endpoint='/api/crm/opportunities/'+encodeURIComponent(opportunityId)+'/enrollment-assistance';
  useEffect(()=>{
    if(result||pending)return;
    setLoadFailed(false);
    const controller=new AbortController();
    void fetch(endpoint+'/classes',{cache:'no-store',signal:controller.signal}).then(async response=>{
      if(!response.ok)throw Error();
      const data=await response.json();
      if(controller.signal.aborted)return;
      const choices:Choice[]=data.classes;
      setClasses(choices);
      const paid=choices.filter(row=>row.paidOrders.length);
      if(paid.length===1)setClassId(previous=>previous||paid[0].id);
    }).catch(()=>{if(!controller.signal.aborted){setLoadFailed(true);setFeedback({state:'error',message:t('暂时无法读取可报名班次。','Available classes could not be loaded.','Kelas yang tersedia belum dapat dimuat.')});}});
    return ()=>controller.abort();
  },[endpoint,result,pending,reload]);
  const close=()=>{if(!busy){if(dirty)setDiscard(true);else onClose();}};
  const chosen=classes?.find(row=>row.id===classId);
  const plan=useMemo(()=>chosen&&previewEnrollmentClassSchedule(chosen,chosen.holidayDates??[]),[chosen]);
  const started=chosen&&plan?plan.meetings.reduce((total,meeting)=>{
    const at=enrollmentScheduledMeetingStart(chosen,meeting.date);
    return total+(at&&at.valueOf()<=Date.now()?meeting.periods:0);
  },0):undefined;
  const link=expired||!mailRetryAllowed?undefined:result?.confirmationUrl;
  const canChange=!!result&&!expired&&mailRetryAllowed;
  const paid=!!chosen?.paidOrders.length;
  const occupancy=(row:Choice)=>[
    t('占位','Occupied','Terisi')+' '+row.occupied+' / '+row.capacity,
    row.paidOrders.length?t('原单已到账','Original order paid','Pesanan awal sudah dibayar'):'',
  ].filter(Boolean).join(' · ');
  const capacityStatus=chosen&&assistanceCapacityStatus(chosen,lang);
  const capacityNotice=chosen&&capacityStatus&&<div role="status" className="crm-assistance-capacity" data-tone={capacityStatus.tone}>
    <AdminStatus tone={capacityStatus.tone} emphasis>{capacityStatus.label}</AdminStatus>
    <span>{paid?t('确认入班后预计占位','Expected occupancy after placement','Perkiraan jumlah setelah masuk kelas')
      :t('学员确认后预计占位','Expected occupancy after learner confirmation','Perkiraan jumlah setelah siswa mengonfirmasi')}
      {' '}{chosen.occupied+1} / {chosen.capacity}{t('。','. ','. ')}{paid?t('可直接办理原单入班。','You can use the original order.','Pesanan awal tetap dapat digunakan.')
        :t('可继续发送邀请，发送时不占位。','You can still send an invitation. Sending it does not reserve a seat.','Undangan tetap dapat dikirim tanpa memesan kursi.')}</span>
  </div>;
  async function admit(){
    if(!admitting||!chosen||busy)return;
    setBusy(true);setFeedback(undefined);
    try{
      await enrollmentPost(endpoint+'/admit',{requestId,orderId:admitting.id,classId:chosen.id,classRevision:chosen.revision});
      onDone();onClose();
    }catch(cause){
      const {status}=cause as Error & {status?:number};
      if(!status||status>=500||status===408){
        onDone();
        setFeedback({state:'unknown',message:t('结果待确认，请关闭后查看原订单的报名状态。','Close and check the original enrollment status.','Tutup dan periksa status pendaftaran awal.')});
      }else{
        setFeedback({state:'error',message:t('暂时无法入班，请重新核对原订单和班次。','Check the original order and class before admitting the learner.','Periksa pesanan awal dan kelas sebelum memasukkan siswa.')});
      }
    }finally{setAdmitting(undefined);setBusy(false);}
  }
  const validAmount=/^[0-9]+$/.test(amount)&&validAssistanceAmount(Number(amount));
  const startReplacement=()=>{
    if(!result)return;
    setReplacement(result);setClassId(result.classId);setAmount(String(result.amountDue));
    setRequestId(crypto.randomUUID());setClasses(undefined);setResult(undefined);setFeedback(undefined);
  };
  const accepted=(saved:AssistanceResult)=>{
    setResult(saved);setDirty(false);setPending(false);setFeedback(undefined);setNeedsMailCheck(false);
    setExpired(false);setMailRetryAllowed(true);onDone();
  };
  async function readResult(){
    setBusy(true);
    try{
      const response=await fetch(endpoint+'/results/'+requestId,{cache:'no-store'});
      if(response.status===404){
        setFeedback({state:'error',message:t('尚未查到申请，可以核对后重试。','No invitation found. Review and retry.','Undangan belum ditemukan. Periksa dan coba lagi.')});
        setPending(false);return;
      }
      if(!response.ok)throw Error();
      accepted(await response.json());
    }catch{
      setFeedback({state:'unknown',message:t('暂时无法核对，请稍后查询。','Result unavailable. Check again later.','Hasil belum tersedia. Periksa lagi nanti.')});
    }finally{setBusy(false);}
  }
  const canRetryMail=canChange&&!needsMailCheck&&canRetryEnrollmentAssistanceMail(result?.mail);
  const canCheckMail=canChange&&(needsMailCheck||!result?.mail||result.mail.state==='queued'||result.mail.state==='unknown');
  const [revoking,setRevoking]=useState(false);
  async function revoke(){
    if(!result||!canChange||busy)return;
    setBusy(true);
    try{
      await enrollmentPost(endpoint+'/'+result.id+'/revoke',{});
      onDone();onClose();
    }catch{
      setMailRetryAllowed(false);
      setFeedback({state:'unknown',message:t('无法确认撤销结果，请重新打开商机核对。','Reopen the opportunity to check the invitation status.','Buka kembali peluang untuk memeriksa status undangan.')});
    }finally{setBusy(false);setRevoking(false);}
  }
  const messageLanguage=result?.mail?.language??(result?.lang==='zh'||result?.lang==='id'?result.lang:'en');
  const message=enrollmentCopy(messageLanguage,[
    `你好，UPER 已协助提交你的 ${level} 报名申请。请打开链接，核对班次和学费后确认报名：`,
    `Hi, UPER has submitted your ${level} application. Open this link to review the class and fee, then confirm:`,
    `Halo, UPER telah membantu mengajukan pendaftaran ${level}. Buka tautan ini untuk memeriksa kelas dan biaya, lalu konfirmasi:`,
  ])+'\n'+link;
  async function retry(){
    if(!result||busy||!canRetryMail)return;
    setBusy(true);
    setFeedback({state:'saving',message:t('正在重发确认邮件…','Retrying confirmation email…','Mengirim ulang email konfirmasi…')});
    try{
      const {mail,confirmationUrl}=await enrollmentPost(endpoint+'/'+result.id+'/retry',{previousAttempt:result.mail?.id??null});
      setResult({...result,mail,confirmationUrl:confirmationUrl??result.confirmationUrl});
      setFeedback(mail?.state==='failed'?{state:'error',message:t('最新投递记录仍显示发送失败，可以重试。',
        'The latest delivery record still shows a failure. You can retry.','Catatan pengiriman terbaru masih menunjukkan kegagalan. Anda dapat mencoba lagi.')}:undefined);
      onDone();
    }catch{
      setNeedsMailCheck(true);
      setFeedback({state:'unknown',message:t('发送结果待确认，请先查询原申请。','Check the original application before attempting another send.','Periksa pengajuan awal sebelum mengirim ulang.')});
    }finally{setBusy(false);}
  }
  async function checkMail(){
    if(!result||busy||!canCheckMail)return;
    setBusy(true);
    setFeedback({state:'saving',message:t('正在查询邮件投递结果…','Checking email delivery…','Memeriksa hasil pengiriman email…')});
    try{
      const response=await fetch('/api/crm/opportunities/'+encodeURIComponent(opportunityId),{cache:'no-store'});
      if(!response.ok)throw Error();
      const detail=await response.json();
      const application=detail.assistanceHistory;
      if(application?.id!==result.id)throw Error();
      setResult({...result,mail:application.mail,confirmationUrl:application.confirmationUrl,attribution:application.attribution});
      const eligible=Boolean(Number(application.active)&&!application.orderId&&detail.assistance?.allowed);
      setMailRetryAllowed(eligible);
      setNeedsMailCheck(false);setFeedback(undefined);onDone();
    }catch{
      setFeedback({state:'unknown',message:t('暂时无法查询原申请，请稍后核对。','The original application is unavailable. Try checking again later.','Pengajuan awal belum dapat diperiksa. Coba lagi nanti.')});
    }finally{setBusy(false);}
  }
  return <>
    <CrmOperationLayer compose customerContext={false}
      title={result?t('报名确认链接','Enrollment confirmation link','Tautan konfirmasi pendaftaran'):
        <>{t('协助报名','Assist enrollment','Bantu pendaftaran')} <AdminRequiredNote inline lang={lang}/></>}
      context={customerName+' · '+level} lang={lang} isLight={isLight} onClose={close} busy={busy}>
      {result?<div className="crm-editor-compose crm-course-editor">
        <div className="crm-editor-scroll">
          <p><strong>{t('应付金额','Amount due','Jumlah tagihan')} · {formatCurrency(result.amountDue,lang)}</strong></p>
          {result.classPriceAtIssue!==undefined&&result.classPriceAtIssue!==result.amountDue&&
            <p>{t('班次价格','Class price','Harga kelas')} · {formatCurrency(result.classPriceAtIssue,lang)}</p>}
          <p>{canChange?t('待学员确认','Awaiting learner confirmation','Menunggu konfirmasi siswa'):t('此邀请已不可用','Invitation unavailable','Undangan tidak tersedia')}
            {!needsMailCheck&&<> · <span role="status">{assistanceMailLabel(lang,result.mail)}</span></>}
          </p>
          {feedback&&<AdminFormFeedback state={feedback.state} lang={lang}>{feedback.message}</AdminFormFeedback>}
          {link&&<p>{t('可立即复制，通过 WhatsApp 发给学员。','Copy this link to share with the learner on WhatsApp.','Salin tautan ini untuk dibagikan kepada siswa melalui WhatsApp.')}</p>}
          {link&&<div className="admin-copy-field">
              <AdminField>{t('报名确认链接','Enrollment confirmation link','Tautan konfirmasi pendaftaran')}
                <input readOnly value={link} onFocus={event=>event.currentTarget.select()}/>
              </AdminField>
              <AdminCopyAction label={t('复制链接','Copy link','Salin tautan')} value={link} lang={lang}/>
          </div>}
          <p>{t('链接有效至','Link expires','Tautan berlaku hingga')} · {formatCrmEventTime(result.expiresAt).slice(0,16)}</p>
          {link?<div className="admin-copy-field">
            <AdminField>{t('WhatsApp 文案','WhatsApp message','Pesan WhatsApp')}
              <textarea readOnly rows={4} aria-label={t('WhatsApp 文案','WhatsApp message','Pesan WhatsApp')}
                value={message} onFocus={event=>event.currentTarget.select()}/>
            </AdminField>
            <AdminCopyAction label={t('复制 WhatsApp 文案','Copy WhatsApp message','Salin pesan WhatsApp')} value={message} lang={lang}/>
          </div>:canChange&&<p role="status">{t('公开报名地址尚未就绪，暂时无法复制确认链接。',
            'The public enrollment address is unavailable. The confirmation link cannot be copied yet.',
            'Alamat pendaftaran publik belum tersedia. Tautan konfirmasi belum dapat disalin.')}</p>}
          <h2>{t('报名归因','Enrollment attribution','Atribusi pendaftaran')}</h2>
          <CrmEnrollmentAttribution snapshot={result.attribution} lang={lang}/>
        </div>
        <AdminFormActions className="crm-editor-actions">
          <button type="button" className="crm-work-button" disabled={busy} onClick={onClose}>{t('关闭','Close','Tutup')}</button>
          {canChange&&<button type="button" className="crm-work-button" disabled={busy} onClick={()=>setRevoking(true)}>
            {t('撤销邀请','Revoke invitation','Batalkan undangan')}</button>}
          {canChange&&<button type="button" className="crm-work-button" disabled={busy} onClick={startReplacement}>
            {t('修改报名信息','Edit invitation','Ubah undangan')}</button>}
          {canCheckMail&&<button type="button" className="crm-work-button" disabled={busy} onClick={()=>void checkMail()}>
            {t('查询发送结果','Check delivery result','Periksa hasil pengiriman')}</button>}
          {canRetryMail&&<button type="button" className="crm-work-button" disabled={busy} onClick={()=>void retry()}>
            {t('重发确认邮件','Retry confirmation email','Kirim ulang email konfirmasi')}</button>}
        </AdminFormActions>
      </div>:<AdminForm lang={lang} className="crm-editor-compose crm-course-editor" onChange={()=>setDirty(true)} onSubmit={async event=>{
        event.preventDefault();if(busy||pending||paid||!chosen||!validAmount||!phoneField.check())return;
        const data=new FormData(event.currentTarget);
        setBusy(true);setFeedback(undefined);
        try{
          const saved=await enrollmentPost(endpoint,{
            requestId,lang,classId,classRevision:chosen.revision,amountDue:Number(amount),replaceId:replacement?.id,name:data.get('name'),email:data.get('email'),phone:data.get('phone'),
          });
          accepted(saved);
        }catch(cause){
          const {status,message}=cause as Error & {status?:number};
          if(!status||status>=500||status===408){
            setPending(true);
            setFeedback({state:'unknown',message:t('提交结果待确认，请先查询。','Check the submission result first.','Periksa hasil pengiriman dahulu.')});
          }else{
            const reason=message==='enrollment_assistance_identity'
              ?t('请核对学员身份及联系方式。','Check learner identity and contacts.','Periksa identitas dan kontak siswa.')
              :message==='enrollment_assistance_existing_order'
                ?t('已有报名订单，请查看原订单。','Check the existing order.','Periksa pesanan yang ada.')
                :message==='enrollment_assistance_paid_order'
                  ?t('原订单已到账，请重新打开协助报名，直接办理入班。','The original order is paid. Reopen assisted enrollment to admit the learner.','Pesanan awal sudah dibayar. Buka kembali bantuan pendaftaran untuk memasukkan siswa.')
                  :t('班次或邀请状态已更新，请关闭后重新核对。','Class or invitation changed. Reopen to review.','Kelas atau undangan berubah. Buka ulang untuk memeriksa.');
            setFeedback({state:'error',message:reason});
          }
        }finally{setBusy(false);}
      }}>
        <div className="crm-editor-scroll">
          {busy&&<AdminFormFeedback state="saving" lang={lang}/>}
          {feedback&&<AdminFormFeedback state={feedback.state} lang={lang}>{feedback.message}</AdminFormFeedback>}
          {loadFailed&&<button className="crm-work-button" type="button" onClick={()=>{setFeedback(undefined);setReload(n=>n+1);}}>{t('重试','Retry','Coba lagi')}</button>}
          {replacement&&<p>{t('新邀请发出后，原链接将失效。','Sending a new invitation invalidates the previous link.','Tautan lama akan kedaluwarsa saat undangan baru dikirim.')}</p>}
          {!classes&&!loadFailed&&<p role="status">{t('正在读取班次…','Loading classes…','Memuat kelas…')}</p>}
          {classes?.length===0&&<p>{t('该级别暂无可报名班次。','No classes are available for this level.','Belum ada kelas untuk level ini.')}</p>}
          <AdminField required>{t('班次','Class','Kelas')}
            <AdminSingleSelect required lang={lang} isLight={isLight} label={t('班次','Class','Kelas')} value={classId}
              disabled={busy||pending||!classes?.length}
              onChange={value=>{
                if(classId===value)return;
                setClassId(value);setAmount(String(classes?.find(row=>row.id===value)?.price??''));setDirty(true);
              }} options={(classes??[]).map(row=>({value:row.id,optionStatus:assistanceCapacityStatus(row,lang),
                label:enrollmentClassOptionLabel(row,lang)+(row.batchNumber?' · #'+row.batchNumber:''),description:row.schedule+' · '+occupancy(row)}))}/>
          </AdminField>
          {chosen&&<>
            {capacityNotice}
            <p><EnrollmentTeacherLabel teacherType={chosen.teacherType} language={lang}/> {chosen.schedule} · {chosen.opened?t('已确认开班','Class confirmed','Kelas dikonfirmasi'):t('待成班','Pending class opening','Menunggu pembukaan kelas')}</p>
            {started!==undefined&&<p>{t('按课表已开始','Scheduled periods started','Jam pelajaran yang dijadwalkan sudah mulai')} · {started} / {chosen.sessions}</p>}
          </>}
          {paid&&chosen?<>
            <p>{t('原订单已足额到账，直接确认入班，无需再次付款。','The original order is fully paid. Confirm placement without another payment.','Pesanan awal sudah lunas. Konfirmasikan penempatan tanpa pembayaran lagi.')}</p>
            {chosen.paidOrders.map(row=><div key={row.id}>
              <p><strong>{row.learnerName} · {formatCurrency(row.received,lang)}</strong></p>
              <p>{t('订单','Order','Pesanan')} · {row.id}</p>
              <button className="crm-work-button" data-primary type="button" disabled={busy} onClick={()=>setAdmitting(row)}>
                {t('原单入班','Admit on original order','Masukkan dengan pesanan awal')}</button>
            </div>)}
          </>:<>
          {chosen&&<>
            <AdminField required>{t('应付金额（Rp）','Amount due (Rp)','Jumlah tagihan (Rp)')}
              <input type="number" inputMode="numeric" required min="1" max={maxAssistanceAmount} step="1" value={amount}
                disabled={busy||pending} onChange={event=>setAmount(event.currentTarget.value)}/>
            </AdminField>
            <p>{t('班次价格','Class price','Harga kelas')} · {formatCurrency(chosen.price,lang)}{' '}
              {amount!==String(chosen.price)&&<button className="crm-work-button" type="button" disabled={busy||pending}
                onClick={()=>{setAmount(String(chosen.price));setDirty(true);}}>{t('恢复班次价','Reset to class price','Gunakan harga kelas')}</button>}
            </p>
          </>}
          <AdminField required>{t('学员姓名','Learner name','Nama siswa')}<input disabled={busy||pending} name="name" defaultValue={customerName} maxLength={120} required/></AdminField>
          <AdminFormGrid>
            <AdminField required>{t('电子邮箱','Email address','Alamat email')}<input disabled={busy||pending} name="email" defaultValue={contacts.email} type="email" maxLength={254} required/></AdminField>
            <AdminField required>{t('WhatsApp／手机号','WhatsApp or phone','WhatsApp atau nomor HP')}<input disabled={busy||pending} name="phone" value={phone} onChange={event=>setPhone(event.target.value)} {...phoneField.inputProps} type="tel" required/>
              {phoneField.error&&<small className="admin-required-error" role="alert" id={phoneField.errorId}>{phoneField.error}</small>}
            </AdminField>
          </AdminFormGrid>
          <p>{t('提交后，系统会发送确认邮件。学员确认并取得席位后才开始付款计时。','We email the learner to confirm. Payment time starts when they confirm and receive a seat.','Email konfirmasi akan dikirim. Waktu pembayaran dimulai setelah siswa mengonfirmasi dan mendapat kursi.')}</p>
          </>}
          {replacement&&<p role="status">{t('新申请会关闭此商机原先尚未确认的申请。','A new application closes any previous unconfirmed application for this opportunity.','Pengajuan baru menutup pengajuan sebelumnya yang belum dikonfirmasi.')}</p>}
        </div>
        <AdminFormActions className="crm-editor-actions">
          <button type="button" className="crm-work-button" disabled={busy} onClick={close}>{t('取消','Cancel','Batal')}</button>
          {paid?null:pending?<button type="button" className="crm-work-button" data-primary disabled={busy} onClick={()=>void readResult()}>{t('查询提交结果','Check result','Periksa hasil')}</button>
          :<button type="submit" className="crm-work-button" data-primary disabled={busy||!chosen||!validAmount}>{t('发送报名邀请','Send invitation','Kirim undangan')}</button>}
        </AdminFormActions>
      </AdminForm>}
    </CrmOperationLayer>
    {admitting&&chosen&&<AdminConfirmation light={isLight} busy={busy}
      title={t('确认原单入班？','Confirm placement on the original order?','Konfirmasi penempatan dengan pesanan awal?')}
      description={[admitting.learnerName,enrollmentClassOptionLabel(chosen,lang),occupancy(chosen)].join(' · ')}
      cancelLabel={t('取消','Cancel','Batal')} confirmLabel={t('确认入班','Confirm placement','Konfirmasi penempatan')}
      onCancel={()=>setAdmitting(undefined)} onConfirm={()=>void admit()}>
      {capacityNotice}
      <p>{t('使用已核实的原收款，系统将发送报名成功通知。','The verified payment will be retained and an enrollment confirmation sent.','Pembayaran terverifikasi tetap digunakan dan konfirmasi pendaftaran akan dikirim.')}</p>
    </AdminConfirmation>}
    {revoking&&<AdminConfirmation light={isLight} busy={busy} danger
      title={t('撤销报名邀请？','Revoke this invitation?','Batalkan undangan ini?')}
      description={t('邮件和 WhatsApp 中的链接将立即失效。','The email and WhatsApp link will stop working immediately.','Tautan email dan WhatsApp akan langsung tidak berlaku.')}
      cancelLabel={t('取消','Cancel','Batal')} confirmLabel={t('确认撤销','Revoke','Ya, batalkan')}
      onCancel={()=>setRevoking(false)} onConfirm={()=>void revoke()}/>}
    {discard&&<AdminDiscardDialog lang={lang} isLight={isLight} onKeep={()=>setDiscard(false)} onDiscard={onClose}/>}
  </>;
}
