import {createHash} from 'node:crypto';
import {enrollmentClassTitle} from '../../src/utils/enrollmentCatalog.ts';
import {enrollmentOrderStatus,enrollmentStatuses} from '../../src/utils/enrollmentOrderStatus.ts';
import {crmInstant} from '../../src/utils/crmOperatingTime.ts';
import {isEnrollmentNotification, type EnrollmentNotificationKind, type EnrollmentNotificationSource} from '../../src/utils/enrollmentNotification.ts';

type Client = {query: (sql: string, params?: unknown[]) => Promise<{rows: any[]}>};
const environment = () => process.env.PORTAL_ENV || 'dev';
const stamp = (value: unknown) => value instanceof Date ? value.toISOString() : typeof value === 'string' ? crmInstant(value)?.toISOString() : undefined;
const classIdentity = (data: any) => ({level:data?.level,format:data?.format,firstLesson:data?.firstLesson,timeZone:data?.timeZone});
export const enrollmentNoticeId = (kind: EnrollmentNotificationKind, key: string) => 'enrollment-notice:' + createHash('sha256').update(JSON.stringify([environment(), kind, key])).digest('hex');

/** One inbox line for the owner: the current enrollment state, then the class, in the policy language. */
export function enrollmentNoticeDetail(source: EnrollmentNotificationSource, language: 'zh' | 'en' | 'id') {
  const index = language === 'zh' ? 0 : language === 'id' ? 2 : 1;
  const status = source.state ? enrollmentStatuses[source.state]?.[index] : undefined;
  const classTitle = (source.classIdentity ? enrollmentClassTitle(source.classIdentity, language) : '') || source.classTitle;
  return [status, classTitle].filter(Boolean).join(' · ');
}

/** Call inside the business transaction, after its actual state transition. No sends here. */
export async function queueEnrollmentNotification(c: Client, kind: EnrollmentNotificationKind, key: string, source: {intentId?: string; assistanceId?: string; orderId?: string; proofDigest?: string}) {
  const id = enrollmentNoticeId(kind, key);
  await c.query(`INSERT INTO outbox(id,type,lead_id,payload) VALUES(:p1,:p2,NULL,:p3)
    ON DUPLICATE KEY UPDATE id=id`, [id, kind, {source: 'enrollment', enrollmentNotice: source, notificationPolicyVersion: 2, notificationContentVersion: 3}]);
  return id;
}

/** Resolve the exact saved business record; no latest-customer or preview fallback. */
export async function readEnrollmentNotificationSource(c: Client, kind: string, payload: any): Promise<EnrollmentNotificationSource | null> {
  if (!isEnrollmentNotification(kind)) return null;
  const source = payload?.enrollmentNotice;
  if (!source || typeof source !== 'object') return null;
  if(kind==='enrollment.application_needs_help'){
    if(typeof source.intentId!=='string')return null;
    const row=(await c.query(`SELECT i.*,p.name,l.profile FROM enrollment_application_intents i
      JOIN enrollment_intent_customers p ON p.environment=i.environment AND p.id=i.customer_id
      LEFT JOIN portal_leads l ON l.id=i.lead_id WHERE i.environment=:p1 AND i.id=:p2`,[environment(),source.intentId])).rows[0];
    const outcome=row?.data.orderOutcome;
    if(!row||row.order_id||row.state==='superseded'||!['unknown','not_created'].includes(outcome?.state)||['enrollment_already_has_seat','enrollment_interest_existing'].includes(outcome?.reason))return null;
    return {kind,name:row.name,classTitle:row.data.classTitle,intentId:row.id,leadId:row.lead_id,opportunityId:row.opportunity_id,
      occurredAt:outcome.at,orderOutcome:outcome.state,identityPending:row.profile?.identityLifecycle==='pending',ownerId:row.profile?.owner};
  }
  if (kind === 'enrollment.email_verified') {
    if(typeof source.assistanceId==='string'){
      // The stable outbox row is the committed verification fact, created only after a real OTP succeeds.
      const row=(await c.query(`SELECT a.id,a.data,a.customer_id,a.opportunity_id,b.data AS class_data,l.profile,o.created_at AS verified_at
        FROM enrollment_assisted_applications a JOIN outbox o ON o.id=:p1 AND o.type='enrollment.email_verified'
        JOIN enrollment_classes b ON b.id=a.class_id LEFT JOIN portal_leads l ON l.id=a.customer_id
        WHERE a.id=:p2 AND o.payload->>'$.enrollmentNotice.assistanceId'=a.id`,
        [enrollmentNoticeId(kind,'assistance:'+source.assistanceId),source.assistanceId])).rows[0];
      const occurredAt=stamp(row?.verified_at);
      if(!row||!occurredAt||!row.opportunity_id)return null;
      return {kind,name:row.data.name,classTitle:enrollmentClassTitle(row.class_data,'zh'),classIdentity:classIdentity(row.class_data),
        assistanceId:row.id,leadId:row.customer_id,opportunityId:row.opportunity_id,occurredAt,
        identityPending:!row.profile||row.profile.identityLifecycle==='pending',ownerId:row.profile?.owner};
    }
    if (typeof source.intentId !== 'string') return null;
    const row = (await c.query(`SELECT i.id,i.data,i.verified_at,i.lead_id,i.state,p.name,l.profile,b.data AS class_data
      FROM enrollment_application_intents i JOIN enrollment_intent_customers p ON p.environment=i.environment AND p.id=i.customer_id
      LEFT JOIN portal_leads l ON l.id=i.lead_id
      LEFT JOIN enrollment_classes b ON b.id=i.class_id
      WHERE i.environment=:p1 AND i.id=:p2`, [environment(), source.intentId])).rows[0];
    const occurredAt = stamp(row?.verified_at);
    if (!row || !occurredAt || row.state === 'superseded') return null;
    return {kind, name: row.name, classTitle: row.data.classTitle, classIdentity:classIdentity(row.class_data),intentId: row.id, leadId: row.lead_id,
      occurredAt, identityPending: row.profile?.identityLifecycle === 'pending', ownerId: row.profile?.owner};
  }
  if (typeof source.orderId !== 'string') return null;
  const row = (await c.query(`SELECT o.id,o.state,o.price,o.received,o.data,o.created_at,b.data AS class_data,b.state AS class_state,
      r.lead_id,r.opportunity_id,i.id AS intent_id,l.profile AS customer_profile
    FROM enrollment_orders o JOIN enrollment_classes b ON b.id=o.class_id
    LEFT JOIN enrollment_customer_records r ON r.kind='order' AND r.record_id=o.id
    LEFT JOIN portal_leads l ON l.id=r.lead_id
    LEFT JOIN enrollment_application_intents i ON i.environment=:p1 AND i.order_id=o.id
    WHERE o.id=:p2 ORDER BY i.created_at,i.id LIMIT 1`, [environment(), source.orderId])).rows[0];
  if (!row) return null;
  let occurredAt = stamp(row.created_at), reportedAmount: number | undefined;
  if (kind === 'enrollment.proof_received') {
    if (typeof source.proofDigest !== 'string' || !/^[a-f0-9]{64}$/.test(source.proofDigest)) return null;
    const proof = (await c.query(`SELECT id,created_at,transfer_details FROM enrollment_proofs
      WHERE order_id=:p1 AND digest=:p2 ORDER BY created_at,id LIMIT 1`, [row.id, source.proofDigest])).rows[0];
    if (!proof) return null;
    occurredAt = stamp(proof.created_at);
    if (Number.isSafeInteger(proof.transfer_details?.amount) && proof.transfer_details.amount >= 0) reportedAmount = proof.transfer_details.amount;
  }
  if (!occurredAt) return null;
  return {kind, name: row.data.name, classTitle: enrollmentClassTitle(row.class_data, 'zh'),classIdentity:classIdentity(row.class_data),
    occurredAt, orderId: row.id, opportunityId: row.opportunity_id, leadId: row.lead_id, intentId: row.intent_id,
    price: Number(row.price), received: Number(row.received), reportedAmount,
    state: enrollmentOrderStatus(row.state, row.class_state), ownerId: row.customer_profile?.owner};
}
