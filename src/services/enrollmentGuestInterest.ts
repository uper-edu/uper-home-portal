import {enrollmentPost} from './enrollmentSession';
import {readEnrollmentDraft,writeEnrollmentDraft} from './visitorContact';
import {visitorScope} from './visitorScope';
import {createBrowserUuid} from '../utils/browserUuid';
export type GuestInterestReceipt={kind:'waitlist'|'preferences'|'private';state:'saved'|'existing'|'seat_available'|'unavailable';id?:string;revision?:number;quote?:{lessons:number;minutes:number;total:number}};
type Pending={requestId:string;payload:Record<string,unknown>};
const key=(form:string)=>form+':guest-interest';
export const pendingGuestInterest=(owner:string,form:string)=>readEnrollmentDraft<Pending>(owner,key(form));
/** Unknown sends are recovered by the original visitor/request; only an explicit same-data retry may submit again. */
export async function submitGuestInterest(owner:string,form:string,payload:Record<string,unknown>):Promise<GuestInterestReceipt>{
 if(visitorScope()!==owner)throw Error('enrollment_verification_required');
 const pending=pendingGuestInterest(owner,form);
 if(pending&&JSON.stringify(pending.payload)!==JSON.stringify(payload))throw Error('enrollment_demand_previous_unconfirmed');
 const request=pending??{requestId:createBrowserUuid(),payload};
 writeEnrollmentDraft(owner,key(form),request);
 async function lookup(){
  const response=await fetch('/api/enrollment/guest-interests/'+payload.kind+'/results/'+request.requestId,{cache:'no-store',signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error('enrollment_interest_unconfirmed');
  const result=await response.json();return result.state==='saved'?result.result as GuestInterestReceipt:undefined;
 }
 let result:GuestInterestReceipt|undefined;
 if(pending)result=await lookup();
 if(!result){
  try{result=await enrollmentPost('/api/enrollment/guest-interests',{...payload,requestId:request.requestId},undefined,AbortSignal.timeout(15000));}
  catch(error){const status=(error as {status?:number}).status;if(status&&status<500&&status!==408){writeEnrollmentDraft(owner,key(form));throw error;}result=await lookup();}
 }
 if(!result||!['saved','existing','seat_available','unavailable'].includes(result.state)||result.kind!==payload.kind||result.state==='saved'&&typeof result.id!=='string')throw Error('enrollment_interest_unconfirmed');
 if(visitorScope()!==owner)throw Error('enrollment_verification_required');
 writeEnrollmentDraft(owner,key(form));return result;
}
