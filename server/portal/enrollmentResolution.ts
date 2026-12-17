import {guestOrderEmail} from './enrollmentGuestAccess.ts';
import {requireEnrollmentCancellation} from './enrollmentCancellation.ts';
import {readEnrollmentAssistedAttribution} from './enrollmentAssistedAttribution.ts';
import {classOpeningMidnight,classFirstLessonLocal} from './enrollmentClassTimeSql.ts';
import type { Express, Request, Response } from 'express';
import type { Employee } from './identity.ts';
import { permittedRecord } from '../../src/utils/accessControl.ts';
import { isCrmManager } from '../../src/utils/crmOutreach.ts';
import { enrollmentClosureReason, enrollmentOrderStatus } from '../../src/utils/enrollmentOrderStatus.ts';
import { parseEnrollmentCancellation } from '../../src/utils/enrollmentCancellation.ts';
import { lockIdentityRegistry } from './identityConsolidation.ts';
import { createHash, randomUUID } from 'node:crypto';
import { invalid, operation } from './trustWorkflow.ts';
import { allowsEnrollment, reconcileWaitlist, takenSeats } from './enrollmentInterests.ts';
import { canSelectTransfer, enrollmentRefundEstimate } from '../../src/utils/enrollmentAftercare.ts';
import { activeLearnerOrder, convertLearnerWaitlist } from './enrollmentLearners.ts';
import { classOpeningNotices, orderNotice } from './enrollmentNotices.ts';
import { createEnrollmentTransferInvitation } from './enrollmentTransferOffers.ts';
import { readEnrollmentRules, readEnrollmentWorkCalendar } from './enrollmentRules.ts';
import { workingDayDeadline } from '../../src/utils/workCalendar.ts';
import { enrollmentRefundReceiptFunds } from './enrollmentPaymentCredits.ts';
import { adjustPendingEnrollmentRefund, queueEnrollmentRefund } from './paymentAnalytics.ts';
import { readEnrollmentOrderSalesAssistance } from './enrollmentAttribution.ts';

type Client={query:(sql:string,params?:unknown[])=>Promise<{rows:any[]}>};
type Handler=(q:Request,r:Response)=>Promise<unknown>;
type Actor=(q:Request)=>Promise<{id:string}>;
type RefundInstallment={reference:string;receiptReference:string;amount:number;returned:number};
type Context={
  wrap:(fn:Handler)=>(q:Request,r:Response)=>void; post:(path:string,fn:Handler)=>void;
  transact:(work:(c:Client)=>Promise<any>)=>Promise<any>; read:(work:(c:Client)=>Promise<any>)=>Promise<any>; session:(c:Client,q:Request)=>Promise<string>;
  lockOrder:(c:Client,id:string,email?:string)=>Promise<{order:any;cohort:any}>;
  lockClass:(c:Client,id:string)=>Promise<any>; expireSeats:(c:Client,id:string)=>Promise<void>;
  financeActor:Actor; supportActor:(q:Request)=>Promise<Employee>;
};

async function refundLedger(c:Client,id:string) {
  const entry=(await c.query(`SELECT expected,timing,DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%sZ') AS createdAt
    FROM enrollment_refund_cases WHERE order_id=:p1`,[id])).rows[0];
  if(!entry) return null;
  const installments:RefundInstallment[]=(await c.query(`SELECT p.reference,p.receipt_reference,p.amount,
    (SELECT COALESCE(SUM(b.amount),0) FROM enrollment_refund_returns b WHERE b.refund_reference=p.reference) AS returned
    FROM enrollment_refund_payments p WHERE p.order_id=:p1 ORDER BY p.created_at,p.reference`,[id])).rows.map(row=>({
      reference:String(row.reference),receiptReference:String(row.receipt_reference),amount:Number(row.amount),returned:Number(row.returned),
    }));
  const sent=installments.reduce((sum,row)=>sum+row.amount,0);
  const returned=installments.reduce((sum,row)=>sum+row.returned,0);
  return {installments,progress:{expected:Number(entry.expected),refunded:sent-returned,returned,
    requestedAt:entry.timing?.requestedAt??entry.createdAt,sendBy:entry.timing?.sendBy,timezone:entry.timing?.timezone}};
}

export async function enrollmentAftercareStatus(c:Client,id:string,includeRefund=true) {
  const invitations=(await c.query(`SELECT i.id,i.target_class_id,
    DATE_FORMAT(i.expires_at,'%Y-%m-%dT%H:%i:%sZ') AS expires_at_iso,
    CASE WHEN i.state='offered'
      AND LEAST(i.expires_at, ${classOpeningMidnight('e.')})<=UTC_TIMESTAMP(6)
      THEN 'expired' ELSE i.state END AS state,e.data
    FROM enrollment_transfer_invitations i JOIN enrollment_classes e ON e.id=i.target_class_id
    WHERE i.order_id=:p1 ORDER BY i.created_at DESC`,[id])).rows.map(row=>({
      id:row.id,targetClassId:row.target_class_id,expiresAt:row.expires_at_iso,
      state:row.state,level:row.data.level,format:row.data.format,period:row.data.period,batchNumber:row.data.batchNumber,teacherType:row.data.teacherType,timeZone:row.data.timeZone,firstLesson:row.data.firstLesson,schedule:row.data.schedule,
      weeklySchedule:row.data.weeklySchedule,minutes:row.data.minutes,sessions:row.data.sessions,
    }));
  const refund=includeRefund?await refundLedger(c,id):null;
  const transfers=(await c.query('SELECT source_class_id,target_class_id,created_at FROM enrollment_transfers WHERE order_id=:p1 ORDER BY created_at DESC',[id])).rows;
  return { invitations, transferHistory:transfers, refundProgress:refund?.progress??null };
}

const classId = (value:unknown) => typeof value==='string'&&/^[a-zA-Z0-9-]{1,64}$/.test(value);
const reference = (value:unknown) => typeof value==='string' && value.trim() && value.length<=120 ? value.trim().toUpperCase() : null;
const mayDecideRefund=(actor:Employee)=>Boolean(isCrmManager(actor)&&permittedRecord(actor,{},'crm.read')&&permittedRecord(actor,{},'crm.followup'));
const endable = ['awaiting_payment','proof_review','partial','paid','recovered'];
function sameClass(actual:string, expected:unknown) {
  if(actual!==expected) invalid('enrollment_aftercare_conflict',409);
}

export function mountEnrollmentResolution(app:Express,ctx:Context) {
  const {wrap,post,transact,read,session,lockOrder,lockClass,expireSeats,financeActor,supportActor}=ctx;
  const learner='/api/enrollment/orders/:id';
  const staff='/api/crm/enrollment/aftercare';
  async function target(c:Client,source:any,order:any,to:string,invitationId?:string) {
    if (!canSelectTransfer(order,source)||source.id===to) invalid('enrollment_transfer_unavailable',409);
    const next=await lockClass(c,to);
    await expireSeats(c,to);
    const ownHold=invitationId && (await c.query("SELECT id FROM enrollment_transfer_invitations WHERE id=:p1 AND state='offered' AND expires_at>UTC_TIMESTAMP(6)",[invitationId])).rows[0];
    if(invitationId&&!ownHold) invalid('enrollment_invitation_expired',409);
    if (!allowsEnrollment(next)||next.data.level!==source.data.level||next.data.format!==source.data.format||
        // A live invitation already occupies a seat. Accepting it does not
        // increase occupancy, even if sales admitted an additional learner.
        (!ownHold&&await takenSeats(c,to)>=next.data.capacity)) invalid('enrollment_transfer_unavailable',409);
    if(await activeLearnerOrder(c,to,order.email,order.data.name)) invalid('enrollment_already_has_seat',409);
    return next;
  }
  async function releaseInvites(c:Client,orderId:string,keep?:string) {
    const {rows}=await c.query("SELECT target_class_id FROM enrollment_transfer_invitations WHERE order_id=:p1 AND state='offered' AND id<>:p2",[orderId,keep||'']);
    await c.query("UPDATE enrollment_transfer_invitations SET state='released' WHERE order_id=:p1 AND state='offered' AND id<>:p2",[orderId,keep||'']);
    for(const id of [...new Set(rows.map(row=>String(row.target_class_id)))].sort()) {
      const affected=await lockClass(c,id);
      await expireSeats(c,id);
      await reconcileWaitlist(c,affected,await takenSeats(c,id));
    }
  }

  async function manager(q:Request) {
    const actor=await supportActor(q);
    if(!mayDecideRefund(actor))invalid('enrollment_support_forbidden',403);
    return actor;
  }
  async function authorizeInvitation(c:Client,actor:Employee,id:string,protect=false) {
    if(mayDecideRefund(actor))return;
    if(protect)await lockIdentityRegistry(c);
    const customer=(await c.query(`SELECT canonical.profile FROM enrollment_customer_records r
      JOIN portal_leads l ON l.id=r.lead_id
      JOIN portal_leads canonical ON canonical.id=COALESCE(NULLIF(l.profile->>'$.identityMergedInto','null'),l.id)
      WHERE r.kind='order' AND r.record_id=:p1`+(protect?' FOR SHARE':''),[id])).rows[0]?.profile;
    if(!customer||customer.owner!==actor.id||customer.identityLifecycle==='pending'||
      !permittedRecord(actor,customer,'crm.read')||!permittedRecord(actor,customer,'crm.followup'))
      invalid('enrollment_support_forbidden',403);
  }

  // A result belongs to the original staff member, order, and command.
  async function operationResult(c:Client,q:Request,actor:{id:string},kind:string) {
    const id=String(q.params.id), requestId=String(q.params.requestId);
    if(!classId(id)||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestId))
      invalid('enrollment_result_missing',404);
    const result=(await c.query('SELECT result FROM crm_operations WHERE actor=:p1 AND request_id=:p2',
      [actor.id,requestId])).rows[0]?.result;
    if(result?.leadId!=='enrollment:'+id||result?.operationKind!==kind)
      invalid('enrollment_result_missing',404);
    return {orderId:id,requestId,operationKind:kind,
      ...(kind==='enrollment.transfer.invite'?{replyBy:result.replyBy}:{}),
    };
  }
  app.get('/api/crm/enrollment/finance/:id/results/:operation/:requestId',wrap(async(q,r)=>{
    const actor=await financeActor(q);
    const operations={receipts:'enrollment.receipt',refunds:'enrollment.refund.payment','refund-returns':'enrollment.refund.return'} as const;
    const name=String(q.params.operation);
    if(!Object.hasOwn(operations,name))invalid('enrollment_result_missing',404);
    const result=await read(c=>operationResult(c,q,actor,operations[name as keyof typeof operations]));
    r.set('Cache-Control','no-store').json(result);
  }));
  app.get(staff+'/:id/results/:operation/:requestId',wrap(async(q,r)=>{
    const name=String(q.params.operation);
    if(name!=='invitations'&&name!=='refund'&&name!=='end')invalid('enrollment_result_missing',404);
    const actor=name==='invitations'?await supportActor(q):await manager(q);
    const result=await read(async c=>{
      if(name==='invitations')await authorizeInvitation(c,actor,String(q.params.id));
      return operationResult(c,q,actor,name==='invitations'?'enrollment.transfer.invite':name==='end'?'enrollment.order.end':'enrollment.refund.intake');
    });
    r.set('Cache-Control','no-store').json(result);
  }));

  post(learner+'/cancel',async(q,r)=>{
    const id=String(q.params.id);
    const result=await transact(async c=>{
      let access=await guestOrderEmail(c,q);
      const {order,cohort}=await lockOrder(c,id,access.email);
      access=await guestOrderEmail(c,q,order.email,true);
      if(enrollmentClosureReason(order.state,order.data?.closureReason)==='learner_cancelled')
        return {orderId:id,state:'ended',closureReason:'learner_cancelled'};
      await requireEnrollmentCancellation(c,order,cohort.state);
      if(q.body?.notTransferred!==true)invalid('enrollment_cancel_transfer_confirmation_required');
      const cancellation=parseEnrollmentCancellation(q.body);
      if(!cancellation)invalid('enrollment_cancel_reason_invalid');
      await c.query(`UPDATE enrollment_orders SET state='ended',data=JSON_SET(data,'$.closureReason','learner_cancelled'),
        activity_at=UTC_TIMESTAMP(6),upload_id=NULL,upload_expires_at=NULL WHERE id=:p1`,[id]);
      await releaseInvites(c,id);
      await reconcileWaitlist(c,cohort,await takenSeats(c,cohort.id));
      await c.query("INSERT INTO portal_audit(actor,action,data) VALUES('learner','enrollment.order.cancel',:p1)",
        [{orderId:id,classId:cohort.id,closureReason:'learner_cancelled',authorization:access.verified?'email_session':'guest_order',notTransferred:true,cancellation}]);
      await orderNotice(c,'order_cancelled',id);
      return {orderId:id,state:'ended',closureReason:'learner_cancelled'};
    });
    r.json(result);
  });

  app.get(staff,wrap(async (q,r)=>{
    const actor=await supportActor(q);
    const all=mayDecideRefund(actor);
    if(!all&&(!permittedRecord(actor,{owner:actor.id},'crm.read')||!permittedRecord(actor,{owner:actor.id},'crm.followup')))
      invalid('enrollment_support_forbidden',403);
    const scope=q.query.scope;
    if(scope!==undefined&&(typeof scope!=='string'||!['transfer','refund','records'].includes(scope)))invalid('enrollment_support_invalid_scope');
    if(scope==='refund'&&!all)invalid('enrollment_support_forbidden',403);
    const search=typeof q.query.q==='string'?q.query.q.trim().slice(0,120).toLowerCase():'';
    const selectedClass=typeof q.query.classId==='string'?q.query.classId:'';
    if(selectedClass&&!classId(selectedClass))invalid('enrollment_support_invalid_class');
    const offset=Math.max(0,Math.min(1_000_000,Math.floor(Number(q.query.offset)||0)));
    const pageSize=30;
    const progress=typeof q.query.progress==='string'?q.query.progress:'';
    const progressOptions=scope==='transfer'?['awaiting_reply','ready_to_invite']:
      scope==='refund'?['refunding','refunded']:
      scope==='records'?['awaiting_payment','proof_review','partial','paid','paid_cancelled','closed']:[];
    const statusFilter=progressOptions.includes(progress)?progress:'';
    const quick=typeof q.query.aftercare==='string'?q.query.aftercare:'';
    const quickFilter=['ready_to_invite','awaiting_reply','refunding','refunded'].includes(quick)?quick:'';
    if(['refunding','refunded'].includes(quickFilter)&&!all)invalid('enrollment_support_forbidden',403);

    const rows=await read(async c=>(await c.query(`SELECT ranked.* FROM (
      SELECT scoped.*,COUNT(*) OVER() AS total,
        ROW_NUMBER() OVER(ORDER BY CASE WHEN :p5='transfer' AND scoped.reply_by IS NULL THEN 0 ELSE 1 END,
          CASE WHEN :p5='transfer' OR :p9='awaiting_reply' THEN scoped.reply_by END,scoped.created_at DESC,scoped.id) AS position
      FROM (
        SELECT o.id,o.class_id,o.received,o.price,o.state,o.data,e.state AS class_state,e.data AS class_data,e.first_lesson_at,
          o.created_at,EXISTS(SELECT 1 FROM enrollment_class_openings g WHERE g.class_id=e.id) AS opened,
          EXISTS(SELECT 1 FROM enrollment_transfers x WHERE x.order_id=o.id) AS transferred,
          (e.state='cancelled' AND o.state IN ('paid','recovered') AND o.received>=o.price) AS can_transfer,
          (SELECT MAX(LEAST(i.expires_at,${classOpeningMidnight('target.')}))
            FROM enrollment_transfer_invitations i JOIN enrollment_classes target ON target.id=i.target_class_id
            WHERE i.order_id=o.id AND i.state='offered'
              AND LEAST(i.expires_at,${classOpeningMidnight('target.')})>UTC_TIMESTAMP(6)) AS reply_by
        FROM enrollment_orders o JOIN enrollment_classes e ON e.id=o.class_id
        LEFT JOIN enrollment_customer_records link ON link.kind='order' AND link.record_id=o.id
        LEFT JOIN portal_leads existing ON existing.id=link.lead_id
        LEFT JOIN portal_leads canonical ON canonical.id=COALESCE(NULLIF(existing.profile->>'$.identityMergedInto','null'),existing.id)
        WHERE ( :p1=1 OR (canonical.profile->>'$.owner'=:p2
          AND COALESCE(canonical.profile->>'$.identityLifecycle','')<>'pending'
          AND e.state='cancelled' AND o.state IN ('paid','recovered') AND o.received>=o.price))
          AND (:p3='' OR o.class_id=:p3)
          AND (:p4='' OR LOCATE(:p4,LOWER(CONCAT_WS(' ',o.id,o.data->>'$.name',e.id,e.data->>'$.level',e.data->>'$.schedule',DATE_FORMAT(${classFirstLessonLocal('e.')},'%Y-%m-%d'))))>0)
          AND (:p5<>'' OR o.state IN ('awaiting_payment','proof_review','partial','paid','recovered')
            OR (o.received>0 AND o.state IN ('expired','ended')))
      ) scoped
      WHERE (:p5<>'transfer' OR scoped.can_transfer=1)
        AND (:p5<>'refund' OR scoped.state IN ('refunding','refunded'))
        AND (:p9=''
          OR (:p9='ready_to_invite' AND scoped.can_transfer=1 AND scoped.reply_by IS NULL)
          OR (:p9='awaiting_reply' AND scoped.can_transfer=1 AND scoped.reply_by IS NOT NULL)
          OR (:p9 IN ('refunding','refunded') AND scoped.state=:p9))
        AND (:p6='' OR (:p6='awaiting_reply' AND scoped.reply_by IS NOT NULL)
          OR (:p6='ready_to_invite' AND scoped.reply_by IS NULL)
          OR (:p6='closed' AND scoped.state IN ('expired','ended'))
          OR (:p6='paid_cancelled' AND scoped.class_state='cancelled' AND scoped.state IN ('paid','recovered'))
          OR (:p6='paid' AND scoped.class_state<>'cancelled' AND scoped.state IN ('paid','recovered'))
          OR (:p6 NOT IN ('paid','paid_cancelled') AND scoped.state=:p6))
      ) ranked WHERE ranked.position>:p8 AND ranked.position<=:p8+:p7 ORDER BY ranked.position`,[Number(all),actor.id,selectedClass,search,String(scope??''),
        statusFilter,
        scope===undefined?100:pageSize,offset,quickFilter])).rows);
    const orders=rows.map(o=>({id:o.id,classId:o.class_id,name:o.data.name,received:Number(o.received),opened:Number(o.opened)===1,
      level:o.class_data.level,format:o.class_data.format,period:o.class_data.period,teacherType:o.class_data.teacherType,timeZone:o.class_data.timeZone,firstLesson:o.class_data.firstLesson,schedule:o.class_data.schedule,
      firstLessonAt:o.first_lesson_at,status:enrollmentOrderStatus(o.state,o.class_state),replyBy:o.reply_by,transferred:Number(o.transferred)===1,
      closureReason:enrollmentClosureReason(o.state,o.data?.closureReason),canInvite:canSelectTransfer(o,{state:o.class_state}),
      priorityRequested:o.data.priority===true,canEnd:all&&endable.includes(o.state),
      canRefund:all&&Number(o.received)>0&&!['refunding','refunded'].includes(o.state)}));
    r.set('Cache-Control','no-store').json({orders,total:Number(rows[0]?.total??0),pageSize,canReviewRefunds:all});
  }));
  app.get(staff+'/:id',wrap(async(q,r)=>{
    const actor=await supportActor(q), id=String(q.params.id), all=mayDecideRefund(actor);
    const details=await read(async c=>{
      const order=(await c.query(`SELECT o.state,o.received,o.price,o.class_id,o.data,e.state AS class_state
        FROM enrollment_orders o JOIN enrollment_classes e ON e.id=o.class_id WHERE o.id=:p1`,[id])).rows[0];
      if(!order)invalid('enrollment_order_not_found',404);
      if(!all){
        if(!canSelectTransfer(order,{state:order.class_state}))invalid('enrollment_support_forbidden',403);
        await authorizeInvitation(c,actor,id);
      }
      const aftercare=await enrollmentAftercareStatus(c,id,false);
      const classes=(await c.query(`SELECT e.id,e.data->>'$.level' AS level,e.data->>'$.format' AS format,
          e.data->>'$.period' AS period,e.data->>'$.firstLesson' AS firstLesson,e.data->>'$.timeZone' AS timeZone,e.data->>'$.teacherType' AS teacherType,e.first_lesson_at AS firstLessonAt
        FROM enrollment_classes e
        WHERE e.id IN (SELECT i.target_class_id FROM enrollment_transfer_invitations i WHERE i.order_id=:p1)
          OR e.id IN (SELECT x.source_class_id FROM enrollment_transfers x WHERE x.order_id=:p1)
          OR e.id IN (SELECT x.target_class_id FROM enrollment_transfers x WHERE x.order_id=:p1)`,[id])).rows;
      const salesAssistance=await readEnrollmentOrderSalesAssistance(c,id);
      const assistedAttribution=await readEnrollmentAssistedAttribution(c,id);
      if(!all)return {...aftercare,classes,salesAssistance,assistedAttribution};
      const refund=await refundLedger(c,id);
      const receipts=(await c.query(`SELECT amount,settled_at AS settledAt FROM enrollment_receipts
        WHERE order_id=:p1 ORDER BY settled_at,reference`,[id])).rows.map(row=>({amount:Number(row.amount),settledAt:row.settledAt}));
      return {...aftercare,classes,salesAssistance,assistedAttribution,receipts,refundProgress:refund?.progress??null,
        refundPayments:refund?.installments.map(row=>({amount:row.amount,returned:row.returned}))??[],
        creditIn:Number(order.data.creditIn??0),creditOut:Number(order.data.creditOut??0),
        canEnd:endable.includes(order.state),canRefund:Number(order.received)>0&&!['refunding','refunded'].includes(order.state)};
    });
    r.set('Cache-Control','no-store').json(details);
  }));
  app.get('/api/crm/enrollment/finance/:id/refund-details',wrap(async(q,r)=>{
    await financeActor(q);
    const id=String(q.params.id);
    const data=await read(async c=>{
      const ledger=await refundLedger(c,id);
      if(!ledger) invalid('enrollment_refund_unavailable',404);
      const receipts=(await enrollmentRefundReceiptFunds(c,id)).filter(row=>Number(row.amount)>0).map(row=>({
          reference:row.reference,
          account:row.account,
          remaining:Number(row.amount)-effectiveRefundForReceipt(ledger.installments,row.reference),
        }));
      return {...ledger,receipts};
    });
    r.set('Cache-Control','no-store').json(data);
  }));

  post(learner+'/priority',async(q,r)=>{
    const id=String(q.params.id);
    const result=await transact(async c=>{
      const email=await session(c,q);
      const {order,cohort}=await lockOrder(c,id,email);
      sameClass(cohort.id,q.body?.classId);
      if(!canSelectTransfer(order,cohort)) invalid('enrollment_priority_unavailable',409);
      if(order.data.priority!==true){
        await c.query("UPDATE enrollment_orders SET data=JSON_SET(data,'$.priority',CAST('true' AS JSON)),activity_at=UTC_TIMESTAMP(6) WHERE id=:p1",[id]);
        await c.query("INSERT INTO portal_audit(actor,action,data) VALUES(:p1,'enrollment.priority.enable',:p2)",
          ['learner:'+createHash('sha256').update(email).digest('hex'),{orderId:id,classId:cohort.id}]);
      }
      return {priorityRequested:true};
    });
    r.json(result);
  });

  post(staff+'/:id/invitations',async(q,r)=>{
    const actor=await supportActor(q);
    const id=String(q.params.id);
    const to=q.body?.targetClassId;
    if(!classId(to)) invalid('enrollment_invalid_transfer');
    const result=await transact(async c=>{
      const {order,cohort}=await lockOrder(c,id);
      return operation(c,actor.id,q.body,{leadId:'enrollment:'+id,kind:'enrollment.transfer.invite',authorize:async()=>authorizeInvitation(c,await supportActor(q),id)},async()=>{
        sameClass(cohort.id,q.body.classId);
        const existing=(await c.query(`SELECT i.id FROM enrollment_transfer_invitations i JOIN enrollment_classes e ON e.id=i.target_class_id
          WHERE i.order_id=:p1 AND i.state='offered'
            AND LEAST(i.expires_at, ${classOpeningMidnight('e.')})>UTC_TIMESTAMP(6)
          FOR UPDATE OF i`,[id])).rows[0];
        if(existing) invalid('enrollment_active_invitation',409);
        const next=await target(c,cohort,order,to);
        await authorizeInvitation(c,actor,id,true);
        const invitation=await createEnrollmentTransferInvitation(c,id,cohort.id,next,actor.id);
        if(!invitation) invalid('enrollment_transfer_unavailable',409);
        return invitation;
      });
    });
    r.json(result);
  });

  post(learner+'/transfer',async(q,r)=>{
    const id=String(q.params.id);
    const {targetClassId,invitationId,decision}=q.body || {};
    if(!classId(targetClassId)||!['accept','decline'].includes(decision)||
      (invitationId!==undefined&&(typeof invitationId!=='string'||!/^[a-f0-9-]{36}$/.test(invitationId)))||
      (decision==='decline'&&!invitationId)) invalid('enrollment_invalid_transfer');
    const result=await transact(async c=>{
      const email=await session(c,q);
      const actor='learner:'+createHash('sha256').update(email).digest('hex');
      return operation(c,actor,q.body,{leadId:'enrollment:'+id,kind:'enrollment.transfer.respond'},async()=>{
        const {order,cohort}=await lockOrder(c,id,email);
        sameClass(cohort.id,q.body.classId);
        if (!canSelectTransfer(order,cohort)) invalid('enrollment_transfer_unavailable',409);
        if(invitationId){
          const invite=(await c.query(`SELECT i.id FROM enrollment_transfer_invitations i JOIN enrollment_classes e ON e.id=i.target_class_id
            WHERE i.id=:p1 AND i.order_id=:p2 AND i.source_class_id=:p3 AND i.target_class_id=:p4 AND i.state='offered'
              AND LEAST(i.expires_at, ${classOpeningMidnight('e.')})>UTC_TIMESTAMP(6)
            FOR UPDATE OF i`,[invitationId,id,cohort.id,targetClassId])).rows[0];
          if(!invite) invalid('enrollment_invitation_expired',409);
        }
        if(decision==='decline'){
          const next=await lockClass(c,targetClassId);
          await c.query("UPDATE enrollment_transfer_invitations SET state='declined' WHERE id=:p1",[invitationId]);
          await c.query('UPDATE enrollment_orders SET activity_at=UTC_TIMESTAMP(6) WHERE id=:p1',[id]);
          await expireSeats(c,next.id);
          await reconcileWaitlist(c,next,await takenSeats(c,next.id));
          return { classId:cohort.id,decision };
        }
        const next=await target(c,cohort,order,targetClassId,invitationId);
        if(invitationId) await c.query("UPDATE enrollment_transfer_invitations SET state='accepted' WHERE id=:p1",[invitationId]);
        await releaseInvites(c,id,invitationId);
        await c.query('UPDATE enrollment_orders SET class_id=:p1,activity_at=UTC_TIMESTAMP(6) WHERE id=:p2',[next.id,id]);
        await convertLearnerWaitlist(c,next.id,email,order.data.name,id);
        await c.query(`INSERT INTO enrollment_transfers(id,order_id,source_class_id,target_class_id,invitation_id,created_at)
          VALUES(:p1,:p2,:p3,:p4,:p5,UTC_TIMESTAMP(6))`,[randomUUID(),id,cohort.id,next.id,invitationId??null]);
        const paid=(await c.query("SELECT COUNT(*) AS count FROM enrollment_orders WHERE class_id=:p1 AND state IN ('paid','recovered')",[next.id])).rows[0].count;
        if(Number(paid)>=next.data.minimumPaid){
          const opened=(await c.query('SELECT class_id FROM enrollment_class_openings WHERE class_id=:p1',[next.id])).rows[0];
          await c.query('INSERT INTO enrollment_class_openings(class_id,opened_at) VALUES(:p1,UTC_TIMESTAMP(6)) ON DUPLICATE KEY UPDATE class_id=class_id',[next.id]);
          if(!opened) await classOpeningNotices(c,next);
        }
        await reconcileWaitlist(c,next,await takenSeats(c,next.id));
        return {classId:next.id,decision};
      });
    });
    r.json(result);
  });

  post(staff+'/:id/end',async(q,r)=>{
    const actor=await manager(q);
    const id=String(q.params.id);
    const reason=q.body?.reason;
    if(typeof reason!=='string'||!reason.trim()||reason.length>1000) invalid('enrollment_end_reason_required');
    const result=await transact(c=>operation(c,actor.id,q.body,{leadId:'enrollment:'+id,kind:'enrollment.order.end',authorize:()=>manager(q)},async()=>{
      const {order,cohort}=await lockOrder(c,id);
      sameClass(cohort.id,q.body.classId);
      if(!endable.includes(order.state)) invalid('enrollment_end_unavailable',409);
      await c.query("UPDATE enrollment_orders SET state='ended',activity_at=UTC_TIMESTAMP(6),upload_id=NULL,upload_expires_at=NULL WHERE id=:p1",[id]);
      await releaseInvites(c,id);
      await reconcileWaitlist(c,cohort,await takenSeats(c,cohort.id));
      await c.query("INSERT INTO portal_audit(actor,action,data) VALUES(:p1,'enrollment.order.end',:p2)",
        [actor.id,{orderId:id,classId:cohort.id,previousState:order.state,reason:reason.trim()}]);
      return {orderId:id,state:'ended'};
    }));
    r.json(result);
  });

  post(staff+'/:id/refund',async(q,r)=>{
    const actor=await manager(q);
    const id=String(q.params.id);
    const {reason,delivered,special,requestedAt}=q.body || {};
    if(typeof reason!=='string'||!reason.trim()||reason.length>1000||!Number.isSafeInteger(delivered)||delivered<0||typeof special!=='boolean') invalid('enrollment_invalid_refund');
    const clock=new Date();
    const requested=requestedAt===undefined?clock:typeof requestedAt==='string'&&/(Z|[+-]\d{2}:\d{2})$/.test(requestedAt)?new Date(requestedAt):null;
    if(!requested||!Number.isFinite(requested.getTime())||requested>clock)invalid('enrollment_invalid_refund_request_time');
    const result=await transact(c=>operation(c,actor.id,q.body,{leadId:'enrollment:'+id,kind:'enrollment.refund.intake',authorize:()=>manager(q)},async()=>{
      const {order,cohort}=await lockOrder(c,id);
      sameClass(cohort.id,q.body.classId);
      const opened=(await c.query('SELECT class_id FROM enrollment_class_openings WHERE class_id=:p1',[cohort.id])).rows[0];
      if (opened && !special) invalid('enrollment_refund_special_required',409);
      if (Number(order.received)<=0||['refunded','refunding'].includes(order.state)||delivered>cohort.data.sessions||(!opened&&delivered>0))
        invalid('enrollment_refund_unavailable',409);
      const expected=enrollmentRefundEstimate({price:order.price,received:Number(order.received),refunded:0,transferred:0,sessions:cohort.data.sessions,delivered});
      const rules=await readEnrollmentRules(c);
      const calendar=await readEnrollmentWorkCalendar(c);
      const sendBy=workingDayDeadline(requested,rules.refundBusinessDays,calendar);
      const timing={requestedAt:requested.toISOString(),sendBy,timezone:calendar.timezone};
      await c.query(`INSERT INTO enrollment_refund_cases(order_id,class_id,actor,reason,delivered_sessions,expected,timing,created_at)
        VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7,UTC_TIMESTAMP(6))`,[id,cohort.id,actor.id,reason.trim(),delivered,expected,timing]);
      await c.query('UPDATE enrollment_orders SET state=:p1,activity_at=UTC_TIMESTAMP(6),upload_id=NULL,upload_expires_at=NULL WHERE id=:p2',[expected>0?'refunding':'refunded',id]);
      await releaseInvites(c,id);
      await reconcileWaitlist(c,cohort,await takenSeats(c,cohort.id));
      await orderNotice(c,'refund_accepted',id,undefined,{expected,sendBy:expected>0?sendBy:undefined});
      return {orderId:id,expected,sendBy};
    }));
    r.json(result);
  });

  post('/api/crm/enrollment/finance/:id/refunds',async(q,r)=>{
    const actor=await financeActor(q);
    const id=String(q.params.id);
    const original=reference(q.body?.receiptReference);
    const returned=reference(q.body?.reference);
    const amount=q.body?.amount;
    if(!original||!returned||original===returned||!Number.isSafeInteger(amount)||amount<1||amount>1_000_000_000) invalid('enrollment_invalid_refund');
    const result=await transact(c=>operation(c,actor.id,q.body,{leadId:'enrollment:'+id,kind:'enrollment.refund.payment',authorize:()=>financeActor(q)},async()=>{
      const {order,cohort}=await lockOrder(c,id);
      const ledger=await refundLedger(c,id);
      if(!ledger || order.state!=='refunding') invalid('enrollment_refund_unavailable',409);
      const initial=(await enrollmentRefundReceiptFunds(c,id)).find(row=>row.reference===original&&Number(row.amount)>0);
      if(!initial) invalid('enrollment_refund_wrong_receipt',409);
      const {expected,refunded}=ledger.progress;
      if(ledger.installments.some(row=>row.reference===returned)) invalid('enrollment_duplicate_refund',409);
      const cumulative=refunded+amount;
      if(cumulative>expected||effectiveRefundForReceipt(ledger.installments,original)+amount>Number(initial.amount))
        invalid('enrollment_refund_amount_exceeds',409);
      const recordedAt=new Date();
      try{
        await c.query(`INSERT INTO enrollment_refund_payments(reference,receipt_reference,order_id,amount,actor,created_at)
          VALUES(:p1,:p2,:p3,:p4,:p5,:p6)`,[returned,original,id,amount,actor.id,recordedAt]);
      }catch(error:any){if(error.code==='ER_DUP_ENTRY') invalid('enrollment_duplicate_refund',409);throw error;}
      await queueEnrollmentRefund(c,{orderId:id,courseId:cohort.course_id,amount,occurredAt:recordedAt,reference:returned});
      if(cumulative===expected) await c.query("UPDATE enrollment_orders SET state='refunded',activity_at=UTC_TIMESTAMP(6) WHERE id=:p1",[id]);
      await orderNotice(c,'refund_recorded',id,'payment-'+createHash('sha256').update(returned).digest('hex'),{installment:amount,refunded:cumulative,expected});
      return {orderId:id,refunded:cumulative,expected};
    }));
    r.json(result);
  });

  post('/api/crm/enrollment/finance/:id/refund-returns',async(q,r)=>{
    const actor=await financeActor(q);
    const id=String(q.params.id);
    const refundReference=reference(q.body?.refundReference);
    const bankReturn=reference(q.body?.reference);
    const amount=q.body?.amount;
    if(!refundReference||!bankReturn||refundReference===bankReturn||!Number.isSafeInteger(amount)||amount<1||amount>1_000_000_000)
      invalid('enrollment_invalid_refund_return');
    const result=await transact(c=>operation(c,actor.id,q.body,{leadId:'enrollment:'+id,kind:'enrollment.refund.return',authorize:()=>financeActor(q)},async()=>{
      const {order}=await lockOrder(c,id);
      const ledger=await refundLedger(c,id);
      if(!ledger||!['refunding','refunded'].includes(order.state)) invalid('enrollment_refund_unavailable',409);
      if((await c.query('SELECT reference FROM enrollment_refund_returns WHERE reference=:p1',[bankReturn])).rows[0])
        invalid('enrollment_duplicate_refund_return',409);
      const payment=ledger.installments.find(row=>row.reference===refundReference);
      if(!payment) invalid('enrollment_refund_wrong_payment',409);
      if(amount>payment.amount-payment.returned) invalid('enrollment_refund_return_amount_exceeds',409);
      try{
        await c.query(`INSERT INTO enrollment_refund_returns(reference,refund_reference,amount,actor,created_at)
          VALUES(:p1,:p2,:p3,:p4,UTC_TIMESTAMP(6))`,[bankReturn,refundReference,amount,actor.id]);
      }catch(error:any){if(error.code==='ER_DUP_ENTRY') invalid('enrollment_duplicate_refund_return',409);throw error;}
      await adjustPendingEnrollmentRefund(c,id,refundReference,payment.amount-payment.returned-amount);
      await c.query("UPDATE enrollment_orders SET state='refunding',activity_at=UTC_TIMESTAMP(6) WHERE id=:p1",[id]);
      return {orderId:id,refunded:ledger.progress.refunded-amount,expected:ledger.progress.expected};
    }));
    r.json(result);
  });
}

function effectiveRefundForReceipt(installments:RefundInstallment[],reference:string) {
  return installments.reduce((sum,row)=>row.receiptReference===reference?sum+row.amount-row.returned:sum,0);
}
