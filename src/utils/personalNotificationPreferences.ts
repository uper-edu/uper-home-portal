import {notifications as notificationDefaults} from '../data/system-defaults/index.ts';
import {LEAD_ASSIGNED_EVENT} from './leadAssignmentNotification.ts';

export const personalNotificationTypes = [
 ['lead.created','新客户','New customer','Pelanggan baru'],
 [LEAD_ASSIGNED_EVENT,'客户已分配','Customer assigned','Pelanggan ditugaskan'],
 ['handoff.requested','顾问请求','Advisor request','Permintaan konsultan'],
 ['booking.requested','预约请求','Booking request','Permintaan jadwal'],
 ['enrollment.requested','咨询报名请求','Consultation enrollment request','Permintaan pendaftaran dari konsultasi'],
 ['conversation.updated','客户动态更新','Customer updates','Pembaruan pelanggan'],
 ['conversation.reactivated','重新打开咨询','Consultation reopened','Konsultasi dibuka kembali'],
 ['assessment.completed','测评完成','Assessment completed','Asesmen selesai'],
 ['enrollment.order_created','报名订单已创建','Enrollment order created','Pesanan pendaftaran dibuat'],
 ['enrollment.proof_received','付款凭证已提交','Payment proof submitted','Bukti pembayaran dikirim'],
 ['commitment.due','客户约定提醒','Customer agreement reminder','Pengingat kesepakatan'],
 ['task.overdue','首次联系逾期','First contact overdue','Kontak pertama terlambat'],
 ['ai.failed','AI回复失败','AI reply failed','Balasan AI gagal'],
 ['notification.failed','通知发送异常','Notification delivery issue','Gangguan pengiriman notifikasi'],
] as const;
export const requiredPersonalTypes = notificationDefaults.requiredPersonalTypes;
export const operationsPersonalTypes = notificationDefaults.operationsPersonalTypes;
export function personalNotificationCategory(type:string):'required'|'optional'|'operations'{return (requiredPersonalTypes as readonly string[]).includes(type)?'required':(operationsPersonalTypes as readonly string[]).includes(type)?'operations':'optional';}
export function personalNotificationRequired(type:string){return personalNotificationCategory(type)!=='optional';}
export type PersonalNotificationLanguage='rule'|'en'|'id'|'zh';
export type PersonalNotificationPreferences={revision:number;language:PersonalNotificationLanguage;disabledTypes:string[]};
export const defaultPersonalPreferences=():PersonalNotificationPreferences=>structuredClone(notificationDefaults.personalPreferences) as PersonalNotificationPreferences;
export function normalizePersonalPreferences(value:any):PersonalNotificationPreferences {
 return {revision:Number.isInteger(value?.revision)&&value.revision>=0?value.revision:0,language:['rule','en','id','zh'].includes(value?.language)?value.language:'rule',disabledTypes:personalNotificationTypes.map(t=>t[0]).filter(key=>!personalNotificationRequired(key)&&Array.isArray(value?.disabledTypes)&&value.disabledTypes.includes(key))};
}
export function personalNotificationAllowed(value:PersonalNotificationPreferences,event:string){return personalNotificationRequired(event)||!value.disabledTypes.includes(event);}
export function personalNotificationLanguage(value:PersonalNotificationPreferences,ruleLanguage:string){return value.language==='rule'?ruleLanguage:value.language;}
