import test from 'node:test';import assert from 'node:assert/strict';
import {attachWhatsAppEnrollment} from '../server/portal/whatsappEnrollment.ts';
const previous=process.env.PORTAL_ENV;process.env.PORTAL_ENV='test';test.after(()=>{if(previous===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=previous;});
test('a valid conversation source survives choosing another class, without granting identity or order access',async()=>{
 const writes:{sql:string;args:any[]}[]=[];
 const db={async query(sql:string,args:any[]=[]){
  if(sql.includes('FROM whatsapp_enrollment_contexts'))return {rows:[{conversation_id:'synthetic-thread',class_id:'recommended-class',source:{first:{source_id:'300'}}}]};
  if(sql.includes('SELECT class_id FROM enrollment_orders'))return {rows:[{class_id:'chosen-class'}]};
  if(sql.includes('FROM enrollment_customer_records'))return {rows:[{lead_id:'actual-order-customer'}]};
  writes.push({sql,args});return {rows:[]};
 }};
 await attachWhatsAppEnrollment(db,'a'.repeat(43),'order','synthetic-order');
 assert.equal(writes.length,1);assert.ok(writes[0].sql.includes('INSERT INTO whatsapp_enrollment_links'));
 assert.equal(writes[0].args[4],'chosen-class');assert.equal(writes[0].args[5],'actual-order-customer');
 assert.ok(writes.every(w=>!/(?:UPDATE|INSERT INTO) (?:portal_leads|visitor_sessions|enrollment_guest_order)/.test(w.sql)));
});
