import {createHash,randomUUID} from 'node:crypto';
import {enrollmentIntentContactParts} from '../../src/utils/enrollmentIntent.ts';
import {enrollmentLearnerNameKey} from '../../src/utils/enrollmentOrderStatus.ts';
import {canonicalIdentity,lockIdentityRegistry} from './identityConsolidation.ts';
import {ensureProvisionalCustomer} from './enrollmentProvisionalCustomers.ts';
import {normalizeContactPhone} from './trustWorkflow.ts';
import {metaEnvironment} from './metaConversionSettings.ts';
import {confirmedWhatsAppEnrollmentCustomer} from './whatsappPrefill.ts';
type Client={query:(sql:string,args?:unknown[])=>Promise<{rows:any[]}>};
export type GuestContact={name:string;contactName?:string;email:string;phone:string;forAnother:boolean};
/** Same contact registry as fixed-class applications, with no email-wide ownership inference. */
export async function saveGuestContact(c:Client,visitorId:string,input:GuestContact,source?:unknown){
 await lockIdentityRegistry(c);
 const env=metaEnvironment(),contactName=input.contactName??input.name;
 const key=createHash('sha256').update(JSON.stringify([visitorId,...enrollmentIntentContactParts({...input,name:contactName,forAnother:false})])).digest('hex');
 const prior=(await c.query('SELECT id FROM enrollment_intent_customers WHERE environment=:p1 AND contact_key=:p2 FOR UPDATE',[env,key])).rows[0];
 const id=prior?.id??randomUUID();
 if(!prior)await c.query(`INSERT INTO enrollment_intent_customers(environment,id,contact_key,name,email,phone,for_another,lead_id,created_at,updated_at,verified_at)
 VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7,NULL,UTC_TIMESTAMP(6),UTC_TIMESTAMP(6),NULL)`,[env,id,key,contactName,input.email,input.phone,Number(input.forAnother)]);
 const session=(await c.query('SELECT lead_id FROM visitor_sessions WHERE id=:p1 AND expires_at>UTC_TIMESTAMP(6)',[visitorId])).rows[0];
 const root=session?.lead_id?await canonicalIdentity(c,session.lead_id):await confirmedWhatsAppEnrollmentCustomer(c,visitorId,input,source),p=root?.profile;
 if(p&&p.identityLifecycle!=='pending'&&enrollmentLearnerNameKey(p.fullName??'')===enrollmentLearnerNameKey(contactName)&&p.email?.trim().toLowerCase()===input.email&&normalizeContactPhone(p.whatsapp)===normalizeContactPhone(input.phone))
  await c.query('UPDATE enrollment_intent_customers SET lead_id=COALESCE(lead_id,:p3) WHERE environment=:p1 AND id=:p2',[env,id,root.id]);
 const lead=await ensureProvisionalCustomer(c,env,id,true);
 if(lead.profile.enrollmentGuestSubmission)await c.query('UPDATE visitor_sessions SET lead_id=:p2 WHERE id=:p1 AND lead_id IS NULL AND expires_at>UTC_TIMESTAMP(6)',[visitorId,lead.id]);
 return {customerId:id,lead};
}
