import {queueEnrollmentWhatsAppNotice} from './enrollmentWhatsAppNotices.ts';
import {isEnrollmentWhatsAppKind} from '../../src/utils/enrollmentWhatsAppNotifications.ts';
import {readEnrollmentRules} from './enrollmentRules.ts';
import {createOrderRecoveryToken,orderRecoveryPath} from './enrollmentOrderRecovery.ts';
import {enrollmentClassTitle,enrollmentTeacherLabel} from '../../src/utils/enrollmentCatalog.ts';
import {enrollmentTimeZone,enrollmentTimeZoneLabel} from '../../src/utils/enrollmentDateFormat.ts';
import {classPaymentClock} from './enrollmentClassTimeSql.ts';
import {createHash} from 'node:crypto';
import {enrollmentMailDeliveryState,enrollmentMailbox} from './enrollmentMail.ts';
import {smtpRecipientPolicy} from './enrollmentMailRecipientPolicy.ts';
import { enrollmentOrderEmailPath, renderEnrollmentEmail, type EnrollmentEmailKind } from './enrollmentEmail.ts';
import { cardMoney, enrollmentCard } from './enrollmentCards.ts';
import { enrollmentWeekOf, enrollmentWeekTotals, latestDueEnrollmentWeek } from './enrollmentWeekly.ts';
import { pendingEnrollmentProofTotals } from './enrollmentProofTotals.ts';
import { canRetryEnrollmentAssistanceMail, enrollmentAssistancePath, type EnrollmentAssistanceMail } from '../../src/utils/enrollmentAssistance.ts';
import {queueEnrollmentNotification} from './enrollmentNotifications.ts';
import {readMailBrandSettings,recipientMailLanguage} from './mailBrandSettings.ts';
import {emailLanguageChoice} from '../../src/utils/mailBrand.ts';

type Client = { query:(sql:string,params?:unknown[])=>Promise<{rows:any[]}> };
type Notice = Exclude<EnrollmentEmailKind,'otp_apply'|'otp_mine'|'assistance_confirmation'>;
const pendingMoney=(amount:number|null,unknown:number)=>cardMoney(amount)+(amount!==null&&unknown?'（另有 '+unknown+' 笔金额未知）':'');

async function record(c:Client,key:string,channel:'email'|'lark',kind:string,subjectId:string,payload:object,
  mailState?:Awaited<ReturnType<typeof enrollmentMailDeliveryState>>,
) {
  const state=channel==='email'?mailState??await enrollmentMailDeliveryState(c):undefined;
  const delivery=state?.delivery;
  const queued=state?.configured&&state.delivery.mode!=='disabled';
  const marker=delivery?.mode==='smtp'?{...delivery,recipientPolicy:smtpRecipientPolicy}:delivery;
  await c.query(`INSERT INTO enrollment_notification_receipts(event_key,channel,kind,subject_id,payload,state,recorded_at)
    VALUES(:p1,:p2,:p3,:p4,:p5,:p6,UTC_TIMESTAMP(6)) ON DUPLICATE KEY UPDATE event_key=event_key`,
    [key,channel,kind,subjectId,queued?{...payload,environment:process.env.PORTAL_ENV,delivery:marker}:payload,queued?'queued':'simulated']);
}
export async function latestAssistanceMail(c:Client,id:string):Promise<EnrollmentAssistanceMail|undefined>{
  return (await c.query(`SELECT event_key AS id,state,payload->>'$.language' AS language,DATE_FORMAT(recorded_at,'%Y-%m-%dT%H:%i:%sZ') AS recordedAt
    FROM enrollment_notification_receipts WHERE subject_id=:p1 AND channel='email' AND kind='assistance_confirmation'
    ORDER BY recorded_at DESC,event_key DESC LIMIT 1`,[id])).rows[0];
}

export async function sendAssistanceMail(c:Client,offer:any,attempt:string){
  const mailState=await enrollmentMailDeliveryState(c);
  const {mode}=mailState.delivery;
  const local=enrollmentMailbox(mode);
  const {id,email,data,expiresAt}=offer;
  const {settings:brand}=await readMailBrandSettings(c);
  const {language}=emailLanguageChoice({explicit:data.notificationLanguage,context:data.lang,allowChinese:true,fallback:brand.defaultLanguage});
  const content={brand,salutation:data.name,language,class:data.quote.level,format:data.quote.format,period:data.quote.period,timeZone:data.quote.timeZone,firstLesson:data.quote.firstLesson,
    schedule:data.quote.schedule,weeklySchedule:data.quote.weeklySchedule,minutes:data.quote.minutes,teacherType:data.quote.teacherType,sessions:data.quote.sessions,
    price:data.quote.price,deadline:expiresAt,url:enrollmentAssistancePath(id,language)};
  const message=renderEnrollmentEmail('assistance_confirmation',{...content,assistanceId:id});
  if((mode==='smtp'||local)&&mailState.configured){
    await record(c,'email:assistance_confirmation:'+id+':'+attempt,'email','assistance_confirmation',id,{
      ...message,recipient:email,environment:process.env.PORTAL_ENV,deliveryId:'assistance-'+attempt,
    },mailState);
    return latestAssistanceMail(c,id);
  }
  let state=local?'simulated':'failed';
  try{if(local)await local.deliverMessage('assistance-'+attempt,email,message);}
  catch{state='failed';}
  await c.query(`INSERT INTO enrollment_notification_receipts(event_key,channel,kind,subject_id,payload,state,recorded_at)
    VALUES(:p1,'email','assistance_confirmation',:p2,:p3,:p4,UTC_TIMESTAMP(6))`,
    ['email:assistance_confirmation:'+id+':'+attempt,id,{recipient:email,...content,subject:message.subject},state]);
  return latestAssistanceMail(c,id);
}

// Called with the application already locked by the retry transaction.
export async function retryAssistanceMail(c:Client,offer:Parameters<typeof sendAssistanceMail>[1],previousAttempt:unknown){
  const latest=await latestAssistanceMail(c,offer.id);
  if(!latest||!canRetryEnrollmentAssistanceMail(latest)||latest.id!==previousAttempt)return latest;
  const attempt=createHash('sha256').update(latest.id).digest('hex');
  return sendAssistanceMail(c,offer,attempt);
}
export async function orderNotice(c:Client,kind:Notice,orderId:string,discriminator='',facts:object={}) {
  const row=(await c.query(`SELECT o.email,o.data,o.state,o.price,o.received,b.data AS class_data,a.attribution,
    DATE_FORMAT(o.payment_due_at,'%Y-%m-%dT%H:%i:%sZ') AS deadline
    FROM enrollment_orders o JOIN enrollment_classes b ON b.id=o.class_id
    LEFT JOIN enrollment_record_attribution a ON a.kind='order' AND a.record_id=o.id WHERE o.id=:p1`,[orderId])).rows[0];
  if (!row) return;
  const {brand,choice:languageDecision}=await recipientMailLanguage(c,row.email,{explicit:row.data.notificationLanguage,context:row.attribution?.lang,allowChinese:true});
  const language=languageDecision.language;
  const originalPath=enrollmentOrderEmailPath(kind,language,orderId,discriminator),originalUrl=new URL(originalPath,'https://example.invalid');
  const recoveryHours=(await readEnrollmentRules(c)).emailSessionHours;
  const paymentLink=kind==='seat_reserved'||kind==='payment_partial';
  const recovery=createOrderRecoveryToken(orderId,row.email,paymentLink,originalUrl.searchParams.get('view')??'',originalUrl.searchParams.get('target')??'',Date.now(),recoveryHours);
  const recoveryOptions={payment:paymentLink,view:originalUrl.searchParams.get('view')??'',target:originalUrl.searchParams.get('target')??''};
  const content={
    brand,languageSource:languageDecision.source,salutation:row.data.name, language, orderId, orderState:row.state,
    class:row.class_data.level,format:row.class_data.format,period:row.class_data.period,timeZone:row.class_data.timeZone,firstLesson:row.class_data.firstLesson,schedule:row.class_data.schedule,
    weeklySchedule:row.class_data.weeklySchedule,minutes:row.class_data.minutes,teacherType:row.class_data.teacherType,sessions:row.class_data.sessions,
    deadline:row.deadline,received:row.received===undefined?undefined:Number(row.received),price:row.price===undefined?undefined:Math.max(0,Number(row.price)-Number(row.received)),...facts,url:recovery?orderRecoveryPath(orderId,language,recovery,false,recoveryOptions):originalPath,
    ...(recovery?{orderDetailsUrl:orderRecoveryPath(orderId,language,recovery,true,recoveryOptions),recoveryLink:true,recoveryHours}:{}),
  };
  await record(c,'email:'+kind+':'+orderId+':'+discriminator,'email',kind,orderId,{
    recipient:row.email,...content,...renderEnrollmentEmail(kind,content),
  });
  if(isEnrollmentWhatsAppKind(kind))await queueEnrollmentWhatsAppNotice(c,kind,orderId,discriminator,facts);
  return row.class_data;
}
export async function interestNotice(c:Client,kind:'waitlist_vacancy'|'demand_match',interestId:string,email:string,cohort:{id:string;data:any},cycle:number) {
  const type=kind==='waitlist_vacancy'?'waitlist':'demand';
  const attribution=(await c.query('SELECT attribution FROM enrollment_record_attribution WHERE kind=:p1 AND record_id=:p2',[type,interestId])).rows[0]?.attribution;
  const {settings:brand}=await readMailBrandSettings(c);
  const languageDecision=emailLanguageChoice({context:attribution?.lang,allowChinese:true,fallback:brand.defaultLanguage});
  const language=languageDecision.language;
  const content={brand,languageSource:languageDecision.source,language,classId:cohort.id,class:cohort.data.level,format:cohort.data.format,period:cohort.data.period,timeZone:cohort.data.timeZone,firstLesson:cohort.data.firstLesson,schedule:cohort.data.schedule,
    weeklySchedule:cohort.data.weeklySchedule,minutes:cohort.data.minutes,teacherType:cohort.data.teacherType,sessions:cohort.data.sessions,price:cohort.data.price,
    url:'/enrollment/'+encodeURIComponent(cohort.id)+'?'+new URLSearchParams({lang:language})};
  await record(c,'email:'+kind+':'+interestId+':'+cohort.id+':'+cycle,'email',kind,interestId,{
    recipient:email,...content,...renderEnrollmentEmail(kind,content),
  });
}
export async function proofNotices(c:Client,orderId:string,classId:string,digest:string,level:string) {
  await orderNotice(c,'proof_received',orderId,digest);
  await queueEnrollmentNotification(c,'enrollment.proof_received',orderId+':'+digest,{orderId,proofDigest:digest});
}
export async function classOpeningNotices(c:Client,cohort:any) {
  const {rows}=await c.query(`SELECT
    SUM(o.state IN ('paid','recovered')) AS paid,
    COALESCE(SUM(o.received),0) AS received,
    SUM(o.received=0 AND o.state='awaiting_payment' AND o.payment_due_at>=${classPaymentClock('e.')}) AS waiting,
    DATE_FORMAT(UTC_TIMESTAMP(6),'%Y-%m-%d %H:%i:%s.%f') AS cutoff
    FROM enrollment_orders o JOIN enrollment_classes e ON e.id=o.class_id
    WHERE o.class_id=:p1 AND o.state NOT IN ('refunding','refunded')`,[cohort.id]);
  const [totals]=rows;
  const {pendingParticipants,pendingAmount,pendingUnknownCount}=await pendingEnrollmentProofTotals(c,totals.cutoff,cohort.id);
  await record(c,'lark:class:'+cohort.id,'lark','class_confirmed',cohort.id,{
    title:'已确认开班',level:cohort.data.level, firstLesson:cohort.data.firstLesson,timezone:cohort.data.timeZone??enrollmentTimeZone,
    paid:Number(totals.paid), minimumPaid:cohort.data.minimumPaid, capacity:cohort.data.capacity,
    verifiedReceipts:Number(totals.received), waiting:Number(totals.waiting), pending:pendingParticipants,pendingAmount,pendingUnknownCount,
    ...enrollmentCard('class',cohort.id,'已确认开班',{
      班次:enrollmentClassTitle(cohort.data,'zh'),...(cohort.data.teacherType?{授课教师:enrollmentTeacherLabel(cohort.data.teacherType,'zh')}:{}),首课时间:cohort.data.firstLesson.replace('T',' ')+' '+enrollmentTimeZoneLabel(cohort.data.timeZone),
      足额到账:Number(totals.paid)+' / '+cohort.data.minimumPaid,招生上限:cohort.data.capacity,
      核实实收:cardMoney(Number(totals.received)),待核实人数:pendingParticipants,
      待核实金额:pendingMoney(pendingAmount,pendingUnknownCount),待付款人数:Number(totals.waiting),
    }),
  });
}

export async function recordDueEnrollmentWeekly(c:Client,now=new Date()) {
  const weekStart=latestDueEnrollmentWeek(now);
  const week=enrollmentWeekOf(weekStart)!;
  const key='lark:weekly:'+weekStart;
  const prior=(await c.query('SELECT event_key FROM enrollment_notification_receipts WHERE event_key=:p1',[key])).rows[0];
  if (prior) return;
  const totals=await enrollmentWeekTotals(c,week);
  await record(c,key,'lark','weekly_report',weekStart,{
    weekStart,endDate:week.endDate,...totals,
    ...enrollmentCard('report',weekStart,'UPER 课程报名经营周报',{
      统计周:weekStart+' 至 '+week.endDate+'（WIB，结束日期不含）',
      新增足额到账报名:totals.enrolled,确认开班:totals.opened,核实实收:cardMoney(totals.received),
      已发出退款:cardMoney(totals.refunded),期末待付款人数:totals.waiting,期末待核实笔数:totals.pending,
      期末待核实金额:pendingMoney(totals.pendingAmount,totals.pendingUnknownCount),
    }),
  });
}

export function startEnrollmentWeeklySimulation(transact:(fn:(c:Client)=>Promise<unknown>)=>Promise<unknown>,enabled=async()=>true) {
  let busy=false;
  const tick=async()=>{
    if(busy)return;
    busy=true;
    try { if(await enabled())await transact(c=>recordDueEnrollmentWeekly(c)); }
    catch { console.error('Enrollment weekly simulation could not record the report'); }
    finally { busy=false; }
  };
  const timer=setInterval(()=>void tick(),30_000);
  timer.unref();
  // The first run is scheduled; restarting the process must not trigger a reconciliation.
}
