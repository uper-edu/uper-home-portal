import {reportFailure} from '../failures.ts';
import type {Response} from 'express';
import type {ReceptionChannel} from '../../src/utils/reception.ts';

export type ReceptionChange={channel:ReceptionChannel;id:string};
const listeners=new Set<(change:ReceptionChange)=>void>();
const streams=new Set<Response>();
/** Invalidation only, never message content. Call after a successful commit. */
export function publishReceptionChange(channel:ReceptionChannel,id:string){
  for(const listener of listeners){try{listener({channel,id});}catch(error){reportFailure('reception.listener_failed',error,'warn');/* UI delivery cannot change a committed business result. */}}
}
export function subscribeReceptionChanges(listener:(change:ReceptionChange)=>void){listeners.add(listener);return()=>{listeners.delete(listener);};}
export function trackReceptionStream(response:Response){streams.add(response);return()=>{streams.delete(response);};}
/** Long-lived reception streams must not hold application shutdown open. */
export function closeReceptionStreams(){for(const response of streams)response.end();streams.clear();}

const presenceListeners=new Set<()=>void>();
/** Staff-status invalidation contains no customer or employee data. */
export function publishReceptionPresence(){for(const fn of presenceListeners){try{fn();}catch(error){reportFailure('reception.presence_failed',error,'warn');}}}
export function subscribeReceptionPresence(fn:()=>void){presenceListeners.add(fn);return()=>{presenceListeners.delete(fn);};}
