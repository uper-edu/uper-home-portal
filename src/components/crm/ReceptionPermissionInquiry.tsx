import {useState} from 'react';
import {MessageCircleQuestion,Plus,Sparkles} from 'lucide-react';
import {AdminSingleSelect} from '../admin/AdminSingleSelect';
import {CrmOperationLayer} from './CrmOperationLayer';
import {permissionText} from '../../utils/receptionContactPermission';
import {currentInquiryHint,inquiryAvailable,permissionQuestions,withInquiryDraft} from '../../utils/contactInquiry';
import {contactTopics,type ContactTopic} from '../../utils/contactPreferences';
import type {CrmLanguage} from '../../utils/crmLanguage';

type Props={thread:any;messages:any[];draft:string;lang:CrmLanguage;isLight:boolean;now:number;onInsert:(next:string,topic:ContactTopic)=>void};
export function ReceptionPermissionInquiry({thread,messages,draft,lang,isLight,now,onInsert}:Props){
 const {t,topics}=permissionText(lang);
 const hint=currentInquiryHint(thread,messages,now);
 const recent=messages.slice().reverse().find(m=>m.direction==='out'&&['id','en','zh'].includes(m.data?.language));
 const [language,setLanguage]=useState<CrmLanguage>(recent?.data.language??'id');
 const [show,setShow]=useState(false);
 if(!inquiryAvailable(thread,now))return null;
 const title=t('询问联系意愿','Ask about updates','Tanyakan izin');
 const suggestions=hint?[hint.topic,...contactTopics.filter(topic=>topic!==hint.topic)]:contactTopics;
 return <>
  <button type="button" className="reception-ask" aria-label={title} aria-haspopup="dialog" title={title} onClick={()=>setShow(true)}>
   <MessageCircleQuestion size={17}/><span>{t('询问意愿','Ask permission','Tanya izin')}</span>
  </button>
  {show&&<CrmOperationLayer className="reception-ask-layer" customerContext={false} title={title} context={thread.name} lang={lang} isLight={isLight} onClose={()=>setShow(false)}>
   <p>{t('先答复客户，再选一个相关问题加入草稿。客户可以拒绝，未回复不代表同意。','Answer the enquiry first. Add one relevant question to the draft. Customers may decline. Silence is not consent.','Jawab pertanyaan dahulu. Tambahkan satu pertanyaan yang relevan ke draf. Pelanggan boleh menolak. Diam bukan persetujuan.')}</p>
   <AdminSingleSelect label={t('话术语言','Message language','Bahasa pesan')} value={language} onChange={value=>setLanguage(value as CrmLanguage)} lang={lang} isLight={isLight} options={[{value:'id',label:'Bahasa Indonesia'},{value:'zh',label:'中文'},{value:'en',label:'English'}]}/>
   {suggestions.map(topic=>{
    const next=withInquiryDraft(draft,topic,language);
    return <article key={topic} data-suggested={topic===hint?.topic}>
     <strong>{topics[topic]}</strong>
     {topic===hint?.topic&&<span><Sparkles size={14}/>{t('AI 建议询问','AI suggestion','Saran AI')}</span>}
     <p lang={language}>{permissionQuestions[topic][language]}</p>
     <button type="button" className="crm-work-button" disabled={!next} onClick={()=>{
      if(!next||!inquiryAvailable(thread,Date.now()))return;
      onInsert(next,topic);setShow(false);
     }}><Plus size={14}/>{t('加入草稿','Add to draft','Tambahkan ke draf')}</button>
    </article>
   })}
   {!withInquiryDraft(draft,suggestions[0],language)&&<p role="status">{t('请检查草稿中是否已有询问，或精简内容后再试。','Check for an existing question or shorten the draft.','Cek apakah sudah ada pertanyaan atau persingkat draf.')}</p>}
  </CrmOperationLayer>}
 </>;
}
