import {AsyncLocalStorage} from 'node:async_hooks';
import {log} from './logger.ts';

type Trace={traceId:string;method:string;route?:()=>string|undefined;reported?:boolean};
export const failureTrace=new AsyncLocalStorage<Trace>();

export function failureDetails(error:unknown,depth=0):Record<string,unknown>{
  try{
    const fault=error as {code?:unknown;cause?:unknown};
    const code=typeof fault?.code==='string'&&/^(?:ER_[A-Z0-9_]{1,64}|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|EPIPE|ENOENT|EACCES|UND_ERR_[A-Z_]+|ERR_MODULE_NOT_FOUND|PROTOCOL_CONNECTION_LOST)$/.test(fault.code)?fault.code:undefined;
    const errorType=error instanceof Error&&/^(Error|TypeError|SyntaxError|RangeError|ReferenceError|TimeoutError|AbortError|AggregateError)$/.test(error.name)?error.name:'Error';
    const stack=error instanceof Error?error.stack?.split('\n').slice(1).filter(line=>/^\s+at /.test(line)).map(line=>{
      const location=line.replaceAll('\\','/').match(/(?:\/(?:server|src|cloud|tests|node_modules)\/[\w@./-]+\.[cm]?[jt]sx?|\/server\.[mt]s|\/server\.mjs|node:[\w./-]+):\d+:\d+\)?$/)?.[0].replace(/\)$/,'');
      const method=line.match(/^\s+at ((?:async )?[\w.$<>]+) \(/)?.[1];
      return '    at '+(location&&method?`${method} (${location})`:location??'[redacted frame]');
    }).join('\n'):undefined;
    const errorCode=error instanceof Error&&/^enrollment_[a-z_]{1,64}$/.test(error.message)?error.message:undefined;
    return {errorType,code,errorCode,stack,cause:depth<3&&fault?.cause instanceof Error&&fault.cause!==error?failureDetails(fault.cause,depth+1):undefined};
  }catch{return {errorType:'UninspectableError'};}
}

export function reportFailure(event:string,error:unknown,level:'warn'|'error'='error',fields:{status?:number;stage?:string;jobId?:string;providerCode?:number}={}){
  const trace=failureTrace.getStore();
  log[level](event,{traceId:trace?.traceId,method:trace?.method,route:trace?.route?.(),...fields,...failureDetails(error)});
}

export function reportHttpFailure(error:unknown,stage:string,status=(error as {status?:number})?.status||503){
  if(!Number.isInteger(status)||status>599)status=503;
  if(status<500)return;
  const trace=failureTrace.getStore();
  if(trace?.reported)return;
  if(trace)trace.reported=true;
  reportFailure('http.error',error,'error',{status,stage});
}
