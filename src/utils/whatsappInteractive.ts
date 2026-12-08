import {normalizeEnrollmentLevels,type EnrollmentCatalogLevel} from './enrollmentLevelFilter.ts';
export type WhatsAppLanguage='zh'|'en'|'id';
export type WhatsAppEnrollmentBrowse={level?:EnrollmentCatalogLevel;levels?:EnrollmentCatalogLevel[];format?:'standard'|'small';period?:'weekday-evening'|'weekend'|'mixed'};
export function readWhatsAppEnrollmentBrowse(value:unknown):WhatsAppEnrollmentBrowse|undefined{
  if(!value||typeof value!=='object'||Array.isArray(value))return;
  const row=value as WhatsAppEnrollmentBrowse;
  if(Object.keys(row).some(k=>!['level','levels','format','period'].includes(k))||row.level!==undefined&&!['1','2','3','4'].includes(row.level)||row.format!==undefined&&!['standard','small'].includes(row.format))return;
  const levels=row.levels===undefined?undefined:normalizeEnrollmentLevels(row.levels);
  if(row.levels!==undefined&&(!levels?.length||!!row.level)||row.period!==undefined&&!['weekday-evening','weekend','mixed'].includes(row.period))return;
  return {...(row.level?{level:row.level}:{}),...(levels?{levels}:{}),...(row.format?{format:row.format}:{}),...(row.period?{period:row.period}:{})};
}
export function whatsAppBrowseLabel(browse:WhatsAppEnrollmentBrowse,language:WhatsAppLanguage){
  const level=browse.level?'HSK'+browse.level:browse.levels?.length?'HSK'+browse.levels.join('/') : '';
  if(browse.period||(browse.levels?.length??0)>1)return {zh:'查看匹配班次',en:'View matching class',id:'Lihat kelas sesuai'}[language];
  if(language==='zh')return '查看'+level+(browse.format==='small'?'小班':browse.format==='standard'?'标准班':level?'班次':'全部课程');
  if(language==='id')return 'Lihat '+(level|| (browse.format?'kelas':'semua kelas'))+(browse.format==='small'?' kecil':browse.format==='standard'?' standar':'');
  return 'View '+(level|| (browse.format==='small'?'small classes':browse.format==='standard'?'standard':'all classes'))+(level?(browse.format==='small'?' small':browse.format==='standard'?' standard':' classes'):'');
}
export function parseWhatsAppBrowseToken(value:unknown){
  if(typeof value!=='string')return;
  const match=/^c\.([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.([A-Za-z0-9_-]{43})$/.exec(value);
  return match?{messageId:match[1],token:match[2]}:undefined;
}
export type WhatsAppListRow={id:string;title:string;description:string};
export type WhatsAppInteractive=
  |{type:'list';body:{text:string};action:{button:string;sections:{title?:string;rows:WhatsAppListRow[]}[]}}
  |{type:'cta_url';body:{text:string};action:{name:'cta_url';parameters:{display_text:string;url:string}}};
export const whatsAppLanguage=(value:unknown):WhatsAppLanguage=>value==='zh'||value==='id'?value:'en';
export function whatsAppClassCopy(language:WhatsAppLanguage){
  return {
    zh:{choose:'选择班次',enroll:'查看班次并报名',start:'首次上课',schedule:'上课时间',price:'课程学费',china:'中国老师',
      unavailable:'这个班次目前无法报名。请告诉我你方便的时间，我再帮你查找可报名的班次。',
      invalid:'这个班次选项暂时无法使用。请重新选择，或告诉我你想上的班次。',
      available:'以下班次目前仍可报名，请选择一个查看详情。',selected:'已选择班次',standard:'标准班',small:'小班'},
    en:{choose:'Choose a class',enroll:'View class & enroll',start:'First class',schedule:'Schedule',price:'Course fee',china:'Teacher from China',
      unavailable:'This class is no longer available for enrollment. Tell me your preferred schedule and I can check the current options.',
      invalid:'This class option cannot be used. Please choose again or tell me which class you would like.',
      available:'These classes are currently available. Choose one to see its details.',selected:'Selected class',standard:'Standard',small:'Small Group'},
    id:{choose:'Pilih kelas',enroll:'Lihat & daftar',start:'Kelas pertama',schedule:'Jadwal',price:'Biaya kursus',china:'Guru dari Tiongkok',
      unavailable:'Kelas ini sudah tidak tersedia untuk pendaftaran. Beri tahu jadwal yang Anda inginkan agar saya dapat mencarikan pilihan lain.',
      invalid:'Pilihan kelas ini tidak dapat digunakan. Silakan pilih kembali atau beri tahu kelas yang Anda inginkan.',
      available:'Kelas berikut masih tersedia. Pilih salah satu untuk melihat detailnya.',selected:'Kelas pilihan',standard:'Standar',small:'Kelas Kecil'},
  }[language];
}
const bounded=(value:unknown,max:number):value is string=>typeof value==='string'&&!!value.trim()&&[...value].length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value);
export function whatsAppInteractiveUrl(value:unknown):string|undefined{
  if(typeof value!=='string'||value.length>2048)return;
  try{const url=new URL(value);if(url.username||url.password)return;
    if(url.protocol==='https:'&&(url.hostname==='uperedu.com'||url.hostname.endsWith('.uperedu.com'))||url.protocol==='http:'&&url.hostname==='localhost')return url.href;
  }catch{/* A malformed URL is never rendered or sent. */}
}
/** Only the supported native message subset crosses the sender/CRM boundary. */
export function readWhatsAppInteractive(value:unknown):WhatsAppInteractive|undefined{
  const x=value as WhatsAppInteractive;
  if(!x||!bounded(x.body?.text,1024))return;
  if(x.type==='cta_url'){
    const p=x.action?.parameters;
    if(x.action?.name!=='cta_url'||!bounded(p?.display_text,20)||!whatsAppInteractiveUrl(p.url))return;
    return {type:'cta_url',body:{text:x.body.text},action:{name:'cta_url',parameters:{display_text:p.display_text,url:p.url}}};
  }
  if(x.type!=='list'||!bounded(x.action?.button,20)||!Array.isArray(x.action.sections)||x.action.sections.length!==1)return;
  const section=x.action.sections[0];
  if(!section||!Array.isArray(section.rows)||!section.rows.length||section.rows.length>10||section.title!==undefined&&!bounded(section.title,24))return;
  const seen=new Set<string>();
  for(const row of section.rows){
    if(!row||!bounded(row.id,200)||!bounded(row.title,24)||!bounded(row.description,72)||seen.has(row.id))return;seen.add(row.id);
  }
  return {type:'list',body:{text:x.body.text},action:{button:x.action.button,sections:[{...(section.title?{title:section.title}:{}),rows:section.rows.map(({id,title,description})=>({id,title,description}))}]}};
}
export const whatsAppClassSelectionPrefix='uper-class:';
export const whatsAppClassRowId=(messageId:string,classId:string)=>whatsAppClassSelectionPrefix+messageId+':'+classId;
/** This parses a product-control identifier, never customer language or intent. */
export function parseWhatsAppClassRowId(value:unknown){
  if(typeof value!=='string')return;
  const uuid='[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
  const match=new RegExp('^'+whatsAppClassSelectionPrefix+'('+uuid+'):('+uuid+')$').exec(value);
  return match?{messageId:match[1],classId:match[2]}:undefined;
}
