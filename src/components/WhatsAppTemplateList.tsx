import type {CrmLanguage} from '../utils/crmLanguage';
import {whatsappTemplateScenario} from '../utils/whatsappTemplateScenario';
import {AdminCopyAction} from './admin/AdminRecordActions';
import {AdminDisclosure} from './admin/AdminDisclosure';

export type TemplatePreview={
  name:string; language:string; status:string; category:string; compatible:boolean;
  fields:{kind:'HEADER'|'BODY'|'FOOTER'|'BUTTON'|'URL';value:string}[];
};

export function WhatsAppTemplateList({templates,lang}:{templates:TemplatePreview[];lang:CrmLanguage}){
  const translate=(en:string,id:string,zh:string)=>lang==='zh'?zh:lang==='id'?id:en;
  const labels:Record<string,string>={
    APPROVED:translate('Approved','Disetujui','已获批'),PENDING:translate('In review','Dalam tinjauan','审核中'),
    REJECTED:translate('Rejected','Ditolak','已拒绝'),PAUSED:translate('Paused','Dijeda','已暂停'),
    DISABLED:translate('Disabled','Dinonaktifkan','已禁用'),IN_APPEAL:translate('Appeal','Banding','申诉中'),
    UTILITY:translate('Utility','Utilitas','交易服务'),MARKETING:translate('Marketing','Pemasaran','营销'),
    AUTHENTICATION:translate('Authentication','Autentikasi','身份验证'),
    HEADER:translate('Header','Judul','页眉'),BODY:translate('Body','Isi','正文'),FOOTER:translate('Footer','Catatan kaki','页脚'),
    BUTTON:translate('Button text','Teks tombol','按钮名称'),URL:translate('Button URL','URL tombol','按钮链接')
  };
  const languages=new Intl.DisplayNames([lang],{type:'language'});
  function languageName(code:string){
    try{return languages.of(code.replaceAll('_','-'))??code;}catch{return code;}
  }
  const counts=new Map<string,number>();
  for(const template of templates)counts.set(template.status,(counts.get(template.status)??0)+1);
  const copy=(field:string,value:string)=> <AdminCopyAction lang={lang} value={value} label={translate('Copy ','Salin ','复制')+field}/>;
  if(!templates.length)return <p className="integration-note">{translate('No synced templates.','Belum ada templat yang disinkronkan.','暂无已同步模板。')}</p>;
  return <div className="grid min-w-0 gap-2">
    <p role="status" className="integration-note">{translate('Synced','Disinkronkan','已同步')} {templates.length}
      {Array.from(counts,([status,count])=>` · ${labels[status]??status} ${count}`)}</p>
    {templates.map(template=><div key={template.name+'|'+template.language} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
      <AdminDisclosure density="compact" className="min-w-0" heading={<span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-left">
        <strong className="select-text [overflow-wrap:anywhere]">{template.name}</strong>
        {whatsappTemplateScenario(template.name,lang)}
        <span>{languageName(template.language)} · {labels[template.category]??template.category}</span>
        <span className="admin-status" data-tone={template.status==='APPROVED'?'success':template.status==='REJECTED'?'danger':'muted'}>{labels[template.status]??template.status}</span>
      </span>}>
        {template.fields.map(({kind,value},index)=><div key={index} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-2 py-2">
          <div className="min-w-0"><strong>{labels[kind]}</strong>
            <div dir="auto" className="select-text whitespace-pre-wrap [overflow-wrap:anywhere]">{value}</div>
          </div>
          {copy(labels[kind],value)}
        </div>)}
        {!template.fields.length&&<p className="integration-note">{translate('No text available.','Tidak ada teks.','暂无可展示的文本。')}</p>}
      </AdminDisclosure>
      {copy(translate('name','nama','名称'),template.name)}
    </div>)}
  </div>;
}
