import {createWhatsAppEnrollmentContext,createWhatsAppBrowseContext,createWhatsAppPreferenceContext,createWhatsAppWorkspaceContext} from './whatsappEnrollment.ts';
import {whatsAppNoMatchPreference,whatsAppPreferenceLabel,whatsAppPreferenceReply} from '../../src/utils/whatsappPreference.ts';
import {waEnvironment,readWhatsAppSettings} from './whatsappSettings.ts';
import {chatWorkspaceEntry,type ChatWorkspaceEntry} from '../../src/utils/chatWorkspaceAction.ts';
import type {WhatsAppConsultation} from './whatsappConsultation.ts';
import {enrollmentClassStart,enrollmentClassStartLabel,enrollmentCourseTitle,enrollmentScheduleLabel,type PublicEnrollmentClass} from '../../src/utils/enrollmentCatalog.ts';
import {readWhatsAppInteractive,readWhatsAppEnrollmentBrowse,whatsAppBrowseLabel,whatsAppClassCopy,whatsAppLanguage,whatsAppClassRowId,parseWhatsAppClassRowId,whatsAppClassSelectionPrefix,type WhatsAppLanguage,type WhatsAppInteractive} from '../../src/utils/whatsappInteractive.ts';
import {classOfferFingerprint,courseOfferAllowed,consultationPolicyVersion,type CourseDecision} from '../../src/utils/consultationPolicy.ts';
import {normalizeEnrollmentIntent,enrollmentClassMatchesTiming,enrollmentFirstDateMatches,enrollmentLevelMatches} from '../../src/utils/enrollmentGuidance.ts';

type ClassRead=typeof import('./enrollmentCatalog.ts').readPublicEnrollmentClasses;
const readPublicEnrollmentClasses:ClassRead=(...args)=>import('./enrollmentCatalog.ts').then(c=>c.readPublicEnrollmentClasses(...args));
type ContextCreate=typeof createWhatsAppEnrollmentContext;
export type WhatsAppClassMessage={kind:'text'|'interactive';body:string;data:{language:WhatsAppLanguage;workspaceEntry?:ChatWorkspaceEntry;interactive?:WhatsAppInteractive;classChoices?:{rowId:string;classId:string}[];selectedClassId?:string;enrollmentBrowseContext?:{tokenHash:string;expiresAt:string;source:any;destinationHash?:string};enrollmentBrowseSelection?:unknown;enrollmentPreference?:boolean;courseActionFingerprint?:string;courseDecision?:CourseDecision;classCriteria?:Record<string,unknown>;policyVersion?:string}};
const money=(row:PublicEnrollmentClass)=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(row.price);
const clip=(text:string,max:number)=>[...text].length>max?[...text].slice(0,max-1).join('')+'…':text;
function classDate(row:PublicEnrollmentClass){
  const date=enrollmentClassStart(row);if(!date)throw Error('whatsapp_class_date_invalid');
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:row.timeZone??'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
  return ['year','month','day'].map(key=>parts.find(p=>p.type===key)!.value).join('-');
}
export function whatsAppClassSummary(row:PublicEnrollmentClass,language:WhatsAppLanguage){
  const copy=whatsAppClassCopy(language);
  return [enrollmentCourseTitle(row,language),copy.start+': '+enrollmentClassStartLabel(row,language),
    copy.schedule+': '+enrollmentScheduleLabel(row,language),copy.price+': '+money(row),row.teacherType==='foreign'?copy.china:''].filter(Boolean).join('\n');
}
export async function prepareWhatsAppClassMessage(db:any,conversation:any,result:WhatsAppConsultation,messageId:string,clock=new Date(),{
  readClasses=readPublicEnrollmentClasses,createContext=createWhatsAppEnrollmentContext,
  history=[],currentText='',explicitSelection=false,
}:{readClasses?:ClassRead;createContext?:ContextCreate;history?:any[];currentText?:string;explicitSelection?:boolean}={}):Promise<WhatsAppClassMessage>{
  const language=whatsAppLanguage(result.language),copy=whatsAppClassCopy(language);
  const base={language,courseDecision:result.courseDecision,policyVersion:consultationPolicyVersion,classCriteria:result.classCriteria};
  const plain=():WhatsAppClassMessage=>({kind:'text',body:result.reply,data:base});
  const previous=[...history].reverse().find(m=>m.direction==='out'&&m.data?.courseActionFingerprint)?.data.courseActionFingerprint;
  if(result.workspaceEntry){
    const entry=chatWorkspaceEntry(result.workspaceEntry.action,language);
    if(!entry||entry.action==='learning_profile'||result.classIds.length||result.enrollmentBrowse||result.enrollmentPreference)throw Error('whatsapp_workspace_invalid');
    const settings=await readWhatsAppSettings(db),{url,context}=createWhatsAppWorkspaceContext(conversation,messageId,entry,settings.enrollmentOrigin,clock);
    const label=entry.action==='assessment_result'?{zh:'查看我的测评',en:'View my assessment',id:'Lihat hasil tes'}[language]:{zh:'打开免费测评',en:'Free HSK assessment',id:'Tes HSK gratis'}[language];
    const interactive=readWhatsAppInteractive({type:'cta_url',body:{text:result.reply},action:{name:'cta_url',parameters:{display_text:label,url}}});
    if(!interactive)throw Error('whatsapp_workspace_invalid');
    return {kind:'interactive',body:result.reply,data:{...base,workspaceEntry:entry,interactive,enrollmentBrowseContext:context}};
  }
  if(result.enrollmentPreference){
    const settings=await readWhatsAppSettings(db);
    const action=whatsAppNoMatchPreference(result.classCriteria,await readClasses(db,{summaryOnly:true}));
    if(!action||result.classIds.length||result.enrollmentBrowse)throw Error('whatsapp_preference_invalid');
    const fingerprint=JSON.stringify(['preference',action]);
    if(!courseOfferAllowed('browse',fingerprint,previous,result.courseDecision,currentText,explicitSelection))return plain();
    const {url,context}=createWhatsAppPreferenceContext(conversation,messageId,action,language,settings.enrollmentOrigin,clock);
    const body=whatsAppPreferenceReply(action,language,result.reply);
    const interactive=readWhatsAppInteractive({type:'cta_url',body:{text:body},action:{name:'cta_url',parameters:{display_text:whatsAppPreferenceLabel(language),url}}});
    if(!interactive)throw Error('whatsapp_preference_invalid');
    return {kind:'interactive',body,data:{...base,interactive,enrollmentBrowseContext:context,enrollmentPreference:true,courseActionFingerprint:fingerprint}};
  }
  if(result.enrollmentBrowse){
    const browse=readWhatsAppEnrollmentBrowse(result.enrollmentBrowse);if(!browse||result.classIds.length)throw Error('whatsapp_browse_invalid');
    const fingerprint=JSON.stringify(['browse',browse.level?[browse.level]:browse.levels??[],browse.format??'',browse.period??'']);
    if(!courseOfferAllowed('browse',fingerprint,previous,result.courseDecision,currentText,explicitSelection))return plain();
    const settings=await readWhatsAppSettings(db);
    const {url,context}=createWhatsAppBrowseContext(conversation,messageId,browse,language,settings.enrollmentOrigin,clock);
    const display_text=result.adOpeningBrowse?{id:'Lihat jadwal & biaya',en:'Schedule & fees',zh:'查看课表和费用'}[language]:whatsAppBrowseLabel(browse,language);
    const interactive=readWhatsAppInteractive({type:'cta_url',body:{text:result.reply},action:{name:'cta_url',parameters:{display_text,url}}});
    if(!interactive)throw Error('whatsapp_browse_invalid');
    return {kind:'interactive',body:result.reply,data:{...base,interactive,enrollmentBrowseContext:context,enrollmentBrowseSelection:browse,courseActionFingerprint:fingerprint}};
  }
  if(!result.classIds.length)return plain();
  const requested=[...new Set(result.classIds)].slice(0,10);
  const available=await readClasses(db,{classIds:requested,summaryOnly:true});
  const criteria=result.classCriteria?normalizeEnrollmentIntent({...result.classCriteria,kind:'recommend'}):undefined;
  const matches=(row:PublicEnrollmentClass)=>!criteria||!criteria.needsReview&&!criteria.invalidLevel&&(!criteria.level||enrollmentLevelMatches(criteria.level,row.level))&&
    (!criteria.period||criteria.period===row.period)&&(!criteria.format||criteria.format===row.format)&&
    (!criteria.maximumTotal||row.price<=criteria.maximumTotal)&&enrollmentFirstDateMatches(criteria,row)&&enrollmentClassMatchesTiming(criteria,row);
  const classes=requested.flatMap(id=>{const row=available.find(c=>c.id===id&&c.availability!=='full'&&matches(c));return row?[row]:[];});
  if(!classes.length)return {kind:'text',body:copy.unavailable,data:{language}};
  const fingerprint=classOfferFingerprint(classes);
  if(!courseOfferAllowed('class',fingerprint,previous,result.courseDecision,currentText,explicitSelection))return plain();
  // One surviving option still needs a clear identity if other recommendations closed.
  const body=classes.length===requested.length?result.reply:classes.length===1?whatsAppClassSummary(classes[0],language):copy.available;
  if([...body].length>1024)throw Error('whatsapp_interactive_body_too_long');
  let interactive:WhatsAppInteractive;
  if(classes.length===1){
    const url=await createContext(db,conversation,classes[0].id,clock);
    interactive={type:'cta_url',body:{text:body},action:{name:'cta_url',parameters:{display_text:copy.enroll,url}}};
  }else{
    const rows=classes.map(row=>{
      const price=money(row),prefix=row.level+' · ',suffix=' · '+price;
      return {id:whatsAppClassRowId(messageId,row.id),title:(row.format==='small'?copy.small:copy.standard)+' · '+classDate(row),
        description:prefix+clip(enrollmentScheduleLabel(row,language),72-[...prefix+suffix].length)+suffix};
    });
    interactive={type:'list',body:{text:body},action:{button:copy.choose,sections:[{rows}]}};
  }
  const valid=readWhatsAppInteractive(interactive);if(!valid)throw Error('whatsapp_interactive_invalid');
  return {kind:'interactive',body,data:{...base,interactive:valid,courseActionFingerprint:fingerprint,...(valid.type==='list'?{classChoices:classes.map(row=>({rowId:whatsAppClassRowId(messageId,row.id),classId:row.id}))}:{selectedClassId:classes[0].id})}};
}

/** A signed menu reply is resolved only against the offer in this same conversation. */
export async function resolveWhatsAppClassSelection(db:any,conversation:any,message:any,readClasses:ClassRead=readPublicEnrollmentClasses):Promise<WhatsAppConsultation|null>{
  const input=message?.data?.interactive;
  if(input?.type!=='list_reply'||typeof input.list_reply?.id!=='string'||!input.list_reply.id.startsWith(whatsAppClassSelectionPrefix))return null;
  const selection=parseWhatsAppClassRowId(input.list_reply.id);
  const offer=selection?(await db.query("SELECT id,provider_id,state,data FROM whatsapp_messages WHERE environment=:p1 AND id=:p2 AND conversation_id=:p3 AND direction='out' AND kind='interactive'",[waEnvironment(),selection.messageId,conversation.id])).rows[0]:undefined;
  const language=whatsAppLanguage(offer?.data?.language),copy=whatsAppClassCopy(language);
  const reply=(text:string,classIds:string[]=[]):WhatsAppConsultation=>({reply:text,classIds,language,courseDecision:{purpose:classIds.length?'enroll':'answer',repeat:'none'},humanRequested:false,courseEnquiry:!!classIds.length,stopContact:false,evidenceMessageIds:[message.id]});
  const interactive=readWhatsAppInteractive(offer?.data?.interactive);
  const choice=Array.isArray(offer?.data?.classChoices)?offer.data.classChoices.find((row:any)=>row?.rowId===input.list_reply.id&&row.classId===selection?.classId):undefined;
  if(!selection||!choice||interactive?.type!=='list'||!interactive.action.sections.some(s=>s.rows.some(r=>r.id===input.list_reply.id))||
    !['accepted','sent','delivered','read','simulated'].includes(offer.state)||
    message.data?.replyTo&&message.data.replyTo!==offer.provider_id)return reply(copy.invalid);
  const selected=(await readClasses(db,{classIds:[choice.classId],summaryOnly:true})).find(row=>row.id===choice.classId&&row.availability!=='full');
  return selected?reply(whatsAppClassSummary(selected,language),[selected.id]):reply(copy.unavailable);
}
