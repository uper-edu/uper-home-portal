import {useState} from 'react';
import {Copy} from 'lucide-react';
import type {CrmLanguage} from '../../utils/crmLanguage';

export const learnerDestinations = [
  ['/enrollment', '选班报名', 'Choose a class', 'Pilih kelas'],
  ['/enrollment/mine', '查看我的报名', 'My registrations', 'Pendaftaran saya'],
  ['/enrollment/interest', '登记课程需求', 'Register course interest', 'Daftarkan minat kursus'],
  ['/hsk', 'HSK 课程目录', 'HSK courses', 'Kursus HSK'],
  ['/chat', '官网咨询', 'Website chat', 'Chat situs'],
  ['/faq', '常见问题', 'Frequently asked questions', 'Pertanyaan umum'],
] as const;

export function ReceptionLearnerLinks({origin,lang}:{origin?:string;lang:CrmLanguage}){
  const [result,setResult]=useState<{url:string;copied:boolean}>();
  const label=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
  async function copy(url:string){
    try { await navigator.clipboard.writeText(url); setResult({url,copied:true}); }
    catch { setResult({url,copied:false}); }
  }
  return <section className="reception-context-section"><h3>{label('学员常用链接','Learner links','Tautan siswa')}</h3>
    {origin?learnerDestinations.map(([path,zh,en,id])=><button key={path} type="button" className="reception-customer-action" onClick={()=>void copy(new URL(path,origin).href)}>
      <Copy size={14} aria-hidden="true"/>{label(zh,en,id)}</button>):<p>{label('学员站点地址尚未配置','Learner site address is unavailable','Alamat situs siswa belum tersedia')}</p>}
    {result&&<div role="status">{result.copied?label('已复制','Copied','Disalin'):label('请选择并复制链接','Select and copy the link','Pilih dan salin tautan')} <input readOnly value={result.url} aria-label={label('学员链接','Learner link','Tautan siswa')} onFocus={event=>event.currentTarget.select()}/></div>}
  </section>;
}
