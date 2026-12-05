import {admissionsMailPath} from '../../utils/enrollmentMailNavigation';

export const operationGroups = [
 ['Management and working time','Pengelolaan dan jam kerja','管理与工作时间'],
 ['Sales and enrollment rules','Aturan penjualan dan pendaftaran','销售与报名规则'],
 ['Notifications and audit','Notifikasi dan audit','通知与审计'],
] as const;
export const operationGroupOrder = [0, 1, 2] as const;
export const academicSections = [
 {id:'courses',title:['Courses','Kursus','课程']},
 {id:'enrollment-templates',title:['Class templates','Templat kelas','班型模板']},
 {id:'enrollment-classes',title:['Classes','Kelas','班次']},
 {id:'faculty',title:['Faculty directory','Direktori pengajar','教师档案']},
] as const;
const enrollmentRulesTopic='enrollment-rules';
const enrollmentMailTopic='enrollment-mail';
type AcademicTopic=typeof academicSections[number]['id'];
export type EnrollmentSettingTopic=AcademicTopic|typeof enrollmentRulesTopic|typeof enrollmentMailTopic;

export const operationSections = [
 {id:'assignment',group:1,title:['Automatic assignment','Penugasan otomatis','自动分案'],purpose:['Assign new verified, unassigned customers to selected salespeople.','Tugaskan pelanggan baru terverifikasi tanpa penanggung jawab ke sales terpilih.','将身份已核实且未分配的新客户分配给选定销售。'],steps:[['New verified customer','Round robin','Assignment history'],['Pelanggan baru terverifikasi','Giliran','Riwayat penugasan'],['新客户身份已核实','轮询分配','保留归属历史']]},
 {id:'permissions',group:0,title:['Review and ownership','Verifikasi dan kepemilikan','核实与归属权限'],purpose:['Control who may verify and assign; existing record access still applies.','Atur siapa yang boleh memverifikasi dan menugaskan; izin catatan tetap berlaku.','控制谁可以核实和分配；仍受现有记录访问权限约束。'],steps:[['Existing access','Permitted action','Audit'],['Izin yang ada','Tindakan diizinkan','Audit'],['现有访问权限','允许的操作','保留审计']]},
 {id:'schedule',group:0,title:['Time zone and work calendar','Zona waktu dan kalender kerja','时区与工作日历'],purpose:['Define working periods used by response-deadline calculations.','Tentukan jam kerja untuk perhitungan tenggat respons.','定义响应期限计算采用的运营时区和工作时段。'],steps:[['Inquiry arrives','Work calendar','Response deadline'],['Pertanyaan masuk','Kalender kerja','Tenggat respons'],['咨询进入','核对工作日历','计算响应截止']]},
 {id:'first_response',group:1,title:['First response','Respons pertama','首次响应'],purpose:['Set response windows by priority; explicit adviser requests use the high-priority window.','Atur waktu respons menurut prioritas; permintaan penasihat memakai prioritas tinggi.','按优先级设置响应窗口；明确的顾问请求使用高优先级时限。'],steps:[['New request','Determine priority','Calculate deadline'],['Permintaan baru','Tentukan prioritas','Hitung tenggat'],['新请求','确定优先级','计算截止时间']]},
 {id:'retry',group:1,title:['Unanswered contact','Kontak tanpa respons','未接重试'],purpose:['Space genuine attempts and evaluate the configured final response window.','Beri jeda antarupaya nyata dan periksa waktu respons terakhir.','控制真实尝试间隔，并核对配置的最后回复窗口。'],steps:[['No response','Wait for cooldown','Recheck attempt threshold'],['Tanpa respons','Tunggu jeda','Periksa ambang upaya'],['未回复','等待冷却间隔','核对尝试阈值']]},
 {id:'watchdog',group:1,title:['Inactivity reminders','Pengingat tidak aktif','长期未联系提醒'],purpose:['Configure follow-up checks; a reminder is not proof that contact occurred.','Atur pemeriksaan tindak lanjut; pengingat bukan bukti kontak terjadi.','配置未联系检查时长；提醒不等于已经发生联系。'],steps:[['Prior contact','Check next arrangement','Review reminder'],['Kontak sebelumnya','Periksa rencana berikutnya','Tinjau pengingat'],['已有联系','核对后续安排','检查提醒']]},
 {id:enrollmentRulesTopic,group:1,title:['Enrollment rules','Aturan pendaftaran','报名规则'],purpose:['Manage payment, transfer, refund and email verification rules.','Atur pembayaran, pindah kelas, pengembalian dana, dan verifikasi email.','设置付款、转班、退款与邮箱验证规则。'],steps:[['Verify email','Reserve a seat','Pay tuition'],['Verifikasi email','Pesan kursi','Bayar biaya kursus'],['验证邮箱','获得席位','支付学费']]},
 {id:'milestone',group:1,title:['Trial and assessment','Uji coba dan asesmen','试听与测评'],purpose:['Configure time offsets around recorded events; do not infer attendance or enrollment.','Atur selisih waktu dari peristiwa tercatat; jangan menyimpulkan kehadiran atau pendaftaran.','围绕已记录事件配置时间偏移，不据此推断出席或报名。'],steps:[['Recorded event','Configured offset','Adviser follow-up'],['Peristiwa tercatat','Selisih waktu','Tindak lanjut penasihat'],['已记录事件','应用时间偏移','顾问跟进']]},
 {id:'reactivation',group:1,title:['Renewed inquiries','Pertanyaan kembali','重新咨询'],purpose:['Review previous context when a dormant customer asks again.','Tinjau konteks sebelumnya saat pelanggan lama bertanya kembali.','沉睡客户再次咨询时，先查看历史，再按配置的时限处理。'],steps:[['New inquiry','Review history','Respond within window'],['Pertanyaan baru','Tinjau riwayat','Respons sesuai tenggat'],['再次咨询','查看历史','按时限响应']]},
 {"id": "notification-channels", "group": 2, "title": ["Channels", "Kanal", "通知渠道"], "purpose": ["Configure delivery channels; save each channel separately.", "Atur kanal pengiriman; simpan setiap kanal secara terpisah.", "配置发送渠道；每个渠道独立保存。"], "steps": [["Event", "Recipient and channel", "Delivery record"], ["Peristiwa", "Penerima dan kanal", "Catatan pengiriman"], ["事件", "接收人与渠道", "发送记录"]]},
 {"id": "notification-rules", "group": 2, "title": ["Notification policies", "Kebijakan notifikasi", "通知策略"], "purpose": ["Configure event rules; save each policy separately.", "Atur pemicu peristiwa; simpan setiap kebijakan secara terpisah.", "配置事件规则；每条通知策略独立保存。"], "steps": [["Event", "Recipient and channel", "Delivery record"], ["Peristiwa", "Penerima dan kanal", "Catatan pengiriman"], ["事件", "接收人与渠道", "发送记录"]]},
 {"id": "notification-jobs", "group": 2, "title": ["Delivery records", "Catatan pengiriman", "发送记录"], "purpose": ["Review outcomes; API acceptance is not confirmed receipt.", "Tinjau hasil; penerimaan API bukan konfirmasi penerimaan pesan.", "查看发送结果；接口接受不代表实际收到。"], "steps": [["Event", "Recipient and channel", "Delivery record"], ["Peristiwa", "Penerima dan kanal", "Catatan pengiriman"], ["事件", "接收人与渠道", "发送记录"]]},
 {"id": "notification-audit", "group": 2, "title": ["Execution & change history", "Riwayat eksekusi dan perubahan", "执行与变更历史"], "purpose": ["Review execution and configuration changes without replaying events.", "Tinjau eksekusi dan perubahan tanpa mengirim ulang peristiwa.", "核对执行及配置变更，不重放历史事件。"], "steps": [["Event", "Recipient and channel", "Delivery record"], ["Peristiwa", "Penerima dan kanal", "Catatan pengiriman"], ["事件", "接收人与渠道", "发送记录"]]},
 {"id": "integration-readiness", "group": 2, "title": ["Troubleshooting", "Penelusuran masalah", "异常排查"], "purpose": ["Review current configuration, daily failures and unknown outcomes. Read-only; no replay.", "Tinjau konfigurasi, kegagalan harian dan hasil tidak diketahui. Hanya baca.", "核对当前配置、当日失败及所有未知结果；只读排查，不补发。"], "steps": [["Event", "Recipient and channel", "Delivery record"], ["Peristiwa", "Penerima dan kanal", "Catatan pengiriman"], ["事件", "接收人与渠道", "发送记录"]]},
] as const;
export type OperationSection = typeof operationSections[number]['id'];
export function resolveEnrollmentSettingsTopic(params:URLSearchParams):AcademicTopic {
 const topic=params.get('policyTopic');
 if((!topic||topic==='courses')&&params.has('enrollmentClass')) return 'enrollment-classes';
 return academicSections.find(section=>section.id===topic)?.id??'courses';
}
function isAcademicTopic(topic:string|null):topic is AcademicTopic {
 return academicSections.some(section=>section.id===topic);
}

export function enrollmentSettingsLegacyLocation(params:URLSearchParams,hash='') {
 const tab=params.get('tab'),requested=params.get('policyTopic');
 if(tab==='policy'&&requested===enrollmentRulesTopic)return;
 if(tab!=='enrollment-settings'&&!(tab==='policy'&&(isAcademicTopic(requested)||requested===enrollmentMailTopic||(!requested&&params.has('enrollmentClass')))))return;
 if(requested===enrollmentMailTopic){
  const lang=params.get('lang');
  return admissionsMailPath+(lang?'&'+new URLSearchParams({lang}):'')+hash;
 }
 if(requested===enrollmentRulesTopic){
  const destination=new URLSearchParams(params);
  destination.set('tab','policy');
  return '/crm?'+destination+hash;
 }
 const topic=resolveEnrollmentSettingsTopic(params);
 const destination=new URLSearchParams(params);
 destination.delete('tab');
 destination.set('policyTopic',topic);
 return '/academics?'+destination+hash;
}

export function enrollmentSettingsPath(topic:EnrollmentSettingTopic='courses',options?:{classId?:string;facultyId?:string;returnTo?:string;templateId?:string;createFrom?:string;createFromCourse?:string}){
 if(topic===enrollmentMailTopic)return admissionsMailPath;
 const academic=isAcademicTopic(topic);
 const query=new URLSearchParams(academic?{policyTopic:topic}:{tab:'policy',policyTopic:topic});
 if(topic==='enrollment-classes'&&options?.classId)query.set('enrollmentClass',options.classId);
 if(topic==='faculty'&&options?.facultyId)query.set('facultyId',options.facultyId);
 if(options?.templateId)query.set('enrollmentTemplate',options.templateId);
 if(options?.createFrom)query.set('createFromTemplate',options.createFrom);
 if(options?.createFromCourse)query.set('createFromCourse',options.createFromCourse);
 if(options?.returnTo)query.set('enrollmentReturn',options.returnTo);
 return (academic?'/academics?':'/crm?')+query;
}

export function resolveOperationTopic(params:URLSearchParams, canManageOperations:boolean, canReadNotifications:boolean):OperationSection {
 const topic=params.get('policyTopic');
 if(canReadNotifications&&topic&&isNotificationTopic(topic)) return topic as NotificationTopic;
 if(!canManageOperations) return 'notification-rules';
 return operationSections.find(section=>section.id===topic&&section.group!==2&&
   !['retry','milestone','reactivation'].includes(section.id))?.id??'permissions';
}

export function operationSectionForField(field:string):OperationSection {
 const prefix=field.split('.')[0];return ({autoAssignment:'assignment',businessHours:'schedule',firstResponseSla:'first_response',noResponseCadence:'retry',inactivityWatchdog:'watchdog',milestones:'milestone',reactivation:'reactivation'} as Record<string,OperationSection>)[prefix]||'permissions';
}

export const notificationTopics = operationSections.filter(section=>section.group===2);
export type NotificationTopic = typeof notificationTopics[number]["id"];
export function isNotificationTopic(value:string){return notificationTopics.some(section=>section.id===value);}
