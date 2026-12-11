import {enrollmentCourseTitle,enrollmentScheduleLabel,enrollmentClassStartLabel,type PublicEnrollmentClass} from './enrollmentCatalog';
import type {CrmLanguage} from './crmLanguage';
import {contactPurposes,type ContactPurpose} from './contactPreferences';
import {whatsappTemplateDefinition} from './whatsappTemplate';
export const templateSources=['name','course','schedule','start','price'] as const;
export type TemplateSource=typeof templateSources[number];
export type TemplateDraft={selected:string;purpose:ContactPurpose;parameters:string[];buttonParameters:Record<string,string>;classId:string;bindings:Record<string,TemplateSource>;classLink?:string;linkClassId?:string;pendingLink?:{requestId:string;classId:string}};
export function readTemplateDraft(raw:string):TemplateDraft{
 let v:any;try{v=JSON.parse(raw);}catch{};
 const strings=(o:any):Record<string,string>=>o&&typeof o==='object'&&!Array.isArray(o)?Object.fromEntries(Object.entries(o).filter(([k,v])=>/^\d+$/.test(k)&&typeof v==='string')) as Record<string,string>:{};
 return {selected:typeof v?.selected==='string'?v.selected:'',purpose:contactPurposes.includes(v?.purpose)?v.purpose:'answer',parameters:Array.isArray(v?.parameters)?v.parameters.map((p:any)=>typeof p==='string'?p:''):[],buttonParameters:strings(v?.buttonParameters),classId:typeof v?.classId==='string'?v.classId:'',bindings:Object.fromEntries(Object.entries(strings(v?.bindings)).filter(([,s])=>templateSources.includes(s as TemplateSource))) as Record<string,TemplateSource>,...(typeof v?.classLink==='string'?{classLink:v.classLink}:{}),...(typeof v?.linkClassId==='string'?{linkClassId:v.linkClassId}:{}),...(typeof v?.pendingLink?.requestId==='string'&&typeof v?.pendingLink?.classId==='string'?{pendingLink:v.pendingLink}:{})};
}
export function templateLanguage(code:string,fallback:CrmLanguage):CrmLanguage{return code==='id'||code.startsWith('id_')?'id':code==='en'||code.startsWith('en_')?'en':code==='zh'||code.startsWith('zh_')?'zh':fallback;}
export function templateSourceValues(profile:any,row:PublicEnrollmentClass|undefined,lang:CrmLanguage):Record<TemplateSource,string>{
 return {name:typeof profile?.fullName==='string'?profile.fullName:'',course:row?enrollmentCourseTitle(row,lang):'',schedule:row?enrollmentScheduleLabel(row,lang):'',start:row?enrollmentClassStartLabel(row,lang):'',price:row&&Number.isFinite(row.price)?new Intl.NumberFormat(lang==='zh'?'zh-CN':lang,{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(row.price):''};
}
/** Only an explicit staff selection binds a variable to data. Template wording is never guessed. */
export function bindTemplateSource(draft:TemplateDraft,index:number,source:TemplateSource,values:Record<TemplateSource,string>):TemplateDraft{
 const text=values[source];if(!text||text.length>500)return draft;
 const parameters=[...draft.parameters];parameters[index]=text;
 return {...draft,parameters,bindings:{...draft.bindings,[index]:source}};
}
export function editTemplateVariable(draft:TemplateDraft,index:number,text:string):TemplateDraft{
 const parameters=[...draft.parameters];parameters[index]=text;const bindings={...draft.bindings};delete bindings[index];return {...draft,parameters,bindings};
}
export function selectTemplateClass(draft:TemplateDraft,row:PublicEnrollmentClass|undefined,profile:any,lang:CrmLanguage):TemplateDraft{
 const parameters=[...draft.parameters],values=templateSourceValues(profile,row,lang);
 for(const [index,source]of Object.entries(draft.bindings)){if(source!=='name')parameters[Number(index)]=values[source];}
 return {...draft,classId:row?.id??'',parameters,classLink:undefined,linkClassId:undefined,buttonParameters:{}};
}
export function templateLinkSuffix(prefix:string,href:string):string|undefined{
 try{const target=new URL(href),base=new URL(prefix+'example');if(target.origin!==base.origin||!['http:','https:'].includes(target.protocol)||target.username||target.password||!href.startsWith(prefix))return;const suffix=href.slice(prefix.length);if(!suffix||suffix.length>1000||/[\x00-\x20\x7f]/.test(suffix))return;return suffix;}catch{return;}
}
export function templatePartialPreview(data:any,parameters:string[]):string{
 const d=whatsappTemplateDefinition(data);return d?d.body.replace(/\{\{(\d+)\}\}/g,(token,n)=>parameters[Number(n)-1]?.trim()?parameters[Number(n)-1]:token):'';
}
export function supportedTemplate(row:any){return row?.status!=='PAUSED'&&row?.status!=='REJECTED'&&row?.status!=='DISABLED'&&(row?.status===undefined||row.status==='APPROVED')&&row.name!=='hello_world'&&['UTILITY','MARKETING'].includes(row.category)&&!!whatsappTemplateDefinition(row.data);}
