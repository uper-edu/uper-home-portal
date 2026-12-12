import {allowed,type Employee} from './identity.ts';
import {canonicalIdentity} from './identityConsolidation.ts';
import {receptionAccess} from './reception.ts';
import {receptionPeers} from './receptionList.ts';
import {readReceptionHistory} from './receptionHistory.ts';
import {invalid} from './trustWorkflow.ts';
import {crmInstant} from '../../src/utils/crmOperatingTime.ts';
type Db={query:(sql:string,args?:any[])=>Promise<{rows:any[]}>};
async function customerAccess(db:Db,employee:Employee,id:string){
 const customer=await canonicalIdentity(db,id);
 if(!customer||!allowed(employee,customer.profile))invalid('reception_not_found',404);
 return customer;
}
/** Projection only: reuse the reception index; never match contacts by name, email or phone. */
export async function readCustomerConversations(db:Db,employee:Employee,id:string){
 const customer=await customerAccess(db,employee,id);
 const peers=await receptionPeers(db,employee,customer.id,'web','');
 return {customerId:customer.id,conversations:peers.map(p=>({id:p.channel+'/'+p.id,conversationId:p.id,channel:p.channel,source:p.source,latestAt:p.lastActivityAt??null})).sort((a,b)=>(crmInstant(b.latestAt)?.getTime()??0)-(crmInstant(a.latestAt)?.getTime()??0)||a.id.localeCompare(b.id))};
}
/** Every page validates both the viewer's scope and this thread's confirmed customer association. */
export async function readCustomerConversationHistory(db:Db,employee:Employee,id:string,channel:'web'|'whatsapp',thread:string,before?:unknown){
 const customer=await customerAccess(db,employee,id),access=await receptionAccess(db,employee,channel,thread);
 const owner=access.source.lead_id?await canonicalIdentity(db,access.source.lead_id):null;
 if(!owner||owner.id!==customer.id)invalid('reception_not_found',404);
 return {...await readReceptionHistory(db,channel,thread,before),customerId:customer.id,channel,conversationId:thread};
}
