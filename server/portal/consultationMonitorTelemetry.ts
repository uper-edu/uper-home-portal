import {randomUUID} from 'node:crypto';
import {log} from '../logger.ts';
import {waEnvironment} from './whatsappSettings.ts';
import type {MonitorChannel} from '../../src/utils/consultationMonitor.ts';

type Db = {query: (sql: string, params?: unknown[]) => Promise<unknown>};
export type MonitorCall = {
  provider: string;
  model: string;
  role?: string;
  purpose?: string;
  status?: string;
  errorCode?: string;
  elapsedMs: number;
  input: number | null;
  output: number | null;
};

const label = (value: unknown, max: number) =>
  typeof value === 'string' && /^[a-z0-9_.:/-]+$/i.test(value) ? value.slice(0, max) : 'unknown';

export async function recordMonitorCalls(db: Db, channel: MonitorChannel, thread: string, message: string,
  calls: readonly MonitorCall[], mode: string, outcome: 'completed' | 'failed' | 'deferred') {
  if (!calls.length) return;
  const rows = calls.map(call => ({
    id: randomUUID(), provider: label(call.provider, 32), model: label(call.model, 100),
    role: call.role === 'primary' || call.role === 'fallback' ? call.role : 'unknown',
    purpose: label(call.purpose, 40),
    status: ['received', 'blank', 'error'].includes(call.status ?? '') ? call.status : 'unknown',
    error: call.errorCode ? label(call.errorCode, 64) : null,
    duration: Number.isFinite(call.elapsedMs) ? Math.max(0, Math.min(86400000, Math.round(call.elapsedMs))) : 0,
    input: Number.isSafeInteger(call.input) && call.input! >= 0 ? call.input : null,
    output: Number.isSafeInteger(call.output) && call.output! >= 0 ? call.output : null,
  }));
  try {
    await db.query(`INSERT INTO consultation_monitor_calls
      (environment,id,channel,conversation_id,message_id,mode,outcome,created_at,provider,model,provider_role,purpose,status,error_code,elapsed_ms,input_tokens,output_tokens)
      SELECT :p1,c.id,:p2,:p3,:p4,:p5,:p6,UTC_TIMESTAMP(6),c.provider,c.model,c.provider_role,c.purpose,c.status,c.error_code,c.elapsed_ms,c.input_tokens,c.output_tokens
      FROM JSON_TABLE(:p7,'$[*]' COLUMNS(id CHAR(36) PATH '$.id',provider VARCHAR(32) PATH '$.provider',model VARCHAR(100) PATH '$.model',
        provider_role VARCHAR(12) PATH '$.role',purpose VARCHAR(40) PATH '$.purpose',status VARCHAR(12) PATH '$.status',
        error_code VARCHAR(64) PATH '$.error',elapsed_ms INT PATH '$.duration',input_tokens INT PATH '$.input',output_tokens INT PATH '$.output')) c`,
      [waEnvironment(), channel, thread, message, mode, outcome, JSON.stringify(rows)]);
  } catch {
    // Monitoring is best effort and must never break a committed customer reply.
    log.warn('consultation.monitor_call_record_failed', {channel});
  }
}
