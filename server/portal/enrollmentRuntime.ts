import {enrollmentSimulation,isLocalEnrollmentRuntime} from './enrollmentSimulation.ts';
import {portalWorkerEnabled} from '../environment.mjs';
import {localAcceptanceConfiguration} from '../localAcceptance.mjs';

import type {EnrollmentMailMode} from '../../src/utils/enrollmentMailMode.ts';

/**
 * Enrollment servicing follows the deployment identity only. Whether new learners may enroll is a
 * business setting kept in the database: the CRM "open course enrollment" switch, the receiving
 * account and mail readiness (see readEnrollmentIntake). Closing intake there leaves existing
 * orders serviceable. The mail mode comes from the persisted configuration.
 */
export function enrollmentServicePolicy(
  env: Record<string, string | undefined> = process.env,
  mode: EnrollmentMailMode = 'disabled',
  platform = process.platform,
) {
  const simulation = mode==='simulation' && Boolean(enrollmentSimulation(env, platform));
  const configuredService =
    env.PORTAL_ENV === 'prod' && env.PORTAL_DEPLOYMENT === 'production' ||
    env.PORTAL_ENV === 'test' && env.PORTAL_DEPLOYMENT === 'company-trial';
  const servicing = isLocalEnrollmentRuntime(env, platform) || configuredService || Boolean(localAcceptanceConfiguration(env));
  // Local OTP delivery does not process pre-existing orders or queued mail.
  const isolatedTestSimulation = env.PORTAL_ENV==='test' && !portalWorkerEnabled(env);
  const maintenance = !isolatedTestSimulation && configuredService;
  return {simulation, servicing, maintenance};
}
