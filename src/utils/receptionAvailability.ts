import type{ReceptionPresenceSnapshot}from'./receptionPresence';
/** Browser-only help preference. It never changes availability or any business setting. */
export const receptionAvailabilityHintKey=(actorId:string)=>'reception-availability-intro:v1:'+encodeURIComponent(actorId);
export function availabilityHintDismissed(storage:Pick<Storage,'getItem'>|undefined,actorId:string){try{return storage?.getItem(receptionAvailabilityHintKey(actorId))==='dismissed';}catch{return false;}}
export function dismissAvailabilityHint(storage:Pick<Storage,'setItem'>|undefined,actorId:string){try{storage?.setItem(receptionAvailabilityHintKey(actorId),'dismissed');}catch{/* The current component still dismisses the hint when browser storage is unavailable. */}}
export function availabilityGuide(snapshot:ReceptionPresenceSnapshot|undefined,connected:boolean,dismissed:boolean,waiting?:number){
 if(!connected||!snapshot?.self.eligible||!snapshot.self.online||dismissed)return;
 if(!snapshot.self.available)return'off';
 if(waiting===undefined||!Number.isFinite(waiting))return'checking';
 return waiting>0?'waiting':'empty';
}
