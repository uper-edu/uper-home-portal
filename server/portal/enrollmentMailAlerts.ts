import {createHash} from 'node:crypto';
import {log} from '../logger.ts';
import type {BoundAccountBlock} from './enrollmentMailRouting.ts';

/**
 * Business alert log for enrollment mail held back by a recipient's fixed sender account.
 * One JSON line per record (server/logger.ts) so the container log collector can ship it to
 * Elasticsearch; alert on `event:"enrollment.mail.bound_account_waiting"`.
 * A message is reported when it starts waiting, again every `repeatMs` while it still waits or
 * when the cause changes, and once more with `enrollment.mail.bound_account_resumed` when it leaves
 * the queue. Recipients are logged only as a short hash.
 */
export const boundAccountAlertEvent='enrollment.mail.bound_account_waiting';
export const boundAccountResumedEvent='enrollment.mail.bound_account_resumed';

export type BoundAccountWaiting={
  environment:string;eventKey:string;recipient:string;account:string;cause:BoundAccountBlock|'unknown';
  pool?:string;used?:{daily:number;external:number;monthly:number};
  limits?:{daily:number;external:number;monthly:number|null};
};
type Entry={since:number;lastLogged:number;cause:string;account:string};
type Writer=(event:string,fields:Record<string,unknown>)=>void;

export const recipientDigest=(recipient:string)=>
  createHash('sha256').update(recipient.trim().toLowerCase()).digest('hex').slice(0,16);

export function createBoundAccountAlerts({
  now=()=>Date.now(),warn=(event,fields)=>log.warn(event,fields),info=(event,fields)=>log.info(event,fields),
  repeatMs=30*60_000,forgetMs=24*60*60_000,maxEntries=5000,
}:{now?:()=>number;warn?:Writer;info?:Writer;repeatMs?:number;forgetMs?:number;maxEntries?:number}={}){
  const waiting=new Map<string,Entry>();
  const sweep=(at:number)=>{
    for(const [key,entry] of waiting)if(at-entry.lastLogged>forgetMs)waiting.delete(key);
    while(waiting.size>=maxEntries)waiting.delete(waiting.keys().next().value!);
  };
  return {
    waiting(detail:BoundAccountWaiting){
      const at=now(),previous=waiting.get(detail.eventKey);
      if(previous&&previous.cause===detail.cause&&previous.account===detail.account&&at-previous.lastLogged<repeatMs)return;
      if(!previous)sweep(at);
      const since=previous?.since??at;
      waiting.set(detail.eventKey,{since,lastLogged:at,cause:detail.cause,account:detail.account});
      warn(boundAccountAlertEvent,{
        category:'business',alert:'enrollment_mail_bound_account_blocked',
        environment:detail.environment,eventKey:detail.eventKey,recipientHash:recipientDigest(detail.recipient),
        account:detail.account,cause:detail.cause,pool:detail.pool,used:detail.used,limits:detail.limits,
        waitingSince:new Date(since).toISOString(),waitingMs:at-since,repeat:!!previous,
      });
    },
    settled(environment:string,eventKey:string,state:string,account?:string){
      const entry=waiting.get(eventKey);
      if(!entry)return;
      waiting.delete(eventKey);
      info(boundAccountResumedEvent,{
        category:'business',alert:'enrollment_mail_bound_account_blocked',environment,eventKey,
        account:account??entry.account,state,lastCause:entry.cause,waitedMs:now()-entry.since,
      });
    },
    size:()=>waiting.size,
  };
}

export const boundAccountAlerts=createBoundAccountAlerts();
