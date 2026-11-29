import {useEffect,useId,useRef,useState,type FormEvent} from 'react';
import {Copy,Search} from 'lucide-react';
import {AdminEditor} from '../admin/AdminEditor';
import {AdminPageAction} from '../admin/AdminPageAction';
import {AdminSearchField} from '../admin/AdminSearchField';
import {AdminFieldLabel} from '../AdminForm';
import {AdminFormFeedback,AdminFormSection,AdminFormSummary} from '../AdminFormLayout';
import {enrollmentCopy} from '../../utils/enrollmentCatalog';
import {enrollmentConsultationParameter,enrollmentSalesReferenceParameter} from '../../utils/promotionNavigation';
import type {CrmLanguage} from '../../utils/crmLanguage';

type Consultation={reference:string;verified:boolean;consultationSurface?:string;landingPath?:string;promotionName?:string;campaign?:string;enrollmentLevels?:string[]};
type Feedback='invalid'|'not-found'|'failed'|'denied'|'link-failed'|'copied'|'copy-failed';

export function CrmEnrollmentConsultation({lang,light,onClose}:{lang:CrmLanguage;light:boolean;onClose:()=>void}) {
  const t=(copy:readonly [string,string,string])=>enrollmentCopy(lang,copy);
  const inputId=useId();
  const [code,setCode]=useState('');
  const [result,setResult]=useState<Consultation>();
  const [bookingLink,setBookingLink]=useState<string>();
  const [feedback,setFeedback]=useState<Feedback>();
  const [busy,setBusy]=useState(false);
  const pending=useRef<AbortController|undefined>(undefined);
  useEffect(()=>()=>pending.current?.abort(),[]);
  const messages={
    invalid:t(['请输入消息中的完整咨询编号。','Enter the full code from the message.','Masukkan kode lengkap dari pesan.']),
    'not-found':t(['未找到有效咨询。请核对编号。','No active consultation found. Check the code.','Konsultasi aktif tidak ditemukan. Periksa kodenya.']),
    failed:t(['查询失败，请重试。','Could not search. Please retry.','Pencarian gagal. Silakan coba lagi.']),
    denied:t(['当前账号无法查询咨询。','This account cannot look up consultations.','Akun ini tidak dapat mencari konsultasi.']),
    'link-failed':t(['暂时无法生成报名链接，请重试。','Could not create the enrollment link. Please retry.','Tautan pendaftaran gagal dibuat. Silakan coba lagi.']),
    copied:t(['报名链接已复制。','Enrollment link copied.','Tautan pendaftaran disalin.']),
    'copy-failed':t(['复制失败。可手动选择并复制下方链接。','Could not copy. Select and copy the link manually.','Gagal menyalin. Pilih dan salin tautan secara manual.']),
  };
  async function search(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(pending.current)return;
    setResult(undefined);
    setBookingLink(undefined);
    setFeedback(undefined);
    if(!/^[A-F0-9]{8}-[A-F0-9]{4}$/i.test(code.trim())){setFeedback('invalid');return;}
    const controller=new AbortController();
    pending.current=controller;
    setBusy(true);
    try{
      const response=await fetch('/api/crm/enrollment/consultation?'+new URLSearchParams({code:code.trim()}),
        {cache:'no-store',signal:controller.signal});
      if(controller.signal.aborted)return;
      if(response.status===401||response.status===403){setFeedback('denied');return;}
      if(!response.ok)throw Error('Consultation lookup failed');
      const data=await response.json();
      if(controller.signal.aborted)return;
      if(data.consultation)setResult(data.consultation);
      else setFeedback('not-found');
    }catch{
      if(!controller.signal.aborted)setFeedback('failed');
    }finally{
      pending.current=undefined;
      if(!controller.signal.aborted)setBusy(false);
    }
  }
  async function copyLink(){
    if(!result||pending.current)return;
    setFeedback(undefined);
    const controller=new AbortController();
    pending.current=controller;
    setBusy(true);
    try{
      let link=bookingLink;
      if(!link){
        const response=await fetch('/api/crm/enrollment/consultation/link',{
          method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,
          body:JSON.stringify({reference:result.reference}),
        });
        if(controller.signal.aborted)return;
        if(response.status===401||response.status===403||response.status===404){
          setResult(undefined);
          setFeedback(response.status===404?'not-found':'denied');
          return;
        }
        if(!response.ok)throw Error('Enrollment link creation failed');
        const {salesReference}=await response.json();
        if(!salesReference)throw Error('Missing enrollment link reference');
        if(controller.signal.aborted)return;
        const query=new URLSearchParams({
          [enrollmentConsultationParameter]:result.reference,[enrollmentSalesReferenceParameter]:salesReference,
        });
        if(result.enrollmentLevels?.length)query.set('level',result.enrollmentLevels.join(','));
        link=new URL('/enrollment?'+query,window.location.origin).href;
        setBookingLink(link);
      }
      try{
        await navigator.clipboard.writeText(link);
        if(!controller.signal.aborted)setFeedback('copied');
      }catch{
        if(!controller.signal.aborted)setFeedback('copy-failed');
      }
    }catch{
      if(!controller.signal.aborted)setFeedback('link-failed');
    }finally{
      pending.current=undefined;
      if(!controller.signal.aborted)setBusy(false);
    }
  }
  return <AdminEditor lang={lang} light={light} onClose={onClose} onSubmit={search} required
    title={t(['查找 WhatsApp 咨询','Find WhatsApp consultation','Cari konsultasi WhatsApp'])}
    description={t(['输入学员消息里的咨询编号。','Enter the consultation code from the learner’s message.','Masukkan kode konsultasi dari pesan peserta.'])}
    footer={result
      ?<AdminPageAction variant="primary" icon={Copy} label={t(['复制报名链接','Copy enrollment link','Salin tautan pendaftaran'])}
        loading={busy} onClick={()=>void copyLink()}/>
      :<AdminPageAction variant="primary" type="submit" icon={Search} loading={busy} disabled={!code.trim()}
        label={t(['查找','Find','Cari'])}/>}>
    <AdminFormSection title={<label htmlFor={inputId}><AdminFieldLabel required>
      {t(['咨询编号','Consultation code','Kode konsultasi'])}
    </AdminFieldLabel></label>}>
      <AdminSearchField id={inputId} label={t(['咨询编号','Consultation code','Kode konsultasi'])}
        value={code} maxLength={24} disabled={busy} onChange={value=>{setCode(value);setResult(undefined);setBookingLink(undefined);setFeedback(undefined);}}/>
    </AdminFormSection>
    {result&&<AdminFormSection title={t(['咨询来源','Consultation source','Sumber konsultasi'])}>
      <AdminFormSummary fields={[
        [t(['发起咨询页','Consultation page','Halaman konsultasi']),result.consultationSurface??'—'],
        [t(['推广来源','Promotion source','Sumber promosi']),result.verified?
          t(['已识别','Identified','Teridentifikasi']):t(['来源未知','Unknown source','Sumber tidak diketahui'])],
        ...(result.verified?[
          [t(['初始落地页','Original landing page','Halaman tujuan awal']),result.landingPath==='/'?t(['首页','Homepage','Beranda']):result.landingPath??'—'],
          [t(['活动','Campaign','Kampanye']),result.campaign??'—'],
          [t(['推广入口','Promotion','Promosi']),result.promotionName??'—'],
        ] as const:[]),
      ]}/>
      {feedback==='copy-failed'&&bookingLink&&<input type="text" readOnly value={bookingLink}
        aria-label={t(['报名链接','Enrollment link','Tautan pendaftaran'])} onFocus={event=>event.currentTarget.select()}/>}
    </AdminFormSection>}
    {feedback&&<AdminFormFeedback lang={lang} state={feedback==='copied'?'saved':'error'}>{messages[feedback]}</AdminFormFeedback>}
  </AdminEditor>;
}
