import {PublicSingleSelect} from './PublicSingleSelect';
import {EnrollmentTeacherLabel} from './EnrollmentTeacherLabel';
import {EnrollmentClassSummaryHeading,EnrollmentStatusBadge,EnrollmentDetailFields} from './EnrollmentRecordLayout';
import {enrollmentOrderTone,type EnrollmentClosureReason} from '../utils/enrollmentOrderStatus';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Check, Clock3, Copy, Landmark, Upload } from 'lucide-react';
import { enrollmentInstant, enrollmentClassTitle, enrollmentScheduleLabel, type PublicEnrollmentClass } from '../utils/enrollmentCatalog';
import { formatCurrency } from '../utils/currency';
import {enrollmentDateFormatter,enrollmentTimeZoneLabel,type EnrollmentClassTimeZone} from '../utils/enrollmentDateFormat';
import type {AftercareCourse} from '../utils/enrollmentAftercare';
import {nextPaymentClockDelay,paymentMinuteMs} from '../utils/enrollmentPaymentClock';
import {EnrollmentJoiningNote} from './EnrollmentJoiningNote';
import {hasEnrollmentBankPlaceholder,type EnrollmentBank} from '../utils/enrollmentBank';
import {enrollmentProofAccept,enrollmentProofSelectionIssue} from '../utils/enrollmentProofFile';
import {enrollmentExistingTransferCopy,enrollmentPaymentPausedCopy,type EnrollmentLearnerPayment,type EnrollmentLearnerTransfer,type EnrollmentProofDraft,type EnrollmentProofSubmission} from '../utils/enrollmentLearnerPayments';
import {useNativeModal} from './useNativeModal';

export type EnrollmentOrder = {
  id: string;
  classId: string;
  status: string;
  restored: boolean;
  seatReview?: boolean;
  learnerName?: string;
  phoneDisplay?: string;
  contactEmail?: string;
  closureReason?: EnrollmentClosureReason;
  price: number;
  received: number;
  canCancel?: boolean;
  creditIn?: number;
  creditOut?: number;
  deadline: string;
  timeZone?: EnrollmentClassTimeZone;
  bank?: EnrollmentBank;
  bankDetailsInvalid?: boolean;
  serverClockOffsetMs?: number;
  payment?: EnrollmentLearnerPayment;
  paymentPaused?: boolean;
  transfers?: EnrollmentLearnerTransfer[];
  paymentRemark?: string;
  canSupplementReceipt?: boolean;
  canSupplementUnlinkedReceipt?: boolean;
};

type Language = 'zh' | 'en' | 'id';

function ReceiptExampleDialog({language,onClose}:{language:Language;onClose:()=>void}) {
  const id=useId();
  const closeButton=useRef<HTMLButtonElement>(null);
  const dialog=useNativeModal({initialFocus:closeButton,focusAfterClose:'restore',lockBodyScroll:true});
  const t=(zh:string,en:string,idText:string)=>language==='zh'?zh:language==='en'?en:idText;
  const alt=t('脱敏回单示例，标出 Remarks 和底部 Reference No. 的位置','Masked receipt example marking Remarks and the Reference No. at the bottom','Contoh bukti yang disamarkan, menandai Remarks dan Reference No. di bagian bawah');
  return <dialog ref={dialog} className="enrollment-receipt-dialog" aria-labelledby={id} onCancel={event=>{event.preventDefault();onClose();}}>
    <button ref={closeButton} type="button" className="enrollment-outline" onClick={onClose}>{t('关闭','Close','Tutup')}</button>
    <img id={id} src="/images/enrollment/receipt-example.svg" alt={alt}/>
    <p>{t('账号、户名、金额和完整号码已遮挡。','Account, name, amount and the full number are hidden.','Rekening, nama, nominal, dan nomor lengkap disembunyikan.')}</p>
  </dialog>;
}

export function EnrollmentPayment({ order, course, classInfo, language, status, canUpload, file, busy, setFile, proofTransfer, onProofTransferChange, upload, existingTransferOnly = false, showTopUp = false, proofUploadFailed = false, submittingProof = false, proofFeedback }: {
  order: EnrollmentOrder;
  course?: PublicEnrollmentClass;
  classInfo?:AftercareCourse;
  language: Language;
  status: string;
  canUpload: boolean;
  file?: File;
  busy: boolean;
  setFile: (file?: File) => void;
  proofTransfer: EnrollmentProofDraft;
  onProofTransferChange: (draft:EnrollmentProofDraft) => void;
  upload: (transfer:EnrollmentProofSubmission) => void;
  existingTransferOnly?: boolean;
  showTopUp?: boolean;
  proofUploadFailed?: boolean;
  submittingProof?: boolean;
  proofFeedback?: ReactNode;
}) {
  const t = (zh: string, en: string, id: string) => language === 'zh' ? zh : language === 'en' ? en : id;
  const [now, setNow] = useState(Date.now);
  const [copied, setCopied] = useState('');
  const [copyFailed, setCopyFailed] = useState(false);
  const [fileIssue, setFileIssue] = useState<ReturnType<typeof enrollmentProofSelectionIssue>>();
  const [receiptExampleOpen,setReceiptExampleOpen]=useState(false);
  const proofInput = useRef<HTMLInputElement>(null);
  const proofActions = useRef<HTMLDivElement>(null);
  const deadline = new Date(order.deadline);
  const clockOffset = order.serverClockOffsetMs ?? 0;
  const serverNow = now + clockOffset;
  const awaitingPayment = order.status === 'awaiting_payment';
  const hasDeadline=!order.paymentPaused&&(awaitingPayment||showTopUp&&['proof_review','partial'].includes(order.status)||!order.payment&&order.status==='partial');
  const deadlinePassed = hasDeadline && Number.isFinite(deadline.valueOf()) && serverNow >= deadline.valueOf();
  const bank = deadlinePassed || existingTransferOnly || order.paymentPaused ? undefined : order.bank;
  const hasBalance = !!bank && (awaitingPayment || showTopUp || order.status === 'partial'&&!order.payment);
  const cohort=classInfo?{...course,...classInfo}:course;
  const timeZone=cohort?.timeZone??order.timeZone;
  const classStart=enrollmentInstant(cohort?.firstLesson,timeZone);
  const cutoff=hasDeadline?deadline.valueOf():NaN;
  const firstLesson=hasBalance?classStart?.valueOf()??NaN:NaN;
  useEffect(() => {
    if (!file && proofInput.current) proofInput.current.value = '';
  }, [file]);
  useEffect(() => {
    if (!Number.isFinite(cutoff) && !Number.isFinite(firstLesson)) return;
    let timer:number|undefined;
    const updateClock = () => {
      window.clearTimeout(timer);
      if(document.hidden)return;
      const currentTime=Date.now();
      setNow(currentTime);
      const delay=nextPaymentClockDelay(currentTime+clockOffset,cutoff,firstLesson);
      if(delay!==undefined)timer=window.setTimeout(updateClock,delay);
    };
    updateClock();
    window.addEventListener('focus',updateClock);
    document.addEventListener('visibilitychange',updateClock);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus',updateClock);
      document.removeEventListener('visibilitychange',updateClock);
    };
  }, [cutoff,firstLesson,clockOffset]);
  useEffect(() => {
    if (!copied && !copyFailed) return;
    const id = window.setTimeout(() => { setCopied(''); setCopyFailed(false); }, 2000);
    return () => window.clearTimeout(id);
  }, [copied, copyFailed]);

  const dayFormat = enrollmentDateFormatter(language,'shortDayWithYear',timeZone);
  const minutes = Math.max(0, Math.ceil((deadline.valueOf() - serverNow) / paymentMinuteMs));
  const hours = Math.floor(minutes / 60);
  const shortMinutes = minutes % 60;
  const timeLeft = t(
    '剩余 ' + (hours ? hours + ' 小时 ' : '') + shortMinutes + ' 分钟',
    (hours ? hours + ' hr ' : '') + shortMinutes + ' min left',
    'Sisa ' + (hours ? hours + ' jam ' : '') + shortMinutes + ' mnt',
  );
  const schedule=enrollmentScheduleLabel(cohort,language);
  const title = cohort && enrollmentClassTitle(cohort,language);
  const statusTone = enrollmentOrderTone(order.status,{restored:order.restored,classCancelled:existingTransferOnly,needsAction:order.status==='partial'&&hasBalance});
  const bankRows = bank ? [
    [t('银行', 'Bank', 'Bank'), bank.name],
    [t('收款户名', 'Account holder', 'Nama pemilik rekening'), bank.accountName],
    [t('账号', 'Account number', 'Nomor rekening'), bank.accountNumber],
    [t('转账备注（请务必填写）', 'Transfer remark (required)', 'Berita transfer (wajib diisi)'), order.paymentRemark || order.id],
  ] : [];
  const chooseProof = t('选择凭证', 'Choose proof', 'Pilih bukti');
  const balance = order.payment?.balance ?? Math.max(0, order.price - order.received);
  const amountLabel = order.payment?.estimated ? t('预计剩余应付','Estimated balance','Perkiraan sisa tagihan')
    : showTopUp||order.received ? t('剩余应付', 'Remaining balance', 'Sisa tagihan') : t('应付金额', 'Amount due', 'Jumlah tagihan');
  const previousTransfers=order.transfers??[];
  const selectedTransfer=previousTransfers.find(transfer=>transfer.id===proofTransfer.transferId);
  const isSettledSupplement=!!order.canSupplementReceipt;
  const newTransfer=!isSettledSupplement&&(!previousTransfers.length||proofTransfer.transferId==='new');
  const unlinkedSupplement=!!order.canSupplementUnlinkedReceipt&&(!previousTransfers.length||proofTransfer.transferId==='receipt');
  const canSubmitTransfer=newTransfer||!!selectedTransfer||unlinkedSupplement;
  const supplementOnly=!awaitingPayment&&!showTopUp&&!!order.payment;

  async function copyValue(label: string, value: string) {
    const currentTime = Date.now();
    if (hasDeadline && currentTime + clockOffset >= deadline.valueOf()) {
      setNow(currentTime);
      return;
    }
    try {
      await navigator.clipboard.writeText(value);
      setCopyFailed(false);
      setCopied(label);
    } catch {
      setCopied('');
      setCopyFailed(true);
    }
  }

  const copyButton = (label: string, value: string) =>
    <button className="enrollment-copy" type="button" onClick={() => void copyValue(label, value)}
      aria-label={t('复制' + label, 'Copy ' + label, 'Salin ' + label)}>
      {copied === label ? <Check size={16} aria-hidden="true"/> : <Copy size={16} aria-hidden="true"/>}
    </button>;

  const copiedName = copied.replace(/（[^）]*）|\([^)]*\)/g, '').trim();
  const copyNotice = copied
    ? t('复制' + copiedName + '成功', copiedName + ' copied', copiedName + ' berhasil disalin')
    : copyFailed
      ? t('复制失败，请手动复制。', 'Could not copy. Select the value to copy it.', 'Gagal menyalin. Salin nilainya secara manual.')
      : '';
  return <>
    {copyNotice&&<p className="enrollment-copy-toast" role="status">{copyNotice}</p>}
    <div className="enrollment-payment-summary">
      <EnrollmentClassSummaryHeading title={title||status}/>
      <EnrollmentDetailFields fields={[
        [t('报名状态','Enrollment status','Status pendaftaran'),title&&status&&<EnrollmentStatusBadge status={status} tone={statusTone}/>],
        [t('授课教师','Teacher','Pengajar'),cohort?.teacherType&&<EnrollmentTeacherLabel teacherType={cohort.teacherType} language={language}/>],
        [t('首课时间','First class','Pertemuan pertama'),classStart&&<time dateTime={classStart.toISOString()}>
          {enrollmentDateFormatter(language,'dateTime',timeZone).format(classStart)} {enrollmentTimeZoneLabel(timeZone)}
        </time>],
        [t('每周课表','Weekly schedule','Jadwal mingguan'),schedule],
        [t('学员姓名','Learner name','Nama siswa'),order.learnerName],
      ]}/>
      {hasBalance && <EnrollmentJoiningNote firstLesson={cohort?.firstLesson} timeZone={timeZone} now={serverNow} language={language}/>}
      {(!bank||order.paymentRemark) && <p>{t('报名编号', 'Order number', 'Nomor pendaftaran')} · {order.id}</p>}
      {!!order.creditIn&&<p>{t('旧订单已冲抵','Credit applied from an earlier order','Dana pesanan sebelumnya yang digunakan')} · {formatCurrency(order.creditIn,language)}</p>}
    </div>
    {hasDeadline && Number.isFinite(cutoff) && <div className="enrollment-payment-deadline">
      <span><Clock3 size={16} aria-hidden="true"/>{minutes ? timeLeft : t('付款时间已到', 'Payment deadline reached', 'Batas pembayaran tercapai')}</span>
      <time dateTime={deadline.toISOString()}>{dayFormat.format(deadline)} {enrollmentDateFormatter(language,'time',timeZone).format(deadline)} {enrollmentTimeZoneLabel(timeZone)} <span>{t('截止', 'deadline', 'batas')}</span></time>
    </div>}
    {hasBalance ? <>
      <div className="enrollment-payment-amount">
        <div><small>{amountLabel}</small><strong>{formatCurrency(balance, language)}</strong></div>
        {copyButton(amountLabel, String(balance))}
      </div>
      {order.payment?.estimated&&<p className="enrollment-journey-note">
        {t('按已提交的转账金额计算，财务核实后更新。如果已转出这笔款项，直接提交凭证。','Based on reported transfers and updated after verification. If you already sent this transfer, submit its proof.','Dihitung dari transfer yang dilaporkan dan diperbarui setelah verifikasi. Jika sudah transfer, langsung kirim buktinya.')}
      </p>}
      <section className="enrollment-payment-section">
        <h2><Landmark size={18} aria-hidden="true"/>{t('银行转账', 'Bank transfer', 'Transfer bank')}</h2>
        <dl className="enrollment-bank">
          {bankRows.map(([label, value]) => <div key={label}>
            <dt>{label}</dt>
            <dd><span>{value}</span>{copyButton(label, value)}</dd>
          </div>)}
        </dl>
        <p>{t('转账时请复制并粘贴到银行的 Berita / Remarks 栏，方便财务快速核对。','Copy this into the bank Berita / Remarks field so Finance can match the payment.','Salin ke kolom Berita / Remarks bank agar keuangan dapat mencocokkan pembayaran.')}</p>
        {hasEnrollmentBankPlaceholder(bank)&&<p className="enrollment-payment-test-note">{t('模拟账号，请勿转账。', 'Test account. Do not transfer funds.', 'Rekening uji. Jangan transfer dana.')}</p>}
      </section>
    </> : <div className="enrollment-payment-summary">
      {order.paymentPaused ? <p>{t(...enrollmentPaymentPausedCopy)}</p>
        : existingTransferOnly || deadlinePassed ? <p>{t('原付款入口已关闭。此处可提交已发生的转账记录。','The original payment link is closed. Only submit proof of a transfer you already made.','Pembayaran awal telah ditutup. Kirim bukti transfer yang sudah dilakukan.')}</p>
        : supplementOnly ? <p>{t('这里仅用于提交已经转账的凭证。','Use this page to submit proof of a transfer you already made.','Gunakan halaman ini untuk mengirim bukti transfer yang sudah dilakukan.')}</p>
        : order.bankDetailsInvalid ? <p role="status">{t('暂时无法读取收款资料。请刷新状态后再转账。','Bank details are temporarily unavailable. Refresh the status before transferring funds.','Informasi rekening belum dapat dimuat. Muat ulang status sebelum transfer.')}</p>
        : <p>{t('实际到账', 'Verified receipts', 'Dana terverifikasi')} · {formatCurrency(order.received, language)}</p>}
    </div>}
    {canUpload && <form className="enrollment-payment-form" onSubmit={event => {
      event.preventDefault();
      if(!canSubmitTransfer)return;
      const bankReference=newTransfer?proofTransfer.reference.trim()||undefined:undefined;
      upload({reportedAmount:newTransfer?Number(proofTransfer.amount):undefined,bankReference,transferId:selectedTransfer?.id});
    }}>
      <section className="enrollment-upload-section">
        <h2>{t('转账凭证', 'Transfer proof', 'Bukti transfer')}</h2>
        <div className="enrollment-upload-guide">
          <p>{language === 'zh'
            ? <>请上传完整转账回单，需看清收款户名或账号、金额、时间、<strong>Remarks</strong> 和底部 <strong>Reference No.</strong>。不要只上传没有这些信息的成功提示。</>
            : language === 'en'
              ? <>Upload the full transfer receipt, including the account, amount, time, <strong>Remarks</strong> and the <strong>Reference No.</strong> at the bottom.</>
              : <>Unggah bukti transfer lengkap, termasuk rekening, nominal, waktu, <strong>Remarks</strong>, dan <strong>Reference No.</strong> di bagian bawah.</>}</p>
          <div className="enrollment-receipt-example-row">
          <details className="enrollment-receipt-example">
            <summary>{t('查看完整回单示例','View a full receipt example','Lihat contoh bukti lengkap')}</summary>
            <a href="/images/enrollment/receipt-example.svg" target="_blank" rel="noopener">
              <img src="/images/enrollment/receipt-example.svg" alt={t('脱敏回单示例，标出 Remarks 和底部 Reference No. 的位置','Masked receipt example marking Remarks and the Reference No. at the bottom','Contoh bukti yang disamarkan, menandai Remarks dan Reference No. di bagian bawah')}/>
            </a>
            <p>{t('点开图片可放大。账号、户名、金额和完整号码已遮挡。','Open the image to enlarge it. Account, name, amount and the full number are hidden.','Buka gambar untuk memperbesar. Rekening, nama, nominal, dan nomor lengkap disembunyikan.')}</p>
          </details>
          <button type="button" className="enrollment-receipt-thumb" onClick={()=>setReceiptExampleOpen(true)}
            aria-label={t('放大查看完整回单示例','Enlarge the full receipt example','Perbesar contoh bukti lengkap')}>
            <img src="/images/enrollment/receipt-example.svg" alt=""/>
          </button>
          </div>
        </div>
        {receiptExampleOpen&&<ReceiptExampleDialog language={language} onClose={()=>setReceiptExampleOpen(false)}/>}
        {proofFeedback}
        <label className="enrollment-file">
          <input ref={proofInput} aria-label={chooseProof} type="file" accept={enrollmentProofAccept+',.png,.jpg,.jpeg,.pdf'}
            required={!file} disabled={busy}
            aria-invalid={fileIssue ? true : undefined} aria-describedby={fileIssue ? 'enrollment-proof-file-issue' : undefined}
            onChange={event => {
              const selected=event.target.files?.[0];
              const issue=selected ? enrollmentProofSelectionIssue(selected) : undefined;
              setFileIssue(issue);
              if(issue)event.target.value='';
              setFile(issue?undefined:selected);
            }}/>
          <span>{file?.name || t('银行回执或截图', 'Bank receipt or screenshot', 'Bukti bank atau tangkapan layar')}</span>
          <strong><Upload size={15} aria-hidden="true"/>{chooseProof}</strong>
        </label>
        {fileIssue&&<p id="enrollment-proof-file-issue" className="enrollment-result-state" data-state="error" role="alert">
          {fileIssue==='too_large'
            ? t('凭证不能超过 2 MB，请选小一点的文件。','Choose a proof file no larger than 2 MB.','Pilih file bukti berukuran maksimal 2 MB.')
            : t('请选择有效的 PNG、JPEG 或 PDF 文件。','Choose a valid PNG, JPEG or PDF file.','Pilih file PNG, JPEG, atau PDF yang valid.')}
        </p>}
        <div className="enrollment-proof-transfer">
          {!!previousTransfers.length&&<PublicSingleSelect
            label={t('这份凭证对应的转账','Transfer shown on this proof','Transfer pada bukti ini')+' *'}
            disabled={busy} placement="auto" bottomBoundary={proofActions} value={selectedTransfer?.id??(newTransfer?'new':unlinkedSupplement?'receipt':'')}
            onChange={value=>onProofTransferChange({amount:'',reference:'',transferId:value||undefined})}
            options={[
              {value:'',label:t('请选择','Select a transfer','Pilih transfer')},
              ...(!isSettledSupplement?[{value:'new',label:t('新一笔已完成的转账','A new transfer already made','Transfer baru yang sudah dilakukan')}]:[]),
              ...(order.canSupplementUnlinkedReceipt?[{value:'receipt',label:t('补充已登记到账的回单','Add proof for a recorded receipt','Tambahkan bukti penerimaan tercatat')}]:[]),
              ...previousTransfers.map(row=>({value:row.id,label:
                t('补充原凭证','Add to an earlier transfer','Tambahkan bukti transfer sebelumnya')+' · '+enrollmentDateFormatter(language,'dateTime',timeZone).format(new Date(row.submittedAt))+' '+enrollmentTimeZoneLabel(timeZone)+(row.amount!==undefined?' · '+formatCurrency(row.amount,language):'')})),
            ]}/>}
          {newTransfer&&<label className="enrollment-proof-field">{t('实际转账金额（Rp）','Amount transferred (Rp)','Nominal yang ditransfer (Rp)')} *
            <input name="reportedAmount" type="number" inputMode="numeric" min="1" max="1000000000" step="1" required disabled={busy}
              value={proofTransfer.amount} onChange={event=>onProofTransferChange({...proofTransfer,amount:event.target.value})}/>
            <span className="enrollment-field-hint">{t('请按银行回执填写。财务会核对实际到账。','Use the details on your bank receipt. Finance will verify the amount received.','Isi sesuai bukti bank. Tim keuangan akan memverifikasi dana yang diterima.')}</span>
          </label>}
          {newTransfer&&<label className="enrollment-proof-field">{t('银行流水号（选填）','Bank reference (optional)','Referensi bank (opsional)')}
            <input name="bankReference" maxLength={120} autoComplete="off" disabled={busy}
              value={proofTransfer.reference} onChange={event=>onProofTransferChange({...proofTransfer,reference:event.target.value})}/>
            <span className="enrollment-field-hint">{t('请填写完整回单底部的 Reference No.','Enter the Reference No. at the bottom of the full receipt.','Isi Reference No. di bagian bawah bukti lengkap.')}</span>
          </label>}
          {!newTransfer&&<p>{t('请按银行回执填写。财务会核对实际到账。','Use the details on your bank receipt. Finance will verify the amount received.','Isi sesuai bukti bank. Tim keuangan akan memverifikasi dana yang diterima.')}</p>}
        </div>
      </section>
      <div ref={proofActions} className="enrollment-proof-actions enrollment-payment-actions">
        {!existingTransferOnly && <p>{t('财务核实足额到账后，报名才算成功。', 'Enrollment is confirmed after Finance verifies full payment.', 'Pendaftaran berhasil setelah pembayaran penuh diverifikasi.')}</p>}
        <button className="enrollment-primary" type="submit" disabled={busy || !file || !canSubmitTransfer} aria-busy={submittingProof}>{submittingProof
          ? t('正在提交凭证…','Submitting proof…','Mengirim bukti…')
          : existingTransferOnly
          ? t(...enrollmentExistingTransferCopy)
          : proofUploadFailed ? t('重新提交凭证','Retry proof submission','Coba kirim bukti lagi')
            : t('提交凭证', 'Submit proof', 'Kirim bukti')}</button>
      </div>
    </form>}
  </>;
}
