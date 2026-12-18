import {useEffect,useRef,useState} from 'react';
import {AdminEditor} from '../admin/AdminEditor';
import {AdminDateField} from '../admin/AdminDateField';
import {AdminSingleSelect} from '../admin/AdminSingleSelect';
import {AdminField,AdminFieldLabel} from '../AdminForm';
import {AdminFormFeedback,AdminFormGrid} from '../AdminFormLayout';
import {createBrowserUuid} from '../../utils/browserUuid';
import {contactPhoneText} from '../../utils/contactPhone';
import {contactEmailText} from '../../utils/contactEmail';
import type {CrmLanguage} from '../../utils/crmLanguage';
import {progressContactTime} from '../../utils/crmProgressDraft';
import {formatCrmEventTime,viewerTimeZone} from '../../utils/crmOperatingTime';
import {enrollmentOpportunityLevels} from '../../utils/enrollmentCatalog';
import {intakeLookup,parseSalesIntake,intakeChannels,intakeNeeds,type IntakePreview,type IntakeReceipt,type SalesIntake} from '../../utils/crmSalesIntake';

const path='/api/crm/sales-intake';
export const initialIntake={fullName:'',whatsapp:'',email:'',source:'',kind:'',summary:'',channel:'',contactDirection:'',
  occurrenceMode:'',localTime:'',goal:'',availability:'',level:''};
type Draft=typeof initialIntake;
type Props={
  lang:CrmLanguage;isLight:boolean;ownerName:string;onClose:()=>void;onSaved:(result:IntakeReceipt)=>void;
  onBusy:(busy:boolean)=>void;onDirty:(dirty:boolean)=>void;
};

export function intakeBody(d:Draft,requestId:string,target?:SalesIntake['target']){
  const {fullName,whatsapp,email,source,kind,summary,level,channel,contactDirection,occurrenceMode}=d;
  let occurredAt:string|undefined;
  if(kind==='discussed'&&occurrenceMode==='specified'){
    try{occurredAt=progressContactTime(d.localTime,viewerTimeZone());}
    catch{throw Error('intake_time');}
  }
  const profile=target?{target,...(target.opportunityId?{sameLearner:true}:{})}:{fullName,source,needs:Object.fromEntries(intakeNeeds.map(key=>[key,d[key]]))};
  return parseSalesIntake({requestId,whatsapp,email,kind,summary,level,...profile,
    ...(kind==='discussed'?{channel,contactDirection,occurrenceMode,occurredAt}:{})});
}

function useIntakePreview({whatsapp,email,level}:Draft){
  const [version,reload]=useState(0);
  const [last,setLast]=useState<{key:string;contactKey:string;value:IntakePreview|'failed'|'denied'}>();
  let payload='',invalid='';
  try{payload=JSON.stringify(intakeLookup({whatsapp,email,level}));}
  catch(e){invalid=(e as Error).message;}
  const key=version+'|'+payload;
  const contactKey=JSON.stringify([version,whatsapp,email]);
  useEffect(()=>{
    if(!payload)return;
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      try{
        const response=await fetch(path+'/preview',{method:'POST',headers:{'Content-Type':'application/json'},
          body:payload,cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)])});
        if(controller.signal.aborted)return;
        if([401,403].includes(response.status)){setLast({key,contactKey,value:'denied'});return;}
        if(!response.ok)throw Error();
        const data=await response.json();
        if(!['new','blocked','existing','ambiguous','unavailable'].includes(data.status)||(data.status==='existing'&&!data.target?.leadId))throw Error();
        if(!controller.signal.aborted)setLast({key,contactKey,value:data});
      }catch{if(!controller.signal.aborted)setLast({key,contactKey,value:'failed'});}
    },450);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[payload,key,contactKey]);
  const current=payload&&last?.key===key?last.value:undefined;
  const loading=!!payload&&!current;
  // Keep the same customer visible while checking a different course. No writes until the new preview arrives.
  const displayed=loading&&last?.contactKey===contactKey?last.value:current;
  return {invalid,loading,retry:()=>reload(v=>v+1),
    match:typeof displayed==='object'?displayed:undefined,failure:typeof current==='string'?current:undefined};
}

export function CrmSalesIntake({lang,isLight,ownerName,onClose,onSaved,onDirty,onBusy}:Props){
  const t=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
  const [draft,setDraft]=useState(initialIntake);
  const [requestId]=useState(createBrowserUuid);
  const {match,invalid,loading,retry,failure}=useIntakePreview(draft);
  const [confirmed,setConfirmed]=useState<SalesIntake['target']>();
  const [busy,setBusy]=useState(false);
  const gate=useRef(false);
  const [error,setError]=useState('');
  const [pending,setPending]=useState<SalesIntake>();
  const [missing,setMissing]=useState(false);
  const locked=busy||!!pending;
  const existing=match?.status==='existing'?match:undefined;
  const discussed=draft.kind==='discussed';
  const needsSummary=!!existing||discussed||!!draft.level||intakeNeeds.some(key=>draft[key].trim());
  const dirty=(!!pending||Object.values(draft).some(Boolean));
  useEffect(()=>onDirty(dirty),[dirty,onDirty]);
  const set=(key:keyof Draft,value:string)=>{
    setError('');
    if(['whatsapp','email','level'].includes(key))setConfirmed(undefined);
    setDraft(previous=>({...previous,[key]:value,...(key==='channel'?{kind:value==='internal'?'internal':'discussed'}:{})}));
  };
  const errorText=(code:string)=>{
    switch(code){
      case 'intake_name':return t('请填写客户姓名。','Enter the customer’s name.','Masukkan nama pelanggan.');
      case 'intake_phone':return contactPhoneText(lang).error;
      case 'intake_email':return contactEmailText(lang).error;
      case 'intake_contact':return t('请填写手机号或邮箱。','Enter a phone number or email.','Masukkan nomor telepon atau email.');
      case 'intake_time':return t('请填写完整、有效且不晚于现在的联系时间。','Enter a valid contact date and time in the past.','Masukkan waktu kontak yang valid dan tidak melebihi saat ini.');
      case 'intake_summary':return t('请补充沟通内容或本次记录的依据。','Describe the conversation or the basis for this entry.','Tuliskan isi percakapan atau dasar catatan ini.');
      case 'intake_changed':
      case 'intake_duplicate':return t('匹配记录已变化，已重新核对。请确认后再保存。','Match changed. Review the updated result before saving.','Kecocokan berubah. Periksa kembali sebelum menyimpan.');
      case 'denied':return t('当前没有操作权限，请联系主管核对。','Check your access with your manager.','Periksa hak akses Anda dengan manajer.');
      case 'lookup':return t('暂时无法核对客户，请重试。','Customer check failed. Try again.','Pemeriksaan gagal. Coba lagi.');
      case 'missing':return t('暂未查到回执。可再次查询，或用原请求重新提交。','No receipt yet. Check again or resubmit the same request.','Bukti belum ditemukan. Periksa lagi atau kirim ulang permintaan yang sama.');
      case 'check':return t('未能查询结果，请稍后再查。','Could not check the result. Check again later.','Hasil belum dapat diperiksa. Periksa lagi nanti.');
      default:return t('请核对输入内容和权限，草稿已保留。','Check the fields and your access. Your draft is retained.','Periksa isian dan akses Anda. Draf tetap tersimpan.');
    }
  };
  const ready=!loading&&(match?.status==='new'||(!!existing&&confirmed===existing.target));
  async function run(action:'save'|'check'){
    if(gate.current||(action==='save'&&(pending?!missing:!ready)))return;
    gate.current=true;setBusy(true);onBusy(true);setError('');
    let sent:SalesIntake|undefined;
    try{
      const checking=action==='check';
      if(!checking)sent=pending??intakeBody(draft,requestId,existing?.target);
      const response=await fetch(path+(checking?'/'+requestId:''),{
        cache:'no-store',signal:AbortSignal.timeout(20000),
        ...(!checking?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(sent)}:{}),
      });
      if(response.status>=500||response.status===408)throw Error();
      const data=await response.json();
      if(!response.ok){
        if(checking&&response.status===404&&data.error==='intake_not_found'){
          setMissing(true);setError('missing');return;
        }
        if([401,403].includes(response.status)){setError('denied');return;}
        if(checking){setError('check');return;}
        if(['intake_duplicate','intake_changed','intake_unavailable_level'].includes(data.error)){setConfirmed(undefined);setPending(undefined);setMissing(false);retry();}
        setError(data.error||'invalid');return;
      }
      const expected=sent??pending;
      if(!expected||data.operationKind!=='sales.intake'||data.customerCreated!==!expected.target||
        (expected.target&&expected.target.leadId!==data.leadId)||
        (expected.target?.opportunityId&&data.opportunityId!==expected.target.opportunityId)||!data.leadId||!data.businessNumber||
        Boolean(data.opportunityId)!==Boolean(expected.level)||Boolean(data.logId)!==Boolean(expected.summary.trim()))throw Error();
      setPending(undefined);onDirty(false);onSaved(data);
    }catch(e){
      if(sent){setPending(sent);setMissing(false);}
      else if((e as Error).message?.startsWith('intake_'))setError((e as Error).message);
      else setError(action==='check'?'check':'invalid');
    }finally{gate.current=false;setBusy(false);onBusy(false);}
  }
  const choose=(key:keyof Draft,label:string,options:string[][],required=true)=>
    <AdminField required={required}>{label}
      <AdminSingleSelect lang={lang} isLight={isLight} required={required} disabled={locked} label={label}
        value={draft[key]} onChange={v=>set(key,v)} emptyLabel={t('请选择','Select','Pilih')}
        options={options.map(([value,label])=>({value,label}))}/>
    </AdminField>;
  const textField=(key:keyof Draft,label:string,maxLength=500,placeholder='')=>
    <AdminField required={key==='fullName'}>{label}
      <input className="admin-text-input" type={key==='whatsapp'?'tel':key==='email'?'email':'text'}
        aria-label={label} autoComplete="off" value={draft[key]} disabled={locked} maxLength={maxLength} placeholder={placeholder}
        onChange={event=>set(key,event.currentTarget.value)}/>
    </AdminField>;
  const phone=t('手机号 / WhatsApp','Phone / WhatsApp','Telepon / WhatsApp');
  const verifyError=invalid&&invalid!=='intake_contact'?errorText(invalid):'';
  const action=existing?
    (draft.level&&!existing.target.opportunityId?t('追加记录并新建商机','Add record and create opportunity','Tambah catatan dan buat peluang'):t('追加记录','Add record','Tambah catatan')):
    draft.level?t('保存客户和商机','Save customer and opportunity','Simpan pelanggan dan peluang'):t('保存客户','Save customer','Simpan pelanggan');
  return <AdminEditor variant="drawer" responsiveForm className="crm-sales-intake" lang={lang} light={isLight}
    busy={busy} required onClose={onClose} title={t('录入客户','Record customer','Catat pelanggan')}
    description={<>
      {t('手机号或邮箱至少填一项，系统自动查重。','Enter a phone number or email. Matches are checked automatically.','Isi telepon atau email. Sistem memeriksa kecocokan otomatis.')}
      {pending&&<AdminFormFeedback lang={lang} state="unknown"/>}
      {error&&<AdminFormFeedback lang={lang} state={missing?'unknown':'error'}>{errorText(error)}</AdminFormFeedback>}
    </>}
    onSubmit={event=>{event.preventDefault();if(!pending)void run('save');}}
    footer={<>
      <button type="button" disabled={busy} onClick={onClose}>{t('取消','Cancel','Batal')}</button>
      {pending?<><button type="button" data-primary disabled={busy} onClick={()=>void run('check')}>{t('查询保存结果','Check save result','Periksa hasil simpan')}</button>
        {missing&&<button type="button" disabled={busy} onClick={()=>void run('save')}>{t('重提原请求','Resubmit original','Kirim ulang')}</button>}</>:
        <button type="submit" data-primary disabled={busy||!ready}>{busy?t('保存中…','Saving…','Menyimpan…'):action}</button>}
    </>}>
    <div data-admin-stack="">
      <div role="group" aria-labelledby="intake-contact-label" data-admin-stack="">
        <span id="intake-contact-label"><AdminFieldLabel required>{t('联系方式','Contact details','Kontak')}</AdminFieldLabel></span>
        <AdminFormGrid>
          {textField('whatsapp',phone,40,'08… / +62…')}
          {textField('email',t('邮箱','Email','Email'),254,'name@example.com')}
        </AdminFormGrid>
      </div>
      {verifyError&&<AdminFormFeedback lang={lang} state="error">{verifyError}</AdminFormFeedback>}
      {loading&&<p role="status">{t('正在核对客户…','Checking customer…','Memeriksa pelanggan…')}</p>}
      {failure&&<AdminFormFeedback lang={lang} state="error">{errorText(failure==='denied'?'denied':'lookup')}
        {failure!=='denied'&&<button type="button" disabled={locked} onClick={retry}>{t('重试','Retry','Coba lagi')}</button>}</AdminFormFeedback>}
      {match?.status==='blocked'&&<AdminFormFeedback lang={lang} state="unknown">
        {t('请核对联系方式或请主管处理。当前无法新建或追加记录。','Check the contact details or ask your manager. Saving is unavailable.','Periksa kontak atau hubungi manajer. Data belum dapat disimpan.')}
      </AdminFormFeedback>}
      {match?.status==='unavailable'&&<AdminFormFeedback lang={lang} state="unknown">
        {t('当前环境不能写入商机。请选择「暂不关联商机」保存沟通。','Opportunities are read-only here. Select No opportunity to save the conversation.','Peluang hanya dapat dibaca. Pilih Tanpa peluang untuk menyimpan percakapan.')}
      </AdminFormFeedback>}
      {match?.status==='ambiguous'&&<AdminFormFeedback lang={lang} state="unknown">
        {t('有多笔同级商机。可选「暂不关联商机」先记录沟通。','Multiple matches at this level. Select No opportunity to save the conversation alone.','Ada beberapa peluang di level ini. Pilih Tanpa peluang untuk mencatat percakapan saja.')}
      </AdminFormFeedback>}
      {existing?<AdminField required>
        <input type="checkbox" checked={confirmed===existing.target} disabled={locked||loading} onChange={e=>setConfirmed(e.currentTarget.checked?existing.target:undefined)}/>
        <span>{existing.target.opportunityId&&!loading
          ?t('确认是同一客户、同一学员，追加到已有商机','Confirm the same customer and learner for the existing opportunity','Konfirmasi pelanggan dan siswa yang sama untuk peluang ini')
          :t('确认是同一客户，追加到原档案','Confirm same customer and add to existing profile','Konfirmasi pelanggan yang sama dan tambahkan ke profil lama')}
          {' · '}{existing.fullName} · {existing.businessNumber}
          {existing.target.opportunityId&&!loading&&<> · {draft.level} · {t('学员','Learner','Siswa')} {existing.learnerName||t('姓名未登记','Name not recorded','Nama belum dicatat')}</>}
        </span>
      </AdminField>:(!match||match.status==='new')&&<AdminFormGrid>
        {textField('fullName',t('客户姓名','Customer name','Nama pelanggan'),191)}
        {textField('source',t('来源说明','Source details','Keterangan sumber'),200,t('例如，老学员转介绍','For example, a learner referral','Misalnya, rujukan siswa'))}
      </AdminFormGrid>}
      <AdminFormGrid>
        {choose('channel',t('沟通方式','Conversation','Percakapan'),[
          ...intakeChannels.map(value=>[value,{
            'Phone Call':t('电话','Phone','Telepon'),WhatsApp:'WhatsApp','Campus Visit':t('校区面访','Campus visit','Kunjungan kampus'),
            Email:t('邮件','Email','Email'),Other:t('其他','Other','Lainnya')}[value]+t(' · 已沟通',' · Connected',' · Terhubung')]),
          ['internal',t('仅建档或内部备注','Profile or internal note only','Profil atau catatan internal')],
        ])}
        {choose('level',t('明确购课意向','Confirmed purchase intent','Minat beli yang jelas'),[
          ['',t('暂不关联商机','No opportunity','Tanpa peluang')],...enrollmentOpportunityLevels.map(level=>[level,level])],false)}
        {discussed&&<>
          {choose('contactDirection',t('发起方','Initiated by','Pemrakarsa'),[
            ['sales',t('销售主动联系','Sales','Sales')],['customer',t('客户主动联系','Customer','Pelanggan')]])}
          {choose('occurrenceMode',t('沟通时间','Contact time','Waktu kontak'),[
            ['specified',t('补录实际时间','Enter the actual time','Masukkan waktu sebenarnya')],
            ['now',t('刚刚发生','Just now','Baru saja')],['unknown',t('具体时间不详','Exact time unknown','Waktu tidak diketahui')]])}
        </>}
      </AdminFormGrid>
      {discussed&&draft.occurrenceMode==='specified'&&<AdminDateField withTime required disabled={locked} lang={lang}
        latest={formatCrmEventTime(new Date().toISOString()).slice(0,16).replace(' ','T')}
        label={t('实际联系时间','Actual contact time','Waktu kontak sebenarnya')} value={draft.localTime} onChange={v=>set('localTime',v)}/>}
      <AdminField required={needsSummary}>{t('沟通内容与中文学习需求','Conversation and Mandarin learning needs','Percakapan dan kebutuhan belajar Mandarin')}
        <textarea className="admin-text-input" rows={4} maxLength={2000} disabled={locked} value={draft.summary}
          placeholder={t('记录客户的中文基础、学习目标、合适的时间和商定的下一步。','Record current ability, goals, availability and agreed next steps.','Catat kemampuan saat ini, tujuan, jadwal, dan langkah yang disepakati.')}
          onChange={event=>set('summary',event.currentTarget.value)}/>
      </AdminField>
      {!existing&&(!match||match.status==='new')&&<AdminFormGrid>
        {textField('goal',t('学习目标','Learning goal','Tujuan belajar'))}
        {textField('availability',t('可上课时段','Availability','Jadwal belajar'))}
      </AdminFormGrid>}
      <div role="status">
        {match?.status==='new'&&<p>{t('新客户负责人','New customer owner','Penanggung jawab baru')} · {ownerName}</p>}
        {existing&&<p>{t('原资料、负责人和已有阶段保持不变。','Existing profile details, owner and stage stay unchanged.','Detail profil, penanggung jawab, dan tahap lama tetap sama.')}</p>}
        {existing?.target.opportunityId&&!loading&&<p>{t('学员不同或无法确认时，选「暂不关联商机」只保存沟通。','If the learner differs or is unknown, select No opportunity to save the conversation only.','Jika siswa berbeda atau belum jelas, pilih Tanpa peluang untuk menyimpan percakapan saja.')}</p>}
        {existing&&discussed&&<p>{t('如有待处理的首次联系任务，将按现有规则完成。','Any pending first-contact task will be completed under existing rules.','Tugas kontak pertama yang tertunda akan selesai sesuai aturan.')}</p>}
        {!loading&&draft.level&&(existing||match?.status==='new')&&<p>{existing?.target.opportunityId?
          t('将追加到已有商机','Will add to the existing opportunity','Akan ditambahkan ke peluang yang ada'):
          t('将新建商机','Will create an opportunity','Akan membuat peluang')} · {draft.level}</p>}
        {!loading&&draft.kind&&(match?.status==='new'||(existing&&draft.level&&!existing.target.opportunityId))&&<p>{discussed?
          t('初始阶段为「需求沟通中」。','Initial stage is Understanding needs.','Tahap awal Menggali kebutuhan.'):
          t('不计为实际联系，初始阶段为「待建立沟通」。','No contact recorded. The initial stage is Awaiting conversation.','Kontak tidak dicatat. Tahap awal Menunggu komunikasi.')}</p>}
      </div>
    </div>
  </AdminEditor>;
}
