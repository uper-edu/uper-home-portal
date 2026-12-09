import {normalizeEnrollmentIntent,matchEnrollmentGuidance,enrollmentClassMatchesTiming,enrollmentFirstDateMatches,enrollmentLevelMatches,enrollmentPreferenceScheduleText,type EnrollmentGuideAction} from './enrollmentGuidance.ts';
import type {PublicEnrollmentClass} from './enrollmentCatalog.ts';
import type {WhatsAppLanguage} from './whatsappInteractive.ts';

/** Model selects the next step; code validates stated criteria against the live catalogue. */
export function whatsAppNoMatchPreference(value:unknown,classes:PublicEnrollmentClass[]):EnrollmentGuideAction|undefined{
  if(!value||typeof value!=='object'||Array.isArray(value))return;
  const intent=normalizeEnrollmentIntent({...value,kind:'demand'});
  if(!intent||intent.needsReview||intent.invalidLevel||!intent.level)return;
  if(classes.some(row=>row.availability!=='full'&&enrollmentLevelMatches(intent.level!,row.level)&&
    (!intent.period||row.period===intent.period)&&(!intent.format||row.format===intent.format)&&
    (!intent.maximumTotal||row.price<=intent.maximumTotal)&&enrollmentFirstDateMatches(intent,row)&&enrollmentClassMatchesTiming(intent,row)))return;
  return matchEnrollmentGuidance(intent,classes);
}
export const whatsAppPreferenceLabel=(language:WhatsAppLanguage)=>({zh:'登记选课需求',en:'Save class request',id:'Catat minat kelas'})[language];
/** A rendered, available form action is not a saved request, staff promise or subscription. */
export function whatsAppPreferenceReply(action:EnrollmentGuideAction,language:WhatsAppLanguage,answer?:string){
  const label=whatsAppPreferenceLabel(language);
  const format=action.format?({zh:{standard:'标准班',small:'小班'},en:{standard:'standard class',small:'small group'},id:{standard:'kelas standar',small:'kelas kecil'}}[language] as Record<string,string>)[action.format]:'';
  const period=action.period?({zh:{weekend:'周末', 'weekday-evening':'工作日晚上','weekday-day':'工作日白天',mixed:'工作日及周末'},en:{weekend:'weekends','weekday-evening':'weekday evenings','weekday-day':'weekday daytime',mixed:'weekdays and weekends'},id:{weekend:'akhir pekan','weekday-evening':'malam hari kerja','weekday-day':'siang hari kerja',mixed:'hari kerja dan akhir pekan'}}[language] as Record<string,string>)[action.period]:'';
  const criteria=[action.level,format,enrollmentPreferenceScheduleText(action.preferredSchedule,language)||period,
    action.maximumTotal?({zh:'整门课预算不超过 ',en:'whole-course budget up to ',id:'anggaran seluruh kursus hingga '})[language]+new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(action.maximumTotal):'',
    action.earliestDate?({zh:'最早开课 ',en:'start no earlier than ',id:'mulai paling awal '})[language]+action.earliestDate:'',
    action.latestDate?({zh:'最晚开课 ',en:'start no later than ',id:'mulai paling akhir '})[language]+action.latestDate:'',
  ].filter(Boolean).join(' · ');
  const rendered={
    zh:`目前没有符合这些条件的可报名班次：${criteria}。\n\n你可以点“${label}”，核对已带入的条件后自行提交，供课程团队查看。登记无需付款、不占席位，也不保证开班或通知时间。若有可以调整的条件，告诉我具体哪一项，我再按新条件查找。`,
    en:`There is currently no enrollable class matching: ${criteria}.\n\nTap “${label}” to review the prefilled criteria and submit them for the course team to review. No payment or seat reservation is involved; a new class or notification time is not guaranteed. If any requirement is flexible, tell me which one and I can check again with that change.`,
    id:`Saat ini belum ada kelas yang bisa didaftarkan sesuai: ${criteria}.\n\nKetuk “${label}”, periksa kriteria yang sudah terisi, lalu kirim agar dapat ditinjau tim kursus. Tidak perlu membayar dan tidak memesan kursi; pembukaan kelas atau waktu pemberitahuan tidak dijamin. Jika ada kriteria yang fleksibel, beri tahu bagian mana agar saya dapat mencari lagi sesuai perubahan itu.`,
  }[language];
  // Keep answers to other questions in the same customer turn. Only the action
  // footer is rendered by code; never replace the customer's whole consultation.
  return answer?.trim()?answer.trim()+'\n\n'+rendered.slice(rendered.indexOf('\n\n')+2):rendered;
}
