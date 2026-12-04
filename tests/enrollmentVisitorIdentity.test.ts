import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {stubModules} from './helpers/moduleStubs.mjs';
import {enrollmentVisitorDigest} from '../server/portal/enrollmentVisitorSession.ts';
const notices:any[]=(globalThis as any).__visitorEnrollmentNotices=[];
const hook=stubModules([['/cloud/mysql/runtime.mjs',`
 const unused=()=>{throw Error('Unexpected real database access');};
 export const nativePool={},pool={},initialize=unused,connection=unused,tx=unused,id=unused;
 export const event=async(_db,type,leadId)=>globalThis.__visitorEnrollmentNotices.push({type,leadId});
`]]);
const {recordEnrollmentCustomer}=await import('../server/portal/enrollmentCrm.ts');hook.deregister();
const token='a'.repeat(64),emailToken='b'.repeat(64),scope=createHash('sha256').update(token).digest('hex');
const visitor={cookies:`uper_visitor=${token}; uper_enrollment_session=v2.${emailToken}`,scope};
const original={id:'consultation',fullName:'Demo Learner',email:'learner@example.invalid',whatsapp:'+6281212345678',owner:'sales-original',submittedAt:'2026-12-01T10:00:00Z',campaignId:'first-campaign',slaDueTime:'2026-12-02T10:00:00Z',currentStage:'progress:unreached'};
const submission={kind:'order' as const,id:'new-order',email:original.email,phone:'081212345678',name:'Demo Learner',emailVerified:true};
function fixture(options:{profile?:any;others?:any[];decisions?:any[];expired?:boolean;verified?:boolean;visitorLead?:string|null}={}){
 const leads=new Map<string,any>([[original.id,structuredClone(options.profile??original)],...(options.others??[]).map(p=>[p.id,p] as [string,any])]);const links=new Map<string,string>(),writes:any[]=[],decisions=[...(options.decisions??[])];
 const matching=(p:any,email:any,phones:any)=>p.email?.trim().toLowerCase()===email||JSON.parse(String(phones)).includes(String(p.whatsapp??'').replace(/\D/g,''));
 const db={async query(sql:string,args:any[]=[]):Promise<{rows:any[];rowCount?:number}>{
  if(sql.startsWith('SELECT GET_LOCK'))return {rows:[{acquired:1}]};
  if(sql.startsWith('SELECT r.lead_id,r.opportunity_id,o.level'))return {rows:links.has(args[1])?[{lead_id:links.get(args[1])}]:[]};
  if(sql.startsWith('SELECT email FROM enrollment_email_sessions'))return {rows:options.verified!==false&&args[0]===enrollmentVisitorDigest(emailToken,token)?[{email:original.email}]:[]};
  if(sql.startsWith('SELECT lead_id FROM visitor_sessions'))return {rows:options.expired||args[0]!==token?[]:[{lead_id:options.visitorLead===undefined?original.id:options.visitorLead}]};
  if(sql.startsWith('SELECT id,profile FROM portal_leads WHERE id='))return {rows:leads.has(args[0])?[{id:args[0],profile:structuredClone(leads.get(args[0]))}]:[]};
  if(sql.includes('FROM identity_candidates')&&sql.includes('lead_id=:p1 OR candidate_id=:p1'))return {rows:decisions.filter(d=>d.lead_id===args[0]||d.candidate_id===args[0])};
  if(sql.startsWith('SELECT id FROM portal_leads WHERE id<>'))return {rows:[...leads].filter(([id,p])=>id!==args[0]&&matching(p,args[1],args[2])).map(([id])=>({id}))};
  if(sql.startsWith('SELECT id,profile FROM portal_leads')&&sql.includes("enrollmentEmailVerified'='true'"))return {rows:[...leads].filter(([,p])=>p.email===args[0]&&p.enrollmentEmailVerified===true).map(([id,profile])=>({id,profile}))};
  if(sql.startsWith('SELECT id,profile FROM portal_leads WHERE id<>'))return {rows:[...leads].filter(([id,p])=>id!==args[0]&&matching(p,args[1],args[2])).map(([id,profile])=>({id,profile}))};
  if(sql.startsWith('SELECT i.*,a.profile AS source_profile,b.profile AS candidate_profile FROM identity_candidates'))return {rows:[]};
  if(sql.startsWith('SELECT candidate_id FROM identity_candidates'))return {rows:[]};
  if(sql.startsWith('SELECT value FROM portal_settings'))return {rows:[]};
  writes.push({sql,args:structuredClone(args)});
  if(sql.startsWith('INSERT INTO portal_leads')){leads.set(args[0],args[1]);return {rows:[{business_number:'TEST-001'}]};}
  if(sql.startsWith('UPDATE portal_leads SET profile'))leads.set(args[0],args[1]);
  else if(sql.startsWith('INSERT INTO enrollment_customer_records'))links.set(args[1],args[2]);
  else if(sql.startsWith('INSERT INTO identity_candidates'))decisions.push({lead_id:args[1],candidate_id:args[2],decision:'pending'});
  else if(!sql.startsWith('INSERT INTO visitor_sessions')&&!sql.startsWith('INSERT INTO crm_facts'))throw Error('Unexpected SQL: '+sql);
  return {rows:[],rowCount:1};
 }};return {db,leads,links,writes,decisions};
}
test('verified self enrollment reuses only its current visitor customer and retains original business facts',async()=>{
 notices.length=0;const f=fixture();await recordEnrollmentCustomer(f.db,submission,visitor);
 assert.equal(f.leads.size,1);assert.equal(f.links.get(submission.id),original.id);
 assert.deepEqual(f.leads.get(original.id),{...original,enrollmentEmailVerified:true});
 assert.deepEqual(notices,[]);assert.equal(f.decisions.length,0);
 const facts=f.writes.filter(w=>w.sql.startsWith('INSERT INTO crm_facts'));assert.equal(facts.length,1);
 const before=f.writes.length;await recordEnrollmentCustomer(f.db,submission,visitor);assert.equal(f.writes.length,before);
});
for(const [label,options,record,ctx]of[
 ['no visitor context (delegate or old client)',{},submission,undefined],
 ['expired visitor',{expired:true},submission,visitor],
 ['visitor not linked',{visitorLead:null},submission,visitor],
 ['no email proof',{verified:false},submission,visitor],
 ['unverified staff enrollment',{}, {...submission,emailVerified:false},visitor],
 ['different name',{}, {...submission,name:'Other Learner'},visitor],
 ['different email',{}, {...submission,email:'other@example.invalid'},visitor],
 ['different phone',{}, {...submission,phone:'+6281299999999'},visitor],
 ['missing scope',{},submission,{cookies:visitor.cookies}],
 ['stale visitor scope',{},submission,{...visitor,scope:'c'.repeat(64)}],
 ['another visitor cookie',{},submission,{...visitor,cookies:visitor.cookies.replace(token,'d'.repeat(64))}],
 ['caller supplied customer ID is not a visitor session',{},submission,{scope,cookies:'uper_visitor=consultation'}],
 ['pending original identity',{profile:{...original,identityLifecycle:'pending'}},submission,visitor],
 ['shared email elsewhere',{others:[{...original,id:'other',whatsapp:'+6281299999999'}]},submission,visitor],
 ['shared phone elsewhere',{others:[{...original,id:'other',email:'other@example.invalid'}]},submission,visitor],
 ...['pending','different','shared'].map(decision=>['existing '+decision+' decision',{decisions:[{lead_id:'other',candidate_id:original.id,decision}]},submission,visitor]),
] as const){test('keeps identity review for '+label,async()=>{
 const f=fixture(options);await recordEnrollmentCustomer(f.db,record,ctx);
 assert.notEqual(f.links.get(submission.id),original.id);assert.equal(f.leads.get(original.id).enrollmentEmailVerified,undefined);
 assert.ok(f.decisions.some(d=>d.lead_id===f.links.get(submission.id)&&d.candidate_id===original.id));
});}
