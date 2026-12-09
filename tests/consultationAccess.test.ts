import test,{before,after} from 'node:test';import assert from 'node:assert/strict';
import {receptionAccess} from '../server/portal/reception.ts';
import {consultationFilter} from '../server/portal/consultationRead.ts';
const previousEnvironment=process.env.PORTAL_ENV;before(()=>{process.env.PORTAL_ENV='test';});after(()=>{if(previousEnvironment===undefined)delete process.env.PORTAL_ENV;else process.env.PORTAL_ENV=previousEnvironment;});
const staff=(id='sales-a',scope='own')=>({id,scope,roles:['sales'],teams:['sales'],permissions:['crm.read','crm.write']}) as any;
function fixture(owner='sales-b'){
 const source={id:'anonymous-thread',lead_id:null,visitor_id:'visitor'},customer={id:'confirmed-customer',profile:{id:'confirmed-customer',owner,email:'synthetic@example.invalid',identityLifecycle:'independent'}},statements:string[]=[];
 return {source,customer,statements,db:{query:async(sql:string)=>{statements.push(sql);if(sql.startsWith('SELECT c.*,l.profile FROM conversations'))return {rows:[source]};if(sql.startsWith('SELECT * FROM consultation_records'))return {rows:[{lead_id:customer.id}]};if(sql==='SELECT id,profile FROM portal_leads WHERE id=:p1')return {rows:[customer]};if(sql.startsWith('SELECT * FROM reception_threads'))return {rows:[]};throw Error('Unexpected consultation ACL query: '+sql);}}};
}
test('an anonymous conversation linked through confirmed identity cannot retain the unassigned public staff scope',async()=>{
 const f=fixture();await assert.rejects(receptionAccess(f.db,staff(),'web',f.source.id),(e:any)=>e.status===404);
 assert.equal(f.source.lead_id,null,'read projection never reassigns the original conversation');assert.ok(f.statements.every(sql=>sql.startsWith('SELECT ')));
});
test('the permitted owner and all-scope manager may read a safely linked conversation without copying history',async()=>{
 for(const actor of [staff('sales-b'),staff('manager','all')]){const f=fixture(),result=await receptionAccess(f.db,actor,'web',f.source.id);assert.equal(result.source.lead_id,f.customer.id);assert.equal(result.profile.owner,'sales-b');assert.equal(f.source.lead_id,null);assert.ok(f.statements.every(sql=>sql.startsWith('SELECT ')));}
});
test('inactive staff and staff without CRM read are rejected after consultation association',async()=>{
 for(const actor of [{...staff('sales-b'),active:false},{...staff('sales-b'),permissions:[]}]){const f=fixture();await assert.rejects(receptionAccess(f.db,actor,'web',f.source.id),(e:any)=>e.status===404);}
});
test('anonymous and linked consultation drilldowns have distinct predicates',()=>{
 const anonymous={consultation:{qualification:'qualified'}},linked={...anonymous,leadId:'customer'};
 assert.equal(consultationFilter(anonymous,'qualified_anonymous'),true);assert.equal(consultationFilter(linked,'qualified_anonymous'),false);assert.equal(consultationFilter(linked,'qualified_linked'),true);assert.equal(consultationFilter(anonymous,'qualified_linked'),false);
});
