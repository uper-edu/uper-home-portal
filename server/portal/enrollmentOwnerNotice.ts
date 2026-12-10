import type {EnrollmentOwnerNoticeKind} from '../../src/utils/enrollmentNotification.ts';
import {canonicalIdentity} from './identityConsolidation.ts';
import {readEnrollmentNotificationSource} from './enrollmentNotifications.ts';

type Client = {query: (sql: string, params?: unknown[]) => Promise<{rows: any[]}>};

/** The exact customer whose owner follows an order notice, or the planning reason when no owner channel applies. */
export type EnrollmentOwnerRoute =
  | {customer: {id: string; profile: any}}
  | {reason: 'enrollment_source_missing' | 'enrollment_customer_unavailable' | 'identity_pending'};

/** Owner notices follow the order's own customer. Merged identities use their surviving record; nothing falls back to a latest customer. */
export async function readEnrollmentOwnerRoute(c: Client, kind: EnrollmentOwnerNoticeKind, payload: any): Promise<EnrollmentOwnerRoute> {
  const source = await readEnrollmentNotificationSource(c, kind, payload);
  if (!source) return {reason: 'enrollment_source_missing'};
  if (!source.leadId) return {reason: 'enrollment_customer_unavailable'};
  let customer: {id: string; profile: any} | null;
  try {
    customer = await canonicalIdentity(c, source.leadId);
  } catch (error) {
    // A consolidation whose surviving record is missing or merged again cannot be routed safely.
    if ((error as Error).message !== 'IDENTITY_TARGET_CHANGED') throw error;
    return {reason: 'enrollment_customer_unavailable'};
  }
  if (!customer) return {reason: 'enrollment_customer_unavailable'};
  // Identity review stays an internal group record. It must not assign an owner or create an owner task.
  if (customer.profile?.identityLifecycle === 'pending') return {reason: 'identity_pending'};
  return {customer};
}
