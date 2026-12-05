import type {MetaReceiptDiagnostic} from '../../src/utils/metaReceipt.ts';

const code=(value:unknown):number|undefined=>Number.isSafeInteger(value)&&Number(value)>=0&&Number(value)<=2_147_483_647?Number(value):undefined;
const trace=(value:unknown):string|undefined=>typeof value==='string'&&/^[A-Za-z][A-Za-z0-9_-]{7,63}$/.test(value)&&!value.startsWith('EAA')&&!/^[a-f0-9]{64}$/i.test(value)?value:undefined;

/** Only bounded, allowlisted metadata survives. Provider text can echo PII or tokens. */
export function metaReceiptDiagnostic(body:unknown):MetaReceiptDiagnostic{
  const value=body&&typeof body==='object'?body as Record<string,any>:{};
  const all=Array.isArray(value.messages)?value.messages:value.messages?[value.messages]:[];
  const messages=all.filter(message=>typeof message==='string'?!!message.trim():!!message&&typeof message==='object');
  let mismatch=false;
  const codes=new Set<number>();
  const errorCode=code(value.error?.code);if(errorCode!==undefined)codes.add(errorCode);
  for(const message of messages.slice(0,20)){
    const text=(typeof message==='string'?message:typeof message.message==='string'?message.message:'').slice(0,10_000).toLowerCase();
    // Recognize the provider's technical response, not customer language or business intent.
    if(text.includes('test_event_code')&&text.includes('does not match')&&text.includes('active test events session'))mismatch=true;
    const warningCode=code(message?.code);if(warningCode!==undefined)codes.add(warningCode);
  }
  const errorSubcode=code(value.error?.error_subcode),traceId=trace(value.fbtrace_id)??trace(value.error?.fbtrace_id);
  return {eventsReceived:code(value.events_received)??null,
    warning:messages.length?(mismatch?'test_event_session_mismatch':'provider_warning'):null,
    warningCount:Math.min(messages.length,1000),codes:[...codes].slice(0,10),
    ...(errorSubcode!==undefined?{errorSubcode}:{}),...(traceId?{traceId}:{})};
}
