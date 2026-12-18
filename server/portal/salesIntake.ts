import {randomUUID} from 'node:crypto';
import type {Express, Request, Response} from 'express';
import {canCreateSalesCustomer, intakeLookup, intakeRequestId, parseSalesIntake,
  type IntakePreview, type IntakeReceipt} from '../../src/utils/crmSalesIntake.ts';
import {permittedRecord} from '../../src/utils/accessControl.ts';
import {validMutationOrigin} from './accessTransport.ts';
import {contactPaused} from '../../src/utils/crmContact.ts';
import {customerAwaitingEmailQualification} from '../../src/utils/crmEmailVerification.ts';
import {type Employee} from './identity.ts';
import {lockIdentityRegistry} from './identityConsolidation.ts';
import {identityMatch,matchingIdentityRoots,pendingIdentity} from './identityReview.ts';
import {fact,invalid,operation} from './trustWorkflow.ts';
import {auditLog} from './audit.ts';

type Client = {query:(sql:string,params?:unknown[])=>Promise<{rows:any[]}>};
type Dependencies = {
  wrap:(fn:(q:Request,r:Response)=>Promise<unknown>)=>(q:Request,r:Response)=>void;
  staff:(q:Request,permission:string)=>Promise<Employee>;
  transact:(fn:(c:Client)=>Promise<any>)=>Promise<any>;
  createOpportunity:(c:Client,leadId:string,level:string)=>Promise<string>;
  candidates:(c:Client,lead:{id:string;profile:any},level:string)=>Promise<any[]>;
  servicing:boolean;
  saveProgress:typeof import('./simpleSalesWorkflow.ts').saveSimpleSalesWorkflow;
};
const kind='sales.intake';

function writable(actor:Employee,p:any){
  return p.owner===actor.id&&!p.identityMergedInto&&p.identityLifecycle!=='pending'&&
    !customerAwaitingEmailQualification(p)&&!contactPaused(p)&&
    ['crm.read','crm.write','crm.followup'].every(key=>permittedRecord(actor,p,key));
}

async function preview(c:Client,actor:Employee,identity:ReturnType<typeof intakeLookup>,
  candidates:Dependencies['candidates'],lock=false):Promise<IntakePreview>{
  const roots=await matchingIdentityRoots(c,identity,'',lock);
  if(!roots.size)return {status:'new'};
  const [match]=roots.values();
  const p=match.profile;
  // A hit on an alias, a shared identifier or only one of two supplied contacts cannot authorize a write.
  if(roots.size!==1||!writable(actor,p)||identityMatch(identity,p).length!==Number(!!identity.email)+Number(!!identity.whatsapp))
    return {status:'blocked'};
  if((await pendingIdentity(c,match.id)).length)return {status:'blocked'};
  const active=identity.level?await candidates(c,match,identity.level):[];
  if(active.length>1)return {status:'ambiguous'};
  return {status:'existing',fullName:p.fullName,businessNumber:p.businessNumber,
    ...(active[0]?.learner_name?{learnerName:active[0].learner_name}:{}),
    target:{leadId:match.id,revision:p.simpleRevision||0,opportunityId:active[0]?.id??null,
      opportunityRevision:active.length?Number(active[0].revision):null}};
}

// A lost create response leaves the browser without a lead ID. Never look up another actor's key.
async function receipt(c:Client,actor:Employee,requestId:string):Promise<IntakeReceipt|undefined>{
  const result=(await c.query('SELECT result FROM crm_operations WHERE actor=:p1 AND request_id=:p2',[actor.id,requestId])).rows[0]?.result;
  if(!result)return;
  if(result.operationKind!==kind||!result.leadId)invalid('intake_request_conflict',409);
  const profile=(await c.query('SELECT profile FROM portal_leads WHERE id=:p1',[result.leadId])).rows[0]?.profile;
  if(!profile||profile.owner!==actor.id||profile.identityMergedInto||!permittedRecord(actor,profile))invalid('intake_unavailable',403);
  return result;
}

export function mountSalesIntake(app:Express,{wrap,staff,transact,createOpportunity,saveProgress,candidates,servicing}:Dependencies){
  const path='/api/crm/sales-intake';
  async function authorize(q:Request) {
    if(q.method!=='GET'&&!validMutationOrigin(q))invalid('intake_origin',403);
    const actor=await staff(q,'crm.write');
    if(!canCreateSalesCustomer(actor))invalid('intake_forbidden',403);
    return actor;
  }
  app.post(path+'/preview',wrap(async(q,r)=>{
    const actor=await authorize(q);
    const identity=intakeLookup(q.body);
    if(identity.level&&!servicing)return r.set('Cache-Control','no-store').json({status:'unavailable'});
    r.set('Cache-Control','no-store').json(await transact(c=>preview(c,actor,identity,candidates)));
  }));
  app.get(path+'/:requestId',wrap(async(q,r)=>{
    const actor=await authorize(q);
    const requestId=intakeRequestId(q.params.requestId);
    const saved=await transact(c=>receipt(c,actor,requestId));
    if(!saved)invalid('intake_not_found',404);
    r.set('Cache-Control','no-store').json(saved);
  }));
  app.post(path,wrap(async(q,r)=>{
    const actor=await authorize(q);
    const input=parseSalesIntake(q.body);
    const {requestId,fullName,email,whatsapp,source,needs,summary,level}=input;
    const result=await transact(async c=>{
      await lockIdentityRegistry(c);
      const previous=await receipt(c,actor,requestId);
      const leadId=previous?.leadId??input.target?.leadId??randomUUID();
      return operation(c,actor.id,input,{leadId,kind},async()=>{
        if(level&&!servicing)invalid('intake_unavailable_level',409);
        const current=await preview(c,actor,input,candidates,true);
        const target=input.target;
        if(target){
          if(current.status!=='existing'||current.target.leadId!==target.leadId||
            current.target.revision!==target.revision||current.target.opportunityId!==target.opportunityId||
            current.target.opportunityRevision!==target.opportunityRevision)invalid('intake_changed',409);
        }else if(current.status!=='new')invalid('intake_duplicate',409);

        const currentStage=input.kind==='discussed'?'progress:discovery':'progress:unreached';
        let businessNumber=current.status==='existing'?current.businessNumber:undefined;
        if(!target){
          const submittedAt=new Date().toISOString();
          const profile={id:leadId,fullName,name:fullName,whatsapp,email,team:'sales',owner:actor.id,ownerChangedAt:submittedAt,
            submittedAt,currentStage,stageUpdatedAt:submittedAt,tier:'Unqualified',identityLifecycle:'independent',
            entryPoint:'sales_manual',manualIntake:{actor:actor.id,requestId,source}};
          businessNumber=(await c.query('INSERT INTO portal_leads(id,profile) VALUES(:p1,:p2)',[leadId,profile])).rows[0]?.business_number;
        }
        if(!businessNumber)throw Error('Missing customer number');
        const opportunityCreated=!!level&&!target?.opportunityId;
        const opportunityId=level?(target?.opportunityId??await createOpportunity(c,leadId,level)):null;
        let logId:string|null=null;
        if(summary.trim()){
          const contact=input.kind==='discussed'?{
            recordKind:'contact',channel:input.channel,contactDirection:input.contactDirection,connectStatus:'Connected',
            occurrenceMode:input.occurrenceMode,occurredAt:input.occurredAt,
          }:{recordKind:'internal'};
          const saved=await saveProgress(c,leadId,actor.id,{
            workflowVersion:3,requestId,expectedRevision:target?.revision??0,summary,...contact,
            ...(opportunityId?{opportunityLink:{id:opportunityId,revision:target?.opportunityRevision??0,...(opportunityCreated?{stage:currentStage}:{})}}:{}),
            ...(Object.keys(needs).length?{profileUpdates:needs,profileVersions:Object.fromEntries(Object.keys(needs).map(field=>[field,0]))}:{}),
          },p=>writable(actor,p),new Date(),'sales-intake');
          logId=saved.logId;
          if(!logId||(opportunityId&&saved.opportunity?.id!==opportunityId))throw Error('Incomplete intake progress');
        }
        // Contact and level alone do not identify the learner on an unlinked order.
        // Existing orders stay under the separate enrollment workflow.
        const result={businessNumber,logId,opportunityId,customerCreated:!target,opportunityCreated};
        const audit={leadId,requestId,...result};
        if(!target)await fact(c,leadId,'customer.manual.create',actor.id,{...audit,source,currentStage});
        await c.query('INSERT INTO portal_audit(actor,action,data) VALUES(:p1,:p2,:p3)',[actor.id,kind,audit]);
        auditLog(actor.id,kind,audit);
        return result;
      });
    });
    r.set('Cache-Control','no-store').json(result);
  }));
}
