import {reportFailure,failureDetails} from '../failures.ts';
import {scheduleWhatsApp} from './whatsappWorker.ts';
import {dispatchConsultationServices} from './consultationDelivery.ts';
import {readSalesDaily} from './salesDailyReport.ts';
import {pageSalesDaily} from '../../src/utils/salesDailyReport.ts';
import {readDashboardFilters} from '../../src/utils/crmOperationsDashboard.ts';
import {dispatchMetaConversions} from './metaConversionDispatch.ts';
import {allowsLarkPersonal,LARK_GROUP,LARK_PERSONAL} from '../../src/utils/notificationGroupTargets.ts';
import {policyLarkChannelConfig,policyLarkRecipients} from './notificationGroupChannels.ts';
import {isolatedLarkRuntime,larkDeliveryEnabled} from './larkChannelModes.ts';
import {larkBusinessSendAllowed,requireLarkBusinessSend,LARK_BUSINESS_STOPPED} from './larkBusinessSettings.ts';
import {personalNotificationPreferences,personalNotificationAllowed,personalNotificationLanguage} from './personalNotificationPreferences.ts';
import {processLarkBindingConfirmations} from './larkSelfService.ts';
import {larkApp,larkBindings} from './larkApp.ts';
import {larkSettings} from './larkSettings.ts';
import {groupCredential} from './integrationCredentialTargets.ts';
import {assignmentNoticeTargets, currentAssignmentRecipient, LEAD_ASSIGNED_EVENT} from '../../src/utils/leadAssignmentNotification.ts';
import {processExtractionBatch} from './aiExtraction.ts';
import {auditLog} from './audit.ts';
import {log} from '../logger.ts';
import {dispatchPaymentAnalytics} from './paymentAnalyticsDispatch.ts';
import {executionTime,taskNoticeCancellation,timingEventLabel,agreementDueAfterActivation} from './taskTiming.ts';
import {taskRequests,requestDeadline} from './taskManagement.ts';
import {pendingIdentity} from './identityReview.ts';
import {settleNoResponse} from "./noResponse.ts";
import { restoreState } from "./accessRecoveryState.ts";
import { retryLeaseRecovery } from "./notificationLeaseRecovery.ts";
import { contactPaused } from "../../src/utils/crmContact.ts";
import {scheduleNotification,digestChannelAllowed,larkEventSource,larkFailureSource} from './larkNotificationV2.ts';
import {larkKindTitle,standardLarkKinds,type LarkCardInput} from '../../src/utils/larkNotificationPresentation.ts';
import {notificationDeadlineStatus} from '../../src/utils/larkNotificationContent.ts';
import {assessmentOccurrence} from './factMilestones.ts';
import {isEnrollmentNotification,isEnrollmentOwnerNotice} from '../../src/utils/enrollmentNotification.ts';
import {readEnrollmentNotificationSource,enrollmentNoticeDetail} from './enrollmentNotifications.ts';
import {readEnrollmentOwnerRoute,type EnrollmentOwnerRoute} from './enrollmentOwnerNotice.ts';
import {
  recipients,
  priority,
  readLarkDeliveryReceipt,
  larkCard,
  standardLarkCard,
  dailyDigestCard,
  groupRateLimit,
  resolveRecipients,
} from "./notificationDelivery.ts";
import { pool, tx, id, event, connection } from "./store.ts";
import { platform } from "./identity.ts";
import {
  schedule,
  local,
  defaults,
  withCalendarMode,
  resolveCalendar,
  type Rule,
} from "./policy.ts";
export async function tick(clock = new Date()) {
  if((await restoreState())?.required)return;
  scheduleWhatsApp(work=>tx(work),error=>log.error('worker.whatsapp_error',{error}));
  await processLarkBindingConfirmations();
  void processExtractionBatch(undefined,(e)=>log.error("ai.extraction_error",{error:e})).catch((e)=>log.error("worker.extraction_batch_error",{error:e}));
  await tx(async (c) => {
    await settleNoResponse(c,clock);
    const globalCalendar = (
      await c.query("SELECT value FROM portal_settings WHERE id='sla'")
    ).rows[0]?.value;
    await c.recoverInterruptedMessages([]);
    const digestRules = (
      await c.query(
        "SELECT * FROM notification_rules WHERE enabled=true AND NULLIF(JSON_UNQUOTE(JSON_EXTRACT(config,'$.event')),'null')='daily.digest' AND effective_at<=:p1",
        [clock],
      )
    ).rows;
    for (const row of digestRules) {
      if (row.config.teams?.length || row.config.requiresRoutingReview || row.config.team) continue;
      const digestRule = resolveCalendar(row.config as Rule, globalCalendar);
      const today = new Intl.DateTimeFormat("en-CA", {
        timeZone: digestRule.timezone,
      }).format(clock);
      const l = local(clock, digestRule);
      if ((digestRule.days.includes(l.day) || digestRule.channels.includes('lark') || digestRule.channels.includes(LARK_GROUP)) && l.time >= digestRule.digestTime) {
        const digestId="digest-"+row.id+"-"+today;
        if((await c.query("SELECT id FROM outbox WHERE id=:p1",[digestId])).rows.length)continue;
        const digestNow=clock.getTime(),reportDay=new Date(digestNow+7*3600000).toISOString().slice(0,10),reportStart=Date.parse(reportDay+'T00:00:00+07:00');
        const digestActor={id:'daily-digest',teams:[],scope:'all' as const,permissions:['crm.read','crm.assign','crm.payments.verify','crm.followup']};
        const salesDaily=pageSalesDaily(await readSalesDaily(c,digestActor,readDashboardFilters(new URLSearchParams()),reportStart,digestNow,digestNow,digestRule),'','');
        const counts = (
          await c.dailyStageCounts([
            null,
            digestRule.timezone,
            today,
            digestRule.tiers,
            digestRule.states,
            digestRule.sources,
          ])
        ).rows;
        await c.query(
          "INSERT INTO outbox(id,type,payload,created_at) VALUES(:p1,'daily.digest',:p2,:p3) ON DUPLICATE KEY UPDATE id=id",
          [
            "digest-" + row.id + "-" + today,
            { date: today, ruleId: row.id, counts, salesDaily, notificationContentVersion:6, scope:{date:today,timezone:digestRule.timezone,tiers:digestRule.tiers,states:digestRule.states,sources:digestRule.sources}, notificationPolicyVersion:2, inappDigestAllowed:digestRule.days.includes(l.day) },
            clock,
          ],
        );
      }
    }
    const tasks = (
      await c.query(
        "SELECT * FROM followup_tasks t WHERE kind='consultation' AND status='open' AND due_at<:p1 AND NOT EXISTS(SELECT 1 FROM notification_migration_holds h WHERE h.kind='task' AND h.id=t.id) FOR UPDATE SKIP LOCKED",
        [clock],
      )
    ).rows;
    for (const task of tasks) {
      await c.query("UPDATE followup_tasks SET status='overdue' WHERE id=:p1", [
        task.id,
      ]);
      await event(c, "task.overdue", task.lead_id, { taskId: task.id });
    }
    // Agreements are facts, never follow-up tasks. Date-only records keep their precision.
    const agreements=(await c.query("SELECT id,profile FROM portal_leads WHERE JSON_LENGTH(profile->'$.commitments')>0")).rows;
    for(const row of agreements)for(const v of row.profile.commitments||[]){
      const date=new Intl.DateTimeFormat('en-CA',{timeZone:v.timezone||'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(clock);
      if(v.status!=='active'||v.reminderSuppressed||!(v.at?Date.parse(v.at)<=clock.getTime():v.date&&v.date<=date))continue;
      await c.query("INSERT INTO outbox(id,type,lead_id,payload) VALUES(:p1,'commitment.due',:p2,:p3) ON DUPLICATE KEY UPDATE id=id",['commitment:'+v.id,row.id,{commitmentId:v.id,action:v.action,agreedAt:v.at||v.date,internalOnly:row.profile.contactArrangement?.state==='stopped',notificationPolicyVersion:2,notificationContentVersion:3}]);
    }
    const events = (
      await c.query(
        "SELECT * FROM outbox o WHERE processed_at IS NULL AND NOT EXISTS(SELECT 1 FROM notification_migration_holds h WHERE h.kind='event' AND h.id=o.id) ORDER BY created_at LIMIT 50 FOR UPDATE SKIP LOCKED",
      )
    ).rows;
    const employees = await platform.employees();
    const appId=events.length?(await larkSettings(c)).appId:'';
    for (const ev of events) {
      const exclusions: {ruleId: string; reason: string}[] = [];
      const recordPlan = async (reason: string) => {
        const count=(await c.query('SELECT COUNT(*) AS n FROM notification_jobs WHERE event_id=:p1',[ev.id])).rows[0].n;
        await c.query("INSERT INTO portal_audit(actor,action,data) VALUES('system','notification.plan',:p1)",
          [{eventId:ev.id,eventType:ev.type,leadId:ev.lead_id,jobCount:Number(count),reason,exclusions}]);
        auditLog('system','notification.plan',{leadId:ev.lead_id});
      };
      const lead = ev.lead_id
        ? (
            await c.query("SELECT profile FROM portal_leads WHERE id=:p1", [
              ev.lead_id,
            ])
          ).rows[0]?.profile
        : {};
      if(lead?.identityLifecycle==='pending'||lead?.identityMergedInto){
        await recordPlan(lead.identityMergedInto?'identity_consolidated':'identity_pending');
        await c.query('UPDATE outbox SET processed_at=UTC_TIMESTAMP(6) WHERE id=:p1',[ev.id]);continue;
      }
      const assignmentNotice = ev.type === LEAD_ASSIGNED_EVENT;
      if (assignmentNotice && !currentAssignmentRecipient(lead,ev.payload)) {
        await recordPlan("assignment_superseded");
        await c.query("UPDATE outbox SET processed_at=UTC_TIMESTAMP(6) WHERE id=:p1",[ev.id]);
        continue;
      }
      if(ev.payload.requestEvidenceId){
        const sourceRequest=(await c.query("SELECT * FROM crm_engagements WHERE id=:p1 AND (lead_id=:p2 OR lead_id IN (SELECT id FROM portal_leads WHERE profile->>'$.identityMergedInto'=:p2))",[ev.payload.requestEvidenceId,ev.lead_id])).rows[0];
        if(!sourceRequest||!['pending','linked'].includes(sourceRequest.state)){
          await recordPlan('request_handled');
          await c.query("UPDATE outbox SET processed_at=UTC_TIMESTAMP(6) WHERE id=:p1",[ev.id]);continue;
        }
      }
      let eventTask: any;
      if (ev.payload.taskId) {
        eventTask = (
          await c.query("SELECT * FROM followup_tasks WHERE id=:p1", [
            ev.payload.taskId,
          ])
        ).rows[0];
        if (!eventTask || ["completed", "cancelled"].includes(eventTask.status)) {
          await recordPlan(!eventTask?'task_missing':eventTask.status==='completed'?'task_completed':'task_cancelled');
          await c.query(
            "UPDATE outbox SET processed_at=UTC_TIMESTAMP(6) WHERE id=:p1",
            [ev.id],
          );
          continue;
        }
      }
      if(ev.payload.taskId)ev.payload={...ev.payload,taskNoticeVersion:ev.payload.taskNoticeVersion||0};
      if(['task.created','task.rescheduled','task.appointment_due'].includes(ev.type)){await c.query('UPDATE outbox SET processed_at=UTC_TIMESTAMP(6) WHERE id=:p1',[ev.id]);continue;}
      // Enrollment events carry no lead ID. Owner notices route by the order's exact customer, never a latest-customer guess.
      const ownerNotice = isEnrollmentOwnerNotice(ev.type);
      let ownerRoute: Promise<EnrollmentOwnerRoute> | undefined;
      const routeOwner = () => (ownerRoute ??= readEnrollmentOwnerRoute(c, ev.type, ev.payload));
      const rules = (
        await c.query(
          "SELECT * FROM notification_rules WHERE enabled=true AND effective_at<=(SELECT created_at FROM outbox WHERE id=:p1)",
          [ev.id],
        )
      ).rows;
      for (const rule of rules) {
        const r = withCalendarMode(rule.config as Rule);
        const effective = resolveCalendar(r, globalCalendar);
        // Enabling a rule must not synthesize reminders for appointments already missed
        // before its activation, even if their outbox event is generated afterward.
        if(ev.type==='task.appointment_due' && executionTime(eventTask) &&
          new Date(executionTime(eventTask)).getTime()<new Date(rule.effective_at).getTime()) {
          if(r.event===ev.type)exclusions.push({ruleId:rule.id,reason:'appointment_before_activation'});
          continue;
        }
        if(r.event!==ev.type || (ev.type==='daily.digest' && ev.payload.ruleId!==rule.id))continue;
        const excluded=r.requiresRoutingReview || !!r.teams?.length ? 'routing_review'
          : ev.type!=='daily.digest' && r.sources.length && !r.sources.includes(assignmentNotice ? lead?.entryPoint || 'legacy_unknown' : ev.payload.source) ? 'source_mismatch'
          : ev.type!=='daily.digest' && r.tiers.length && !r.tiers.includes(lead?.tier) ? 'tier_mismatch'
          : ev.type!=='daily.digest' && r.states.length && !r.states.includes(lead?.currentStage) ? 'stage_mismatch' : '';
        if(excluded){exclusions.push({ruleId:rule.id,reason:excluded});continue;}
        for (const option of r.channels) {
          // Verification and assistance records stay group-only. Order and proof notices may also follow the customer's owner.
          const ownerChannel = ownerNotice && (option === 'inapp' || option === LARK_PERSONAL);
          if(isEnrollmentNotification(ev.type)&&option!==LARK_GROUP&&!ownerChannel)continue;
          const channel = option === LARK_GROUP || option === LARK_PERSONAL ? "lark" : option;
          if ((option === LARK_GROUP && assignmentNotice) || (option === LARK_PERSONAL && !allowsLarkPersonal(ev.type))) continue;
          if(channel==='lark'&&ev.type==='commitment.due'&&!agreementDueAfterActivation(ev.payload.agreedAt,rule.effective_at,(lead?.commitments||[]).find((v:any)=>v.id===ev.payload.commitmentId)?.timezone||r.timezone)){exclusions.push({ruleId:rule.id,reason:'agreement_before_activation'});continue;}
          if(ev.type==='daily.digest' && !digestChannelAllowed(channel,ev.payload))continue;
          let routedLead = lead, routedLeadId = ev.lead_id;
          if (ownerChannel) {
            const owner = await routeOwner();
            if (!('customer' in owner)) {
              exclusions.push({ruleId: rule.id, reason: owner.reason});
              continue;
            }
            routedLead = owner.customer.profile;
            routedLeadId = owner.customer.id;
          }
          const route =
            channel === "inapp" || assignmentNotice
              ? resolveRecipients(r, routedLead, employees, routedLeadId)
              : null;
          const personalOwner = (option === LARK_PERSONAL || option === "lark") && routedLeadId && routedLead?.owner
            && (route ?? resolveRecipients(r,routedLead,employees,routedLeadId)).ids.includes(routedLead.owner)
            ? routedLead.owner : undefined;
          const binding = personalOwner ? (await larkBindings(c))[personalOwner] : undefined;
          const canSendPersonal = !!(personalOwner && binding?.openId && binding.appId === appId &&
            new Date(binding.updatedAt) <= new Date(ev.created_at) &&
            personalNotificationAllowed(await personalNotificationPreferences(c,personalOwner),ev.type));
          const targets = assignmentNotice
            ? channel === 'inapp' || channel === 'lark' ? assignmentNoticeTargets(channel,route?.ids[0],canSendPersonal) : []
            : channel === 'inapp' ? route!.ids
              : await policyLarkRecipients(c,r,option,canSendPersonal ? personalOwner : undefined);
          if (assignmentNotice && !targets.length) {
            exclusions.push({ruleId:rule.id,reason:'assignment_no_recipient'});
          } else if (route && !targets.length) {
            exclusions.push({ruleId:rule.id,reason:'routing_unresolved'});
            await c.query(
              "INSERT INTO portal_audit(actor,action,data) VALUES('system','notification.routing_unresolved',:p1)",
              [{ eventId: ev.id, ruleId: rule.id, reason: route.reason }],
            );
            auditLog('system','notification.routing_unresolved',{leadId:ev.lead_id});
            if (ev.type !== "notification.failed")
              await event(c, "notification.failed", null, {
                reason: route.reason,
                eventId: ev.id,
                ruleId: rule.id,
              });
          }
          // One business record reaches each recipient once, whichever policy selected that recipient.
          const alreadyPlannedSql = ownerNotice
            ? "SELECT id FROM notification_jobs WHERE event_id=:p1 AND channel IN ('lark','inapp') AND recipient=:p2 LIMIT 1"
            : "SELECT id FROM notification_jobs WHERE event_id=:p1 AND channel='lark' AND recipient=:p2 LIMIT 1";
          for (const recipient of targets) {
            if(isEnrollmentNotification(ev.type)&&(await c.query(alreadyPlannedSql,[ev.id,recipient])).rows.length){
              exclusions.push({ruleId:rule.id,reason:'business_record_already_planned'});continue;
            }
            const key = id();
            await c.query(
              "INSERT INTO notification_jobs(id,event_id,rule_id,version,channel,recipient,due_at,snapshot) VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7,:p8) ON DUPLICATE KEY UPDATE id=id",
              [
                key,
                ev.id,
                rule.id,
                rule.version,
                channel,
                recipient,
                scheduleNotification(new Date(ev.created_at),ev.type==='daily.digest'?{...effective,timing:'immediate'}:effective,channel,ev.payload),
                {
                  routingReason: route?.reason,
                  priority: priority(ev.type, ev.payload, lead),
                  plannedCalendar: {
                    timezone: effective.timezone,
                    start: effective.start,
                    end: effective.end,
                    days: effective.days,
                  },
                  rule: r,
                  event: ev.type,
                  eventRecordedAt: new Date(ev.created_at).toISOString(),
                  leadId: routedLeadId,
                  payload: ev.payload,
                },
              ],
            );
          }
        }
      }
      await recordPlan('evaluated');
      await c.query(
        "UPDATE outbox SET processed_at=UTC_TIMESTAMP(6) WHERE id=:p1",
        [ev.id],
      );
    }
  }, {isolation:'READ COMMITTED'});
  await retryLeaseRecovery(()=>pool.query(
    "UPDATE notification_jobs j SET state=CASE WHEN channel='lark' THEN 'unknown' ELSE 'pending' END,result='Lease expired' WHERE state='sending' AND lease_until<UTC_TIMESTAMP(6) AND NOT EXISTS(SELECT 1 FROM notification_migration_holds h WHERE h.kind='job' AND h.id=j.id)",
  ));
  const job = await tx(async (c) => {
    const row = (
      await c.query(
        "SELECT * FROM notification_jobs j WHERE state='pending' AND due_at<=:p1 AND NOT EXISTS(SELECT 1 FROM notification_migration_holds h WHERE h.kind='job' AND h.id=j.id) ORDER BY due_at LIMIT 1 FOR UPDATE SKIP LOCKED",
        [clock],
      )
    ).rows[0];
    if (row)
      await c.query(
        "UPDATE notification_jobs SET state='sending',lease_until=UTC_TIMESTAMP(6)+INTERVAL 1 minute,attempts=attempts+1 WHERE id=:p1",
        [row.id],
      );
    return row;
  });
  if (!job) return;
  const lease = job.channel === "lark" ? await connection() : null;
  const guard = lease?.client;
  if (guard) {
    try {
      const locked = (
        await guard.query("SELECT GET_LOCK(:p1,0) AS acquired", [
          "lark:" + job.recipient,
        ])
      ).rows[0].acquired;
      if (!locked) {
        await pool.query(
          "UPDATE notification_jobs SET state='pending',due_at=UTC_TIMESTAMP(6)+INTERVAL 1 second WHERE id=:p1",
          [job.id],
        );
        lease?.release();
        return;
      }
    } catch (e) {
      lease?.release();
      throw e;
    }
  }
  try {
    const storedRule = job.snapshot.rule as Rule;
    const assignmentNotice = job.snapshot.event === LEAD_ASSIGNED_EVENT;
    if(storedRule.teams?.length || storedRule.requiresRoutingReview || storedRule.event==='daily.digest' && storedRule.team){
      await pool.query("UPDATE notification_jobs SET state='cancelled',result='Retired team scope requires review',completed_at=UTC_TIMESTAMP(6) WHERE id=:p1",[job.id]);return;
    }
    const globalCalendar = (
      await pool.query("SELECT value FROM portal_settings WHERE id='sla'")
    ).rows[0]?.value;
    const personalEmployee=job.channel==='lark'&&job.recipient.startsWith('personal:')?job.recipient.slice(9):null;
    const personalPreferences=personalEmployee?await personalNotificationPreferences(pool,personalEmployee):null;
    if(personalPreferences&&!personalNotificationAllowed(personalPreferences,job.snapshot.event)){await pool.query("UPDATE notification_jobs SET state='cancelled',result='Personal notification disabled',completed_at=:p2 WHERE id=:p1",[job.id,clock]);return;}
    const r = resolveCalendar(
      { ...storedRule, calendarMode: storedRule.calendarMode || "custom" },
      globalCalendar,
    );
    if(personalPreferences)r.language=personalNotificationLanguage(personalPreferences,r.language) as Rule['language'];
    const lead =
      (
        await pool.query("SELECT profile FROM portal_leads WHERE id=:p1", [
          job.snapshot.leadId,
        ])
      ).rows[0]?.profile || {};
    if(lead.identityLifecycle==='pending'||lead.identityMergedInto){
      await pool.query("UPDATE notification_jobs SET state='cancelled',result='Identity review or consolidation; no historical replay',completed_at=:p2 WHERE id=:p1",[job.id,clock]);return;
    }
    if (assignmentNotice) {
      const owner = currentAssignmentRecipient(lead,job.snapshot.payload);
      if (!owner || (job.channel === "inapp" ? job.recipient !== owner : personalEmployee !== owner)) {
        await pool.query("UPDATE notification_jobs SET state='cancelled',result='Recipient changed or no longer authorized',completed_at=:p2 WHERE id=:p1",[job.id,clock]);
        return;
      }
    }
    const agreement=job.snapshot.payload.commitmentId?(lead.commitments||[]).find((v:any)=>v.id===job.snapshot.payload.commitmentId):null;
    if(job.snapshot.payload.commitmentId){const agreement=(lead.commitments||[]).find((v:any)=>v.id===job.snapshot.payload.commitmentId);if(!agreement||agreement.status!=='active'){await pool.query("UPDATE notification_jobs SET state='cancelled',result='Agreement changed',completed_at=:p2 WHERE id=:p1",[job.id,clock]);return;}}
    if (job.channel === "inapp") {
      const targets = recipients(
        r,
        lead,
        await platform.employees(),
        job.snapshot.leadId,
      );
      if (!targets.includes(job.recipient)) {
        if (!targets.length && !assignmentNotice)
          await tx(async (c) => {
            await c.query(
              "INSERT INTO portal_audit(actor,action,data) VALUES('system','notification.routing_unresolved',:p1)",
              [{ jobId: job.id, reason: "no_authorized_recipient" }],
            );
            auditLog('system','notification.routing_unresolved');
            if (job.snapshot.event !== "notification.failed")
              await event(c, "notification.failed", null, {
                jobId: job.id,
                reason: "no_authorized_recipient",
              });
          });
        await tx(async (c) => {
          for (const recipient of targets)
            await c.query(
              "INSERT INTO notification_jobs(id,event_id,rule_id,version,channel,recipient,due_at,snapshot) VALUES(:p1,:p2,:p3,:p4,'inapp',:p5,:p6,:p7) ON DUPLICATE KEY UPDATE id=id",
              [
                id(),
                job.event_id,
                job.rule_id,
                job.version,
                recipient,
                clock,
                job.snapshot,
              ],
            );
          await c.query(
            "UPDATE notification_jobs SET state='cancelled',result='Recipient changed or no longer authorized',completed_at=:p2 WHERE id=:p1",
            [job.id, clock],
          );
        });
        return;
      }
    }
    const sourceRequest=job.snapshot.payload.requestEvidenceId?(await pool.query("SELECT * FROM crm_engagements WHERE id=:p1 AND (lead_id=:p2 OR lead_id IN (SELECT id FROM portal_leads WHERE profile->>'$.identityMergedInto'=:p2))",[job.snapshot.payload.requestEvidenceId,job.snapshot.leadId])).rows[0]:null;
    if(job.snapshot.payload.requestEvidenceId&&(!sourceRequest||!['pending','linked'].includes(sourceRequest.state))){
      await pool.query("UPDATE notification_jobs SET state='cancelled',result='Request handled',completed_at=:p2 WHERE id=:p1",[job.id,clock]);return;
    }
    const task =
      job.snapshot.payload.taskId &&
      (
        await pool.query("SELECT * FROM followup_tasks WHERE id=:p1", [
          job.snapshot.payload.taskId,
        ])
      ).rows[0];
    if(['task.created','task.rescheduled','task.appointment_due'].includes(job.snapshot.event)||(task&&task.kind!=='consultation')){await pool.query("UPDATE notification_jobs SET state='cancelled',result='Retired task notification',completed_at=:p2 WHERE id=:p1",[job.id,clock]);return;}
    const cancellation=job.snapshot.payload.taskId&&taskNoticeCancellation(task,job.snapshot.event,job.snapshot.payload);
    if(cancellation){
      await pool.query("UPDATE notification_jobs SET state='cancelled',result=:p2,completed_at=:p3 WHERE id=:p1",[job.id,cancellation,clock]);
      return;
    }
    const enrollmentSource=isEnrollmentNotification(job.snapshot.event)
      ?await readEnrollmentNotificationSource(pool,job.snapshot.event,job.snapshot.payload)
      :job.snapshot.event==='lead.created'&&job.snapshot.payload.enrollmentIntentId
        ?await readEnrollmentNotificationSource(pool,'enrollment.email_verified',{enrollmentNotice:{intentId:job.snapshot.payload.enrollmentIntentId}}):null;
    if(isEnrollmentNotification(job.snapshot.event)&&!enrollmentSource){
      await pool.query("UPDATE notification_jobs SET state='cancelled',result='Enrollment source missing or unverified',completed_at=:p2 WHERE id=:p1",[job.id,clock]);return;
    }
    const enrollment=enrollmentSource&&(job.snapshot.event!=='lead.created'||enrollmentSource.leadId===job.snapshot.leadId&&!enrollmentSource.identityPending)?enrollmentSource:null;
    // Owner copies open the customer's opportunity in CRM and summarize the current state in the inbox.
    const ownerNotice = isEnrollmentOwnerNotice(job.snapshot.event) && enrollment && (job.channel === "inapp" || !!personalEmployee) ? enrollment : null;
    const internalHandling=!!enrollment?.identityPending||contactPaused(lead,clock.getTime())||(job.snapshot.leadId&&Boolean((await pendingIdentity(pool,job.snapshot.leadId)).length));
    const taskDue=task?requestDeadline(task,await taskRequests(pool,job.snapshot.leadId)):null;
    const deadlineValue=agreement ? agreement.at || undefined : sourceRequest?.data?.dueAt || taskDue;
    const deadlineAt=deadlineValue instanceof Date ? deadlineValue.toISOString() : typeof deadlineValue==='string' ? deadlineValue : undefined;
    const content = {
      event: assignmentNotice ? larkKindTitle(LEAD_ASSIGNED_EVENT,r.language) :
        timingEventLabel(job.snapshot.event,task,Boolean(internalHandling && (task||sourceRequest||agreement)),r.language),
      name: lead.fullName || lead.name || "Anonymous",
      owner: lead.owner || "Unassigned",
      action: agreement?.action || (ownerNotice ? enrollmentNoticeDetail(ownerNotice, r.language) : ''),
      due: agreement ? agreement.at ? new Intl.DateTimeFormat(r.language==='zh'?'zh-CN':r.language==='id'?'id-ID':'en-GB',{timeZone:agreement.timezone,dateStyle:'medium',timeStyle:'short'}).format(new Date(agreement.at)) : agreement.date||'' : sourceRequest?.data?.dueAt ? new Intl.DateTimeFormat(r.language==="zh"?"zh-CN":r.language==="id"?"id-ID":"en-GB",{timeZone:r.timezone,dateStyle:"medium",timeStyle:"short"}).format(new Date(sourceRequest.data.dueAt)) : (job.snapshot.event==="task.rescheduled"||job.snapshot.event==="task.appointment_due")&&executionTime(task) ? new Intl.DateTimeFormat(r.language==="zh"?"zh-CN":r.language==="id"?"id-ID":"en-GB",{timeZone:r.timezone,dateStyle:"medium",timeStyle:"short"}).format(new Date(executionTime(task))) : taskDue
        ? new Intl.DateTimeFormat(
            r.language === "zh"
              ? "zh-CN"
              : r.language === "id"
                ? "id-ID"
                : "en-US",
            { timeZone: r.timezone, dateStyle: "medium", timeStyle: "short" },
          ).format(new Date(taskDue))
        : "",
      leadId: job.snapshot.leadId,
    };
    if (job.channel === "inapp") {
      await tx(async (c) => {
        if (assignmentNotice) {
          const latest = (await c.query("SELECT profile FROM portal_leads WHERE id=:p1 FOR UPDATE",[job.snapshot.leadId])).rows[0]?.profile;
          if (latest?.identityMergedInto || latest?.identityLifecycle === 'pending' ||
              currentAssignmentRecipient(latest,job.snapshot.payload) !== job.recipient) {
            await c.query("UPDATE notification_jobs SET state='cancelled',result='Recipient changed or no longer authorized',completed_at=:p2 WHERE id=:p1",[job.id,clock]);
            return;
          }
        }
        await c.query(
          "INSERT INTO notification_inbox(id,employee_id,content) VALUES(:p1,:p2,:p3) ON DUPLICATE KEY UPDATE id=id",
          [job.id, job.recipient, content],
        );
        await c.query(
          "UPDATE notification_jobs SET state='accepted',completed_at=:p2 WHERE id=:p1",
          [job.id, clock],
        );
      });
      return;
    }
    const next = scheduleNotification(clock,{...r,timing:'immediate'},'lark',job.snapshot.payload);
    if (next.getTime() > clock.getTime()) {
      await pool.query(
        "UPDATE notification_jobs SET state='pending',due_at=:p2,result='Deferred by current working hours' WHERE id=:p1",
        [job.id, next],
      );
      return;
    }
    const recent = isEnrollmentNotification(job.snapshot.event)?[]:(
      await pool.query(
        "SELECT j.id FROM notification_jobs j WHERE j.channel='lark' AND j.recipient=:p1 AND j.state IN ('accepted','simulated') AND NULLIF(JSON_UNQUOTE(JSON_EXTRACT(j.snapshot,'$.leadId')),'null') <=> :p2 AND NULLIF(JSON_UNQUOTE(JSON_EXTRACT(j.snapshot,'$.event')),'null')=:p3 AND COALESCE(j.completed_at,j.due_at)>CAST(:p4 AS DATETIME(6))-INTERVAL (:p5 * 60) SECOND AND COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(j.snapshot,'$.priority')),'null'),'normal')=:p6 LIMIT 1",
        [
          job.recipient,
          job.snapshot.leadId,
          job.snapshot.event,
          clock,
          r.dedupeMinutes,
          job.snapshot.priority || "normal",
        ],
      )
    ).rows;
    if (recent.length) {
      await pool.query(
        "UPDATE notification_jobs SET state='cancelled',result='Merged within dedupe window' WHERE id=:p1",
        [job.id],
      );
      return;
    }
    const count = (
      await pool.query(
        "SELECT COUNT(*) AS count FROM notification_jobs WHERE channel='lark' AND recipient=:p1 AND state IN ('accepted','simulated') AND COALESCE(completed_at,due_at)>CAST(:p2 AS DATETIME(6))-INTERVAL 1 hour",
        [job.recipient, clock],
      )
    ).rows[0].count;
    const personalBinding=personalEmployee?(await larkBindings(pool))[personalEmployee]:null;
    if(personalEmployee && (!personalBinding?.openId || personalBinding.appId!==(await larkSettings()).appId || new Date(personalBinding.updatedAt)>new Date(job.snapshot.eventRecordedAt || 0) || personalEmployee!==lead.owner || !recipients(r,lead,await platform.employees(),job.snapshot.leadId).includes(personalEmployee))){
      await pool.query("UPDATE notification_jobs SET state='cancelled',result='Personal recipient changed or unauthorized',completed_at=:p2 WHERE id=:p1",[job.id,clock]);return;
    }
    const config = await policyLarkChannelConfig(pool, r, job.recipient, Boolean(personalEmployee));
    if (!config || config.deleted) {
      await tx(async (c) => {
        await c.query(
          "UPDATE notification_jobs SET state='failed',result='Missing notification channel',completed_at=:p2 WHERE id=:p1",
          [job.id, clock],
        );
        if (job.snapshot.event !== "notification.failed")
          await event(c, "notification.failed", null, { jobId: job.id });
      });
      return;
    }
    const limit = await groupRateLimit(pool, job.recipient, config);
    if (Number(count) >= limit.maxPerHour) {
      await pool.query(
        "UPDATE notification_jobs SET state='pending',due_at=:p2,result=:p3 WHERE id=:p1",
        [job.id, new Date(clock.getTime() + 3600000), personalEmployee ? 'Personal hourly limit reached' : 'Group hourly limit reached'],
      );
      return;
    }
    const deliveryOff = config.mode === "live" && !isolatedLarkRuntime() && !(await larkDeliveryEnabled(pool));
    if (config.mode !== "live" || isolatedLarkRuntime() || deliveryOff) {
      await pool.query(
        "UPDATE notification_jobs SET state='simulated',result=:p3,completed_at=:p2 WHERE id=:p1",
        [job.id, clock, deliveryOff ? 'Lark delivery is switched off for this environment' : 'No live channel configured'],
      );
      return;
    }
    if(!await larkBusinessSendAllowed(pool,{eventId:job.event_id})){
      await pool.query("UPDATE notification_jobs SET state='simulated',result=:p3,completed_at=:p2 WHERE id=:p1",
        [job.id,clock,'Lark business event predates current activation']);
      return;
    }
    const credential = personalEmployee ? undefined : await groupCredential(job.recipient, config);
    const url = credential?.webhook;
    const signingKey = (config.signingEnabled ?? !!config.signingSecretRef) ? credential?.signingKey : undefined;
    if (
      (!personalEmployee && !url) ||
      ((!personalEmployee && (config.signingEnabled ?? !!config.signingSecretRef)) &&
        !signingKey)
    ) {
      await tx(async (c) => {
        await c.query(
          "UPDATE notification_jobs SET state='failed',result='Channel not configured',completed_at=:p2 WHERE id=:p1",
          [job.id, clock],
        );
        if (job.snapshot.event !== "notification.failed")
          await event(c, "notification.failed", null, { jobId: job.id });
      });
      log.error("notification.failed",{jobId:job.id,notificationEvent:job.snapshot.event,state:"failed",result:"Channel not configured"});
      return;
    }
    let state = "accepted",
      result = "";
    let retry = false;
    let serverWait = 0;
    let deliveryFailure:Record<string,unknown>|undefined;
    try {
      const text = (
        agreement ? '{{event}}: {{name}} · {{owner}} · {{action}} · {{due}}' : internalHandling && task
          ? r.language === "zh"
            ? "内部核实／复查：{{name}}，负责人 {{owner}}，原期限 {{due}}。当前请先处理内部核查，不直接联系客户。"
            : r.language === "id"
              ? "Tinjauan internal: {{name}}, penanggung jawab {{owner}}, tenggat awal {{due}}. Tinjau urusan internal sebelum menghubungi pelanggan."
              : "Internal review: {{name}}, owner {{owner}}, original deadline {{due}}. Review internal work before contacting the customer."
          : r.template
      ).replace(/\{\{(event|name|owner|due|action)\}\}/g, (_, k) =>
        String(content[k]),
      );
      const deadlineStatus=content.due?notificationDeadlineStatus(deadlineAt,clock.toISOString(),r.language):undefined;
      let designedCard:any;
      if(job.snapshot.payload.notificationPolicyVersion===2 && job.snapshot.event==='daily.digest'){
        designedCard=dailyDigestCard({jobId:job.id,language:r.language,date:job.snapshot.payload.date,timezone:r.timezone,counts:job.snapshot.payload.counts,salesDaily:job.snapshot.payload.salesDaily,contentVersion:job.snapshot.payload.notificationContentVersion,filtered:!!(r.tiers.length||r.states.length||r.sources.length)},(!personalEmployee && (config.signingEnabled ?? !!config.signingSecretRef))?signingKey:undefined,clock);
      }
      if(job.snapshot.payload.notificationPolicyVersion===2 && standardLarkKinds.includes(job.snapshot.event) && (['lead.created','handoff.requested','assessment.completed','commitment.due'].includes(job.snapshot.event)||job.snapshot.payload.notificationContentVersion===3)){
        const attempt=job.snapshot.event==='assessment.completed' && job.snapshot.payload.attemptId
          ? (await pool.query("SELECT id,lead_id,result,created_at FROM hsk_attempts WHERE id=:p1 AND lead_id=:p2",[job.snapshot.payload.attemptId,job.snapshot.leadId])).rows[0] : null;
        const source=await larkEventSource(pool,job.snapshot.event,job.snapshot.leadId,job.snapshot.payload);
        const failureSource=job.snapshot.event==='notification.failed'?await larkFailureSource(pool,job.snapshot.payload):null;
        if((job.snapshot.event==='assessment.completed'&&!attempt)||(['handoff.requested','booking.requested','enrollment.requested'].includes(job.snapshot.event)&&!source)||(job.snapshot.event==='notification.failed'&&!failureSource)||(job.snapshot.event==='task.overdue'&&!task)){
          await pool.query("UPDATE notification_jobs SET state='cancelled',result='Original source missing',completed_at=:p2 WHERE id=:p1",[job.id,clock]);
          log.warn("notification.cancelled",{jobId:job.id,notificationEvent:job.snapshot.event,result:"Original source missing"});
          return;
        }
        const occurrence=enrollment?.occurredAt|| (assignmentNotice ? job.snapshot.payload.changedAt : attempt ? assessmentOccurrence(attempt) : ['handoff.requested','booking.requested','enrollment.requested'].includes(job.snapshot.event) ? (source && 'occurredAt' in source ? source.occurredAt : null) || null : null);
        const formatTime=(value:any)=>{const date=new Date(value);return value && Number.isFinite(date.getTime())?new Intl.DateTimeFormat(r.language==='zh'?'zh-CN':r.language==='id'?'id-ID':'en-GB',{timeZone:r.timezone,dateStyle:'medium',timeStyle:'short'}).format(date):undefined;};
        const payload=job.snapshot.payload;
        const target:LarkCardInput['target']=assignmentNotice&&payload.factId?{kind:'fact',id:payload.factId}:agreement?{kind:'agreement',id:agreement.id}:job.snapshot.event==='assessment.completed'?{kind:'assessment',id:payload.attemptId}:['handoff.requested','booking.requested','enrollment.requested'].includes(job.snapshot.event)?{kind:'request',id:payload.requestEvidenceId}:job.snapshot.event==='task.overdue'?{kind:'task',id:payload.taskId}:job.snapshot.event==='ai.failed'&&payload.messageId?{kind:'message',id:payload.messageId}:job.snapshot.event==='conversation.reactivated'&&payload.conversationId?{kind:'conversation',id:payload.conversationId}:job.snapshot.event==='lead.created'&&payload.questionnaireFactId?{kind:'fact',id:payload.questionnaireFactId}:job.snapshot.event==='lead.created'&&payload.submissionId?{kind:'submission',id:payload.submissionId}:undefined;
        const standardInput:LarkCardInput={target,agreementAction:agreement?.action,jobId:job.snapshot.event==='notification.failed'?payload.jobId:undefined,kind:job.snapshot.event,language:r.language,name:content.name,owner:(await platform.employees()).find(e=>e.id===lead.owner)?.displayName || (lead.owner ? (r.language==='zh'?'负责人待核对':r.language==='id'?'Periksa penanggung jawab':'Owner needs review') : (r.language==='zh'?'未分配':r.language==='id'?'Belum ditugaskan':'Unassigned')),excerpt:source && 'excerpt' in source ? source.excerpt:undefined,excerptRestricted:source && 'excerptRestricted' in source ? source.excerptRestricted:false,reportedLevel:source && 'reportedLevel' in source ? source.reportedLevel:undefined,mode:source && 'mode' in source ? source.mode:undefined,city:source && 'city' in source ? source.city:undefined,assessmentResult:attempt?.result,time:formatTime(occurrence),recordedAt:formatTime(attempt?.created_at||source?.recordedAt||failureSource?.recordedAt||job.snapshot.eventRecordedAt),goals:source && 'goals' in source ? source.goals as string[] : undefined,internalReview:!!internalHandling,source:attempt?'assessment':source?.source,score:attempt?.result?.score,maxScore:attempt?.result?.maxScore,due:agreement||job.snapshot.event==='task.overdue'||sourceRequest?.data?.dueAt?content.due:undefined,dueAt:deadlineAt,failedEvent:failureSource?.failedEvent,failedChannel:failureSource?.failedChannel,attempts:failureSource?.attempts,failure:failureSource?.failure};
        if(enrollment){
          standardInput.enrollment=enrollment;standardInput.name=enrollment.name;standardInput.source='enrollment';
          standardInput.ownerNotice=!!ownerNotice;
          const ownerId=enrollment.ownerId;
          standardInput.owner=(await platform.employees()).find(e=>e.id===ownerId)?.displayName||(!ownerId?(r.language==='zh'?'未分配':r.language==='id'?'Belum ditugaskan':'Unassigned'):(r.language==='zh'?'负责人待核对':r.language==='id'?'Periksa penanggung jawab':'Owner needs review'));
        }
        designedCard=standardLarkCard(standardInput,job.snapshot.leadId,(!personalEmployee && (config.signingEnabled ?? !!config.signingSecretRef))?signingKey:undefined,clock);
      }
      if (assignmentNotice) {
        const latest = (await pool.query("SELECT profile FROM portal_leads WHERE id=:p1",[job.snapshot.leadId])).rows[0]?.profile;
        if (latest?.identityMergedInto || latest?.identityLifecycle === 'pending' ||
            currentAssignmentRecipient(latest,job.snapshot.payload) !== personalEmployee) {
          await pool.query("UPDATE notification_jobs SET state='cancelled',result='Recipient changed or no longer authorized',completed_at=:p2 WHERE id=:p1",[job.id,clock]);
          return;
        }
      }
      const beforeSend=()=>requireLarkBusinessSend(pool,{eventId:job.event_id});
      const sendRequest:typeof fetch=personalEmployee?async(_url,options)=>larkApp.send(personalBinding.openId,JSON.parse(String(options?.body)),job.id,config.mode,personalBinding.appId,beforeSend):async(input,options)=>{await beforeSend();return fetch(input,options);};
      const response = await sendRequest(url || 'https://open.larksuite.com', {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          designedCard || larkCard(
            (r.language === "zh"
              ? job.snapshot.event === "notification.failed"
                ? "[运营异常] "
                : "[销售通知] "
              : r.language === "id"
                ? job.snapshot.event === "notification.failed"
                  ? "[Operasional] "
                  : "[Penjualan] "
                : job.snapshot.event === "notification.failed"
                  ? "[Operations] "
                  : "[Sales] ") +
              text +
              (deadlineStatus ? '\n'+(r.language==='zh'?'期限状态（发送时）：':r.language==='id'?'Status tenggat (saat dikirim): ':'Deadline status (at send): ')+deadlineStatus : '') +
              (job.snapshot.payload.counts
                ? "\n" + JSON.stringify(job.snapshot.payload.counts)
                : ""),
            job.snapshot.leadId,
            (!personalEmployee && (config.signingEnabled ?? !!config.signingSecretRef))
              ? signingKey
              : undefined,
            clock,
            agreement?{kind:'agreement',id:agreement.id}:task?{kind:'task',id:task.id}:undefined,
            job.snapshot.event,
          ),
        ),
        signal: AbortSignal.timeout(10000),
      });
      ({state, result, retry, serverWait} = await readLarkDeliveryReceipt(response, clock));
    } catch (e) {
      deliveryFailure=failureDetails(e);
      const stopped=(e as Error).message===LARK_BUSINESS_STOPPED;
      state = stopped ? "simulated" : "unknown";
      result = stopped ? 'Lark business delivery stopped before sending' : personalEmployee ? (e as Error).message : "Lark group delivery could not be confirmed";
    }
    if (retry && job.attempts < r.retries.length) {
      await pool.query(
        "UPDATE notification_jobs SET state='pending',due_at=UTC_TIMESTAMP(6)+INTERVAL (:p2 * 60) SECOND,result=:p3 WHERE id=:p1",
        [job.id, Math.max(r.retries[job.attempts], serverWait / 60), result],
      );
      log.warn("notification.retry",{jobId:job.id,notificationEvent:job.snapshot.event,attempts:job.attempts,...deliveryFailure});
    } else {
      if (retry) result += "; retry limit reached";
      if (["failed", "unknown"].includes(state))
        log.error("notification.failed",{jobId:job.id,notificationEvent:job.snapshot.event,state,attempts:job.attempts,...deliveryFailure});
      await tx(async (c) => {
        await c.query(
          "UPDATE notification_jobs SET state=:p2,result=:p3,completed_at=:p4 WHERE id=:p1",
          [job.id, state, result, clock],
        );
        if (
          ["failed", "unknown"].includes(state) &&
          job.snapshot.event !== "notification.failed" &&
          !assignmentNotice
        )
          await event(c, "notification.failed", null, { jobId: job.id });
      });
    }
  } finally {
    if (guard) {
      try {
        await guard.query("SELECT RELEASE_LOCK(:p1)", [
          "lark:" + job.recipient,
        ]);
      } catch (e) {
        log.error("worker.lock_release_failed", { jobId: job.id, ...failureDetails(e) });
      } finally {
        lease?.release();
      }
    }
  }
}
const workerRuns = new WeakMap<object, { stop: () => Promise<void> }>();
let lastWorkerTick: number | null = null;
/** When this process's worker last completed a tick batch; null when no worker runs here. */
export const workerHeartbeat = () => lastWorkerTick;
export function startWorker({paymentAnalytics=false} = {}) {
  let nextMetaDispatch=0,nextConsultationDispatch=0;
  let running: Promise<void> | null = null,
    paymentAnalyticsRunning: Promise<void> | null = null,
    consultationRunning: Promise<unknown> | null = null,
    stopped = false;
  log.info("worker.started");
  const timer = setInterval(() => {
    if (stopped) return;
    if(!consultationRunning&&Date.now()>=nextConsultationDispatch){
      nextConsultationDispatch=Date.now()+3000;
      consultationRunning=(async()=>{if(!(await restoreState())?.required)return dispatchConsultationServices({transaction:work=>tx(work)});})().catch(error=>reportFailure('worker.consultation_delivery_error',error)).finally(()=>{consultationRunning=null;});
    }
    if (paymentAnalytics && !paymentAnalyticsRunning) {
      paymentAnalyticsRunning = (async () => {
        if ((await restoreState())?.required) return;
        await dispatchPaymentAnalytics({transaction:tx});
        if(Date.now()>=nextMetaDispatch){nextMetaDispatch=Date.now()+10000;await dispatchMetaConversions({transaction:work=>tx(work,{isolation:'READ COMMITTED'})});}
      })().catch(error => reportFailure("worker.payment_analytics_dispatch_error",error))
        .finally(() => { paymentAnalyticsRunning = null; });
    }
    if (running) return;
    running = (async () => {
      try {
        for (let i = 0; i < 20 && !stopped; i++) await tick();
        lastWorkerTick = Date.now();
      } catch (e) {
        log.error("worker.tick_error", { error: e as Error });
      }
    })().finally(() => {
      running = null;
    });
  }, 1000);
  timer.unref();
  workerRuns.set(timer, {
    async stop() {
      stopped = true;
      clearInterval(timer);
      await Promise.all([running,paymentAnalyticsRunning,consultationRunning]);
    },
  });
  return timer;
}
export async function stopWorker(timer: ReturnType<typeof startWorker>) {
  const run = workerRuns.get(timer);
  if (run) await run.stop();
  else clearInterval(timer);
  workerRuns.delete(timer);
  log.info("worker.stopped");
}
