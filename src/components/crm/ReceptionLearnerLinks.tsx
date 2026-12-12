import {useId,useRef,useState} from 'react';
import {Check,ChevronDown,Copy} from 'lucide-react';
import type {CrmLanguage} from '../../utils/crmLanguage';

export const learnerDestinations = [
  ['/enrollment', '选班报名', 'Choose a class', 'Pilih kelas'],
  ['/enrollment/mine', '查看我的报名', 'My registrations', 'Pendaftaran saya'],
  ['/enrollment/interest', '登记课程需求', 'Register course interest', 'Daftarkan minat kursus'],
  ['/hsk', 'HSK 课程目录', 'HSK courses', 'Kursus HSK'],
  ['/chat', '官网咨询', 'Website chat', 'Chat situs'],
  ['/faq', '常见问题', 'Frequently asked questions', 'Pertanyaan umum'],
] as const;

export function ReceptionLearnerLinks({lang}:{lang:CrmLanguage}){
  const [result,setResult]=useState<{url:string;path:string;copied:boolean}>();
  const [expanded,setExpanded]=useState(false);
  const previewId=useId();
  const lastAttempt=useRef(0);
  const label=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
  async function copy(path:string){
    const attempt=++lastAttempt.current;
    const url=new URL(path,window.location.origin).href;
    let copied=false;
    try { await navigator.clipboard.writeText(url); copied=true; } catch { /* Allow manual copying from the preview. */ }
    if(attempt!==lastAttempt.current)return;
    setResult({url,path,copied});
    setExpanded(!copied);
  }
  const destination=learnerDestinations.find(([path])=>path===result?.path);
  return <section className="reception-context-section reception-learner-links"><h3>{label('学员常用链接','Learner links','Tautan siswa')}</h3>
    <div className="learner-link-grid">{learnerDestinations.map(([path,zh,en,id])=>{
      const copied=result?.copied&&result.path===path;
      const Icon=copied?Check:Copy;
      return <button key={path} type="button" data-copied={copied||undefined} onClick={()=>void copy(path)}>
        <Icon size={14} aria-hidden="true"/>{label(zh,en,id)}</button>;
    })}</div>
    {result&&destination&&<div className="learner-link-result">
      <div className="learner-link-feedback"><span role="status">{result.copied?label('已复制','Copied','Disalin'):label('请手动复制','Copy manually','Salin manual')} · {label(destination[1],destination[2],destination[3])}</span>
        <button type="button" aria-expanded={expanded} aria-controls={previewId} onClick={()=>setExpanded(!expanded)}>{expanded?label('收起','Hide','Tutup'):label('查看链接','View link','Lihat tautan')}<ChevronDown size={14} aria-hidden="true"/></button>
      </div>
      <code id={previewId} hidden={!expanded} tabIndex={expanded?0:undefined}>{result.url}</code>
    </div>}
  </section>;
}
