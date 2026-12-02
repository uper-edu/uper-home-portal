import type {Request, Response} from 'express';
import {academicManagePermission} from '../../src/utils/accessControl.ts';
import {classPaymentClock} from './enrollmentClassTimeSql.ts';
import {invalid, operation} from './trustWorkflow.ts';
import {reconcileWaitlist, takenSeats} from './enrollmentInterests.ts';
import {markPriorityTransfersOnCancellation} from './enrollmentTransferOffers.ts';
import {orderNotice} from './enrollmentNotices.ts';
import type {Employee} from './identity.ts';

type Client = {query:(sql:string,args?:unknown[])=>Promise<{rows:any[]}>};
type Route = (q:Request,r:Response)=>Promise<unknown>;
type Cohort = {id:string;state:string;revision:number|string;data:any;accepting?:unknown;course_active?:unknown};

/**
 * Class lifecycle actions belong to academic management, so they stay available while learner
 * enrollment is switched off. Learner notices are only delivered by the enrollment service; when it
 * is off, a class whose orders would need a cancellation notice is refused instead of queueing one
 * that could be sent much later.
 */
export function mountEnrollmentClassActions({post,staff,transact,lockClass,servicing}:{
  post:(path:string,handler:Route)=>void;
  staff:(q:Request,permission:string)=>Promise<Employee>;
  transact:(work:(c:Client)=>Promise<any>)=>Promise<any>;
  lockClass:(c:Client,id:string)=>Promise<Cohort>;
  servicing:boolean;
}) {
  post('/api/crm/enrollment/classes/:id/recruitment',async(q,r)=>{
    const actor=await staff(q,academicManagePermission);
    const id=String(q.params.id);
    const {paused,revision}=q.body??{};
    if(typeof paused!=='boolean'||!Number.isSafeInteger(revision)||revision<1) invalid('enrollment_class_invalid');
    const result=await transact(c=>operation(c,actor.id,q.body,
      {leadId:'class:'+id,kind:'enrollment.class.recruitment',authorize:()=>staff(q,academicManagePermission)},async()=>{
        const cohort=await lockClass(c,id);
        if(cohort.state!=='published'||Number(cohort.revision)!==revision) invalid('enrollment_class_conflict',409);
        const pausedAt=cohort.data.recruitmentPausedAt;
        if(Boolean(pausedAt)===paused) return {classId:id,paused,revision};
        if(paused){
          await c.query(`UPDATE enrollment_classes SET revision=revision+1,updated_at=UTC_TIMESTAMP(6),
            data=JSON_SET(data,'$.recruitmentPausedAt',DATE_FORMAT(UTC_TIMESTAMP(6),'%Y-%m-%d %H:%i:%s.%f')) WHERE id=:p1`,[id]);
        }else{
          await c.query(`UPDATE enrollment_orders o JOIN enrollment_classes b ON b.id=o.class_id
            SET o.payment_due_at=TIMESTAMPADD(MICROSECOND,
              GREATEST(0,TIMESTAMPDIFF(MICROSECOND,${classPaymentClock('b.')},UTC_TIMESTAMP(6))),o.payment_due_at)
            WHERE o.class_id=:p1 AND o.state IN ('awaiting_payment','proof_review','partial')
              AND o.received<o.price AND o.payment_due_at>=${classPaymentClock('b.')}`,[id]);
          await c.query(`UPDATE enrollment_classes SET revision=revision+1,updated_at=UTC_TIMESTAMP(6),
            data=JSON_REMOVE(data,'$.recruitmentPausedAt') WHERE id=:p1`,[id]);
        }
        await c.query("INSERT INTO portal_audit(actor,action,data) VALUES(:p1,'enrollment.class.recruitment',:p2)",[actor.id,{classId:id,paused}]);
        return {classId:id,paused,revision:revision+1};
      }));
    r.json(result);
  });

  post('/api/crm/enrollment/classes/:id/cancel', async (q,r) => {
    const actor=await staff(q,academicManagePermission);
    const id=String(q.params.id);
    const result=await transact(c=>operation(c,actor.id,q.body,
      {leadId:'class:'+id,kind:'enrollment.class.cancel',authorize:()=>staff(q,academicManagePermission)},async()=>{
        const cohort=await lockClass(c,id);
        if(cohort.state==='cancelled') return {classId:id,state:'cancelled'};
        const confirmed=(await c.query('SELECT class_id FROM enrollment_class_openings WHERE class_id=:p1',[id])).rows[0];
        if(cohort.state!=='published'||confirmed) invalid('enrollment_class_cannot_cancel',409);
        // Orders outside these closed states still hold a learner who must receive the cancellation notice.
        if(!servicing&&(await c.query("SELECT id FROM enrollment_orders WHERE class_id=:p1 AND state NOT IN ('expired','ended','refunding','refunded') LIMIT 1",[id])).rows.length)
          invalid('enrollment_class_cancel_needs_service',409);
        await c.query("UPDATE enrollment_classes SET state='cancelled',revision=revision+1,updated_at=UTC_TIMESTAMP(6),data=JSON_REMOVE(data,'$.recruitmentPausedAt') WHERE id=:p1",[id]);
        await markPriorityTransfersOnCancellation(c,id);
        await reconcileWaitlist(c,{...cohort,state:'cancelled'} as Parameters<typeof reconcileWaitlist>[1],await takenSeats(c,id));
        await c.query("INSERT INTO portal_audit(actor,action,data) VALUES(:p1,'enrollment.class.cancel',:p2)",[actor.id,{classId:id}]);
        const orders=(await c.query("SELECT id FROM enrollment_orders WHERE class_id=:p1 AND state NOT IN ('expired','ended','refunding','refunded')",[id])).rows;
        for(const row of orders) await orderNotice(c,'class_cancelled',row.id,id);
        return {classId:id,state:'cancelled'};
      }));
    r.json(result);
  });
}
