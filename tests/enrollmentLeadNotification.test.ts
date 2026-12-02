import assert from 'node:assert/strict';
import test from 'node:test';
import {stubModules} from './helpers/moduleStubs.mjs';

type Event = {type:string;leadId:string|null;payload:any};
const events:Event[] = ((globalThis as any).__enrollmentLeadEvents = []);
const databaseHook=stubModules([['/cloud/mysql/runtime.mjs',`
    const unused=()=>{throw Error('Enrollment lead notification test attempted to open a database');};
    export const nativePool={},pool={},initialize=unused,connection=unused,tx=unused,id=unused;
    export const event=async(_client,type,leadId,payload)=>{globalThis.__enrollmentLeadEvents.push({type,leadId,payload});};
  `]]);
const {recordEnrollmentCustomer}=await import('../server/portal/enrollmentCrm.ts');
databaseHook.deregister();

/** A database with no existing customers; it keeps only the lead written by the enrollment. */
function emptyDatabase() {
  const leads=new Map<string,any>();
  const db={async query(sql:string,params:unknown[]=[]){
    if(sql.startsWith('SELECT GET_LOCK'))return {rows:[{acquired:true}]};
    if(sql.startsWith('INSERT INTO portal_leads')){
      leads.set(String(params[0]),params[1]);
      return {rows:[{business_number:'20261202-001'}]};
    }
    if(sql.startsWith('UPDATE portal_leads SET profile')){leads.set(String(params[0]),params[1]);return {rows:[]};}
    if(/^SELECT (profile|id,profile) FROM portal_leads WHERE id=/.test(sql)){
      const profile=leads.get(String(params[0]));
      return {rows:profile?[{id:params[0],profile}]:[]};
    }
    // Identity discovery, assignment policy and opportunity reads find nothing in an empty CRM.
    if(sql.trimStart().startsWith('SELECT'))return {rows:[]};
    return {rows:[],rowCount:1};
  }};
  return {db,leads};
}

test('a learner self-service enrollment that creates a CRM customer announces it as a new registration', async () => {
  events.length=0;
  const {db,leads}=emptyDatabase();
  await recordEnrollmentCustomer(db,{kind:'order',id:'order-1',level:'HSK 1',
    email:'learner@example.invalid',phone:'81212345678',name:'Demo learner'});
  const [leadId]=[...leads.keys()];
  assert.ok(leadId);
  assert.deepEqual(events.filter(event=>event.type==='lead.created'),
    [{type:'lead.created',leadId,payload:{source:'enrollment'}}]);
});

test('a staff-entered enrollment customer with an unverified email creates no new registration alert', async () => {
  events.length=0;
  const {db,leads}=emptyDatabase();
  await recordEnrollmentCustomer(db,{kind:'order',id:'order-2',level:'HSK 1',emailVerified:false,
    email:'assisted@example.invalid',phone:'81212345679',name:'Assisted learner'});
  assert.equal(leads.size,1);
  assert.deepEqual(events,[]);
});
