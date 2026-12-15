import {contactRequest,contactStop,contactTopics,type ContactTopic} from './contactPreferences.ts';
import {customerWindow} from './whatsapp.ts';
import type {CrmLanguage} from './crmLanguage';

export type InquiryHint={topic:ContactTopic;messageId:string};
type Message={id:string;direction:string;kind?:string;actor?:string;body?:string;state?:string;data?:{permissionHint?:InquiryHint;permissionPrompt?:ContactTopic;language?:string}};
type Thread={channel:string;lastInboundAt?:unknown;contactReviewRequired?:boolean;contactReviewPending?:boolean;profile?:unknown};

// Private sales hints carry a topic and a pointer, never model-generated wording or consent.
export function readInquiryHint(value:unknown,messages:Message[],ids:readonly string[]):InquiryHint|undefined{
 const v=value as Partial<InquiryHint>|null;
 if(!v?.topic||!contactTopics.includes(v.topic)||!v.messageId||ids.length!==1||v.messageId!==ids[0])return;
 const source=messages.find(m=>m.id===v.messageId&&m.direction==='in'&&m.kind==='text');
 if(source?.body?.trim())return {messageId:v.messageId,topic:v.topic};
}
export function inquiryAvailable(thread:Thread,now:number){
 return thread.channel==='whatsapp'&&!!thread.profile&&customerWindow(thread.lastInboundAt,now)&&
   !thread.contactReviewPending&&!thread.contactReviewRequired&&!contactStop(thread.profile,'whatsapp',true)&&
   !contactRequest(thread.profile,'marketing');
}
export function currentInquiryHint(thread:Thread,messages:Message[],now:number){
 if(!inquiryAvailable(thread,now))return;
 const reverse=messages.slice().reverse();
 const latest=reverse.find(m=>m.direction==='in'&&m.kind!=='reaction');
 const reply=reverse.find(m=>m.direction==='out');
 if(!latest||!reply||reply.actor!=='ai'||!['delivered','read','simulated'].includes(reply.state??''))return;
 return readInquiryHint(reply.data?.permissionHint,[latest],[latest.id]);
}
export const permissionQuestions:Record<ContactTopic,Record<CrmLanguage,string>>={
 trial:{
  zh:'以后有适合您的免费试课，您愿意通过 WhatsApp 收到 UPER 的试课邀请吗？不想接收也没关系。',
  en:'May UPER send you WhatsApp invitations when relevant free trial classes become available? It’s fine to say no.',
  id:'Kalau ada kelas percobaan gratis yang sesuai, boleh UPER kirim undangannya lewat WhatsApp? Tidak apa-apa kalau tidak mau.'
 },
 business_video:{
  zh:'您愿意偶尔通过 WhatsApp 收到 UPER 的商务中文学习视频吗？不想接收也没关系。',
  en:'May UPER occasionally share Business Mandarin videos with you on WhatsApp? It’s fine to say no.',
  id:'Boleh UPER sesekali mengirim video belajar Mandarin bisnis lewat WhatsApp? Tidak apa-apa kalau tidak mau.'
 },
 timetable:{
  zh:'您愿意每月通过 WhatsApp 收到 UPER 各级别的新课程表吗？不想接收也没关系。',
  en:'May UPER send you the monthly class timetable for all levels on WhatsApp? It’s fine to say no.',
  id:'Boleh UPER mengirim jadwal kelas semua level setiap bulan lewat WhatsApp? Tidak apa-apa kalau tidak mau.'
 },
 interest_check:{
  zh:'下周 UPER 可以通过 WhatsApp 联系您一次，问问您的学习计划吗？不方便也没关系。',
  en:'May UPER contact you once next week on WhatsApp to ask about your study plans? It’s fine to say no.',
  id:'Boleh UPER menghubungi Kakak sekali minggu depan lewat WhatsApp untuk menanyakan rencana belajar? Tidak apa-apa kalau tidak mau.'
 }
};
// Validate only a staff-selected copy identifier. No inference on customer text.
export function selectedInquiry(topic:unknown,text:string){
 const key=contactTopics.find(x=>x===topic);
 return key&&Object.values(permissionQuestions[key]).some(q=>text.includes(q))?key:undefined;
}
export function withInquiryDraft(draft:string,topic:ContactTopic,language:CrmLanguage){
 if(contactTopics.some(t=>Object.values(permissionQuestions[t]).some(question=>draft.includes(question))))return;
 const next=draft+(draft.trim()?'\n\n':'')+permissionQuestions[topic][language];
 return next.length<=4000?next:undefined;
}
