import type {EnrollmentIntentRecord} from './enrollmentIntent';
export type EmailChallengeFact={id:string;at:string;state:string;verifiedAt:string|null;expiresAt:string|null;contact:string;href?:string};
/** One challenge can support several applications. A reused email session is not a new verification. */
export function emailChallengeFacts(records:Pick<EnrollmentIntentRecord,'id'|'email'|'mailHistory'>[]):EmailChallengeFact[]{
 const facts=new Map<string,EmailChallengeFact>();
 for(const row of records)for(const h of row.mailHistory??[]){
  if(!h.challengeId)continue;
  const value={id:h.challengeId,at:h.at,state:h.state,verifiedAt:h.verifiedAt??null,expiresAt:h.expiresAt??null,contact:row.email,
   href:'/crm?'+new URLSearchParams({tab:'leads',customerArea:'applications',intent:row.id,intentStage:'all'})};
  const old=facts.get(value.id);if(!old||value.verifiedAt&&!old.verifiedAt)facts.set(value.id,value);
 }
 return [...facts.values()];
}
export function summarizeEmailChallenges(facts:EmailChallengeFact[],now:number,start=-Infinity,end=Infinity){
 const all=[...new Map(facts.filter(r=>Date.parse(r.at)<=now).map(r=>[r.id,r])).values()],inside=(at:string|null)=>!!at&&Date.parse(at)>=start&&Date.parse(at)<end&&Date.parse(at)<=now;
 const requested=all.filter(r=>inside(r.at)),verified=all.filter(r=>inside(r.verifiedAt));
 const latest=new Map<string,EmailChallengeFact>();for(const r of all){const prior=latest.get(r.contact);if(!prior||r.at>prior.at||r.at===prior.at&&r.id>prior.id)latest.set(r.contact,r);}
 const pending=[...latest.values()].filter(r=>!r.verifiedAt),expired=pending.filter(r=>r.expiresAt?Date.parse(r.expiresAt)<=now:Date.parse(r.at)+86400000<=now);
 const delays=requested.filter(r=>r.verifiedAt&&Date.parse(r.verifiedAt!)<=now).map(r=>(Date.parse(r.verifiedAt!)-Date.parse(r.at))/1000).filter(n=>n>=0).sort((a,b)=>a-b),mid=Math.floor(delays.length/2);
 const completed=requested.filter(r=>r.verifiedAt&&Date.parse(r.verifiedAt)<=now).length;
 return {requested:requested.length,accepted:requested.filter(r=>r.state==='accepted').length,simulated:requested.filter(r=>r.state==='simulated').length,
  rejected:requested.filter(r=>['rejected','failed'].includes(r.state)).length,unknown:requested.filter(r=>r.state==='unknown').length,
  verified:verified.length,completed,completionRate:requested.length?completed/requested.length:null,
  medianSeconds:delays.length?(delays.length%2?delays[mid]:(delays[mid-1]+delays[mid])/2):null,
  pending:pending.length,expired:expired.length,pendingRows:pending,verifiedRows:verified,requestedRows:requested};
}

export function emailChallengeSummary(facts:EmailChallengeFact[],now:number,start=-Infinity,end=Infinity){
 const {pendingRows,verifiedRows,requestedRows,...summary}=summarizeEmailChallenges(facts,now,start,end);return summary;
}
