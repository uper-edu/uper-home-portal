import type {CrmLanguage} from './crmLanguage';

const scenarios=new Map<string,Record<CrmLanguage,string>>([
  ['customer_wake_up_call_02',{zh:'对商务汉语感兴趣：分享职场词汇',en:'Share workplace vocabulary with Business Chinese learners',id:'Bagikan kosakata kerja kepada peminat Mandarin Bisnis'}],
  ['customer_wake_up_call_03',{zh:'问过上课时间：跟进本月新班',en:'Follow up on schedule enquiries with this month’s classes',id:'Tindak lanjuti pertanyaan jadwal dengan kelas bulan ini'}],
  ['customer_wake_up_call_04',{zh:'咨询后未报名：确认是否仍有学习意向',en:'Check continued interest after an enquiry without enrolment',id:'Konfirmasi minat calon siswa yang belum mendaftar'}],
  ['uper_trial_class_wakeup_id_01',{zh:'还在犹豫选课：邀请了解试听课',en:'Offer a trial lesson to undecided learners',id:'Tawarkan kelas percobaan kepada calon siswa yang masih ragu'}],
  ['hello_world',{zh:'Meta 测试示例，不用于客户跟进',en:'Meta test only, not for customer follow-up',id:'Contoh uji Meta, bukan untuk tindak lanjut pelanggan'}]
]);

export function whatsappTemplateScenario(name:string,lang:CrmLanguage){
  return scenarios.get(name)?.[lang];
}
