/** Transport leases, not a staffing target or an automatic assignment rule. */
export const receptionPresenceLeaseMs=90000;
export const receptionPresenceHeartbeatMs=25000;
export type PresenceLease={sequence:number;expiresAt:number;closed:boolean};
export type PresenceState={available:boolean;revision:number;connections:Record<string,PresenceLease>};
export type PresenceInput={connectionId:string;sequence:number;action:'heartbeat'|'leave'|'availability';available?:boolean;revision?:number};
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function fail(code:string,status=400):never{throw Object.assign(Error(code),{status});}
export function receptionPresenceInput(value:any):PresenceInput{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['connectionId','sequence','action','available','revision'].includes(k))||typeof value.connectionId!=='string'||!uuid.test(value.connectionId)||!Number.isSafeInteger(value.sequence)||value.sequence<1||!['heartbeat','leave','availability'].includes(value.action))fail('reception_presence_invalid');
 if(value.action==='availability'&&(typeof value.available!=='boolean'||!Number.isSafeInteger(value.revision)||value.revision<0))fail('reception_presence_invalid');
 if(value.action!=='availability'&&(value.available!==undefined||value.revision!==undefined))fail('reception_presence_invalid');
 return value;
}
export function canReceiveConversations(e:any){return e?.active!==false&&e?.permissions?.includes('crm.read')&&(e.permissions.includes('crm.followup')||!e.grants&&e.permissions.includes('crm.write'));}
export function presenceState(row:any,now:number):PresenceState{
 let data=row?.data;try{if(typeof data==='string')data=JSON.parse(data);}catch{data=undefined;}
 const connections:Record<string,PresenceLease>={};
 for(const [id,v]of Object.entries(data?.connections??{}) as [string,any][]){if(uuid.test(id)&&v&&Number.isSafeInteger(v.sequence)&&v.sequence>0&&Number.isFinite(v.expiresAt)&&v.expiresAt>now&&v.expiresAt<=now+receptionPresenceLeaseMs&&typeof v.closed==='boolean')connections[id]={sequence:v.sequence,expiresAt:v.expiresAt,closed:v.closed};}
 return {available:!!row?.available&&Object.values(connections).some(v=>!v.closed),revision:Number.isSafeInteger(Number(row?.revision))&&Number(row?.revision)>=0?Number(row.revision):0,connections};
}
export function changePresence(row:any,input:PresenceInput,now:number){
 const before=presenceState(row,now),next={...before,connections:{...before.connections}};
 if(!!row?.available&&!before.available)next.revision++;
 const prior=next.connections[input.connectionId];
 if(prior&&(prior.closed||input.sequence<=prior.sequence)){
  if(input.action==='availability')fail('reception_presence_changed',409);
  return {state:next,changed:false,availabilityChanged:false};
 }
 if(!prior&&Object.keys(next.connections).length>=64)fail('reception_presence_too_many_windows',429);
 if(input.action==='availability'){
  if(!prior||prior.closed)fail('reception_presence_reconnect',409);
  if(input.revision!==next.revision&&input.available!==next.available)fail('reception_presence_changed',409);
  if(input.available!==next.available){next.available=input.available!;next.revision++;}
 }
 next.connections[input.connectionId]={sequence:input.sequence,expiresAt:now+receptionPresenceLeaseMs,closed:input.action==='leave'};
 const online=Object.values(next.connections).some(v=>!v.closed);
 if(!online&&next.available){next.available=false;next.revision++;}
 return {state:next,changed:Object.values(before.connections).some(v=>!v.closed)!==online||before.available!==next.available,availabilityChanged:input.action==='availability'&&before.available!==next.available};
}
export type ReceptionPresenceSnapshot={asOf:string;leaseMs:number;online:number;available:number;people:{id:string;name:string;available:boolean}[];self:{eligible:boolean;online:boolean;available:boolean;revision:number}};
export function projectPresence(rows:any[],employees:any[],actor:any,now:number):ReceptionPresenceSnapshot{
 const directory=new Map(employees.filter(canReceiveConversations).map(e=>[e.id,e])),people:ReceptionPresenceSnapshot['people']=[];let selfRevision=0;
 for(const row of rows){const state=presenceState(row,now);if(row.user_id===actor.id)selfRevision=state.revision;const employee=directory.get(row.user_id);if(!employee||!Object.values(state.connections).some(v=>!v.closed))continue;people.push({id:employee.id,name:employee.displayName||employee.id,available:state.available});}
 // Account rows are unique in storage; defensive deduplication also protects projections.
 const unique=[...new Map(people.map(p=>[p.id,p])).values()].sort((a,b)=>Number(b.available)-Number(a.available)||a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
 const self=unique.find(p=>p.id===actor.id);
 return {asOf:new Date(now).toISOString(),leaseMs:receptionPresenceLeaseMs,online:unique.length,available:unique.filter(p=>p.available).length,people:unique,self:{eligible:canReceiveConversations(actor),online:!!self,available:!!self?.available,revision:selfRevision}};
}
