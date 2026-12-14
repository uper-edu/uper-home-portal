export type DeliveryIncidentPoint={id:string;numberId:string;time:number};
export type SenderType='staff'|'ai'|'service'|'enrollment';
export const senderType=(actor:string):SenderType=>actor==='ai'||actor==='enrollment'?actor:
 actor==='system'||actor==='service'?'service':'staff';

export const waitingReceipt=(state?:string)=>state==='accepted'||state==='sent';
export const deliveryFocus=['delivery_unknown','delivery_failed','staff_unknown','receipt_wait','receipt_late','wa_inbound_late','wa_first','wa_ad_first','delivery_burst','ai_unattended','delivery_backlog'] as const;

/** Overlapping 120s windows for the same sending account are one incident. Never group on a masked suffix. */
export function deliveryBursts(points:DeliveryIncidentPoint[]){
 const numbers=new Map<string,Map<string,DeliveryIncidentPoint>>();
 for(const p of points){
  if(!p.numberId||!Number.isFinite(p.time))continue;
  if(!numbers.has(p.numberId))numbers.set(p.numberId,new Map());
  numbers.get(p.numberId)!.set(p.id,p);
 }
 const groups:DeliveryIncidentPoint[][]=[];
 for(const rows of numbers.values()){
  const sorted=Array.from(rows.values()).sort((l,r)=>l.time-r.time||l.id.localeCompare(r.id));
  let left=0,last=-1;
  for(let right=0;right<sorted.length;right++){
   while(sorted[right].time-sorted[left].time>120_000)left++;
   if(right-left<2)continue;
   if(left>last)groups.push(sorted.slice(left,right+1));
   else groups[groups.length-1].push(...sorted.slice(last+1,right+1));
   last=right;
  }
 }
 return groups;
}
