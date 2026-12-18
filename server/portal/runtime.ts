import {reportHttpFailure} from '../failures.ts';
import {mountConsultationMonitorRoutes} from './consultationMonitorRoutes.ts';
import {mountReceptionRoutes} from './receptionRoutes.ts';
import {mountWhatsAppRoutes} from './whatsappRoutes.ts';
import {attachEnrollmentApplicationSummaries} from './enrollmentIntentReporting.ts';
import {readCustomerJourney} from './customerJourney.ts';
import {metaEnvironment} from './metaConversionSettings.ts';
import {readNotificationIssues} from './notificationIssues.ts';
import {checkNotificationSettingsVersion,notificationGroupSettingsVersion,readNotificationSettingsReceipt,writeNotificationSettings} from './notificationSettingsOperations.ts';
import {isAiAdministrator} from '../../src/utils/aiServicePolicy.ts';
import {operationContext} from './operationContext.ts';
import {metaRequestContext,mountMetaPublic,recordMetaCustomer,attachMetaCustomerSource} from './metaConversions.ts';
import {linkConsultationCustomer} from './consultationRecords.ts';
import {mountIntegrationCredentials} from './integrationCredentialAdmin.ts';
import {groupCredential,larkApplication} from './integrationCredentialTargets.ts';
import {mountEnrollmentMail} from './enrollmentMail.ts';
import {promotionEntryPoint} from '../../src/utils/promotionNavigation.ts';
import {chatLandingPage} from '../../src/utils/chatLanding.ts';
import {mountCourseRoutes} from './courseCatalog.ts';
import { mountEnrollmentManagement } from './enrollmentManagement.ts';
import { mountEnrollmentCatalog } from './enrollmentCatalog.ts';
import {advisorServiceHours,advisorServiceHoursPath} from '../../src/utils/advisorServiceHours.ts';
import {mountFaculty} from './facultyRoutes.ts';
import {enrollmentSessionCookie,portalVisitorCookie,portalVisitorToken} from './enrollmentVisitorSession.ts';
import { mountEnrollmentApplication } from './enrollmentApplication.ts';
import { mountOperationsDashboard } from './operationsDashboard.ts';
import { attachEnrollmentOpportunitySummaries } from './enrollmentCrm.ts';
import { enrollmentNeedsNoSalesClaim } from '../../src/utils/crmEnrollment.ts';
import { enrollmentServicePolicy } from './enrollmentRuntime.ts';
import {mountPaymentRoutes,attachPaymentSummaries} from './payments.ts';
import {auditLog} from './audit.ts';
import {log} from '../logger.ts';
import {requestErrorContext} from '../requestTracing.ts';
import {listInbox,readInbox} from './inappInbox.ts';
import {previewBackfill,confirmBackfill,backfillResult} from './assignmentBackfill.ts';
import {assignNewLead,prepareAssignmentPolicy} from './autoAssignment.ts';
import {mountLarkSelfService} from './larkSelfService.ts';
import {resolveNotificationTarget,digestTargetScope,matchesDigestTarget} from './notificationTarget.ts';
import {notificationTargetKinds} from '../../src/utils/crmNotificationTarget.ts';
import {scheduleNotification,scheduleLarkV2} from './larkNotificationV2.ts';
import {registrationFingerprint,registrationSubmissionId,registrationReceiptKey,publicRegistrationProfile} from './registrationReceipt.ts';
import {bookingRequestSuppressed} from '../../src/utils/chatRequestIntent.ts';
import {attachIdentityContactHolds,canonicalIdentity,assertIdentitySalesAllowed,lockIdentityRegistry,projectIdentityProfiles,identityProjectionRows} from './identityConsolidation.ts';
import {attachQuestionnaireBasicSources} from './questionnaireSources.ts';
import {saveAttendance} from "./attendance.ts";
import {ownerAssignmentBody,changeLeadOwner,ownerReceipt} from './ownerAssignment.ts';
import {containsRemovedProfileMetadata} from './removedProfileMetadata.ts';
import {hasInapplicableExamPlan,hasHskQuestionnaireGoal,validateQuestionnaireAnswers} from '../../src/utils/crmQuestionnaire.ts';
import {attachEnrollmentEvidence} from './enrollmentEvidence.ts';
import {salesProgressStages} from '../../src/utils/crmSalesProgress.ts';
import {contactOverview} from '../../src/utils/crmContactOverview.ts';
import {campaignSaveResultHandler} from './campaignSaveResults.ts';
import {correctedSignalSources} from '../../src/utils/crmExtractionEvidence.ts';
import {extractionHints} from '../../src/utils/crmExtractionHints.ts';
import {initialTierProvenance} from './tierProvenance.ts';
import {randomUUID} from 'node:crypto';
import {recordProfileUpdates} from './dynamicProfile.ts';
import {profileFields,basicProfileFields,dynamicProfileHints} from '../../src/utils/crmDynamicProfile.ts';
import {attachInteractionTimelines} from './interactionTimeline.ts';
import {saveSimpleSalesWorkflow as saveSalesWorkflow} from './simpleSalesWorkflow.ts';
import {mergePolicyTopic,topicPatch,type PolicyTopic} from '../../src/utils/crmPolicyTopics.ts';
import {requestDeadline} from './taskManagement.ts';
import {isCrmManager} from '../../src/utils/crmOutreach.ts';
import {attachIdentity,pendingIdentity,discoverIdentity,identityControls} from './identityReview.ts';
import {leadChanges} from "./leadChanges.ts";
import {promotionAttribution} from "./campaignPromotion.ts";
import {validContactEmail, CONTACT_EMAIL_ERROR} from "../../src/utils/contactEmail.ts";
import {validContactPhone, CONTACT_PHONE_ERROR} from "../../src/utils/contactPhone.ts";
import {attachFactMilestones} from "./factMilestones.ts";
import { attachBuyingEvidence } from "./buyingEvidence.ts";
import { attachPurchaseIntentSuggestions } from "./purchaseIntentSuggestions.ts";
import {mountTrustRoutes} from "./trustRoutes.ts";
import {fact,contactsConflict,stageFact,engagement,normalizeContactPhone} from "./trustWorkflow.ts";
import { mountAccessOperations } from "./accessOperations.ts";
import { mountAccessHandovers } from "./accessHandovers.ts";
import { mountAccessRecovery } from "./accessRecovery.ts";
import { accessRestoreGate } from "./accessRecoveryState.ts";
import { trustedOrigin, validMutationOrigin } from "./accessTransport.ts";
import {mountAiServiceConfig} from './aiServiceConfig.ts';
import {mountGoalReviewRoute} from './goalReview.ts';
import {mountAccessManagement} from './accessManagement.ts';
import {permittedRecord,canClaimRecord} from '../../src/utils/accessControl.ts';
import { contactStatistics } from "../../src/utils/crmContact.ts";
import { processMetrics } from "../../src/utils/crmProcessMetrics.ts";
import { firstTouchAttribution } from "./attribution.ts";
import { WorkflowValidationError } from "./salesWorkflow.ts";
import {
  parseLeadFilters,
  filterAndSummarize,
} from "../../src/utils/crmLeadFilters.ts";
import {
  taskDeadline,
  leadTier,
  ensureFollowup,
  followupReply,
  type FollowupAction,
} from "./followup.ts";
import { mountLocalAuth } from "./localAuth.ts";
import { normalizeCrmMessage } from "../../src/utils/crmMessageTime.ts";
import { safeHskResult } from "../../src/data/hskReportHistory.ts";
import type { Express, Request, Response } from "express";
import {LARK_GROUP,notificationGroupIds} from "../../src/utils/notificationGroupTargets.ts";
import {isEnrollmentNotification,isEnrollmentOwnerNotice} from '../../src/utils/enrollmentNotification.ts';
import {deleteNotificationGroupChannel, lockNotificationGroupChannels, notificationGroupPolicyReferences} from "./notificationGroupChannels.ts";
import {deleteNotificationPolicy} from "./notificationPolicyDeletion.ts";
import {isSystemLarkGroup, readSystemLarkGroupIds, systemLarkGroupName} from "./larkSystemChannels.ts";
import {isolatedLarkRuntime,confirmedLarkTestPlan,personalLarkChannel,PERSONAL_CHANNEL_SETTING} from "./larkChannelModes.ts";
import {readLarkBusinessContext,larkBusinessDelivery} from './larkDeliveryDiagnostics.ts';
import { encryptGroupWebhook, groupWebhookUsesEnvironment, publicGroupChannelConfig, usesEnvironmentGroupWebhook, usesLegacyProductionGroupWebhook, validWebhook } from "./larkGroupWebhook.ts";
import { findLarkChannelTest, planGroupChannelTest, recordLarkChannelTest, sendGroupChannelTest, type LarkChannelTestReceipt } from "./larkGroupChannelTest.ts";
import { larkBindings } from "./larkApp.ts";
import { planPersonalChannelTest, sendPersonalChannelTest } from "./larkPersonalChannelTest.ts";
import {
  channelConnection,
  groupRateLimit,
  CRM_LEADER_ROLE,
  recipientDisplayName,
} from "./notificationDelivery.ts";
import crypto from "node:crypto";
import { DEFAULT_CRM_POLICY_CONFIG } from "../../src/types/crmPolicyConfig.ts";
import { effectivePolicy, mergePolicyConfig, policySla } from "../../src/utils/crmPolicyConfigValidation.ts";
import {
  pool,
  tx,
  id,
  event,
  initialize,
  databaseConfigured,
} from "./store.ts";
import { platform, allowed, type Employee } from "./identity.ts";
import {
  defaults,
  isRetiredNotificationEvent,
  validate,
  sla,
  schedule,
  withCalendarMode,
  resolveCalendar,
  globalWorkCalendar,
  type Rule,
} from "./policy.ts";
import { getSystemInstruction } from "../../src/data/knowledgeBase.ts";
import { loadCampaigns } from "../campaignStorage.ts";
import { mountHskAssessments } from "./assessments.ts";
import {readBrowserContactPrefill} from './contactPrefill.ts';
const cookieName = portalVisitorCookie;
async function issueVisitor(res: Response) {
  const token = crypto.randomBytes(32).toString("hex");
  const row = (await pool.query(
    "INSERT INTO visitor_sessions(id,expires_at) VALUES(:p1,UTC_TIMESTAMP(6)+INTERVAL 30 day)",
    [token],
  )).rows[0];
  res.append("Set-Cookie",
    `${cookieName}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000${process.env.NODE_ENV === "production" ? "; Secure" : ""}`);
  return row;
}
async function visitor(req: Request, res: Response) {
  if (res.locals.portalVisitor) return res.locals.portalVisitor;
  const token = portalVisitorToken(req.headers.cookie);
  const existing =
    token &&
    (
      await pool.query(
        "SELECT * FROM visitor_sessions WHERE id=:p1 AND expires_at>UTC_TIMESTAMP(6)",
        [token],
      )
    ).rows[0];
  const row = existing || await issueVisitor(res);
  const expected = req.headers['x-visitor-scope'];
  if (expected && expected !== crypto.createHash('sha256').update(row.id).digest('hex')) fail(409, 'Visitor identity changed');
  res.locals.portalVisitor = row;
  return row;
}
function wrap(fn: (req: Request, res: Response) => Promise<any>) {
  return (req: Request, res: Response) => {
    Promise.resolve().then(()=>{if(containsRemovedProfileMetadata(req.body))fail(400,"不支持的资料字段");return fn(req,res);}).catch((e) => {
      const status = (e as any).status || 503;
      // Business rejections (fail(4xx)) stay at warn; only service failures are error-level.
      if(status>=500)reportHttpFailure(e,'runtime',status);else log.warn("http.error", { method: req.method, status, traceId: res.locals.traceId, ...requestErrorContext(req,e) });
      if (!res.headersSent)
        res.status(e.status || 503).json({
          saved: typeof e.saved === "boolean" ? e.saved : undefined,
          error: e.status
            ? e.message
            : "Storage or service unavailable; not saved",
        });
      else res.end();
    });
  };
}
function fail(status: number, message: string): never {
  throw Object.assign(Error(message), { status });
}
async function own(req: Request, res: Response) {
  const v = await visitor(req, res);
  const row = (
    await pool.query(
      "SELECT * FROM conversations WHERE id=:p1 AND visitor_id=:p2",
      [req.body?.conversationId || req.params.id, v.id],
    )
  ).rows[0];
  if (!row) fail(404, "Conversation not found");
  return row;
}
async function currentVisitorChat(db: Pick<typeof pool, 'query'>, visitorId: string) {
  return (await db.query(
    "SELECT * FROM conversations WHERE visitor_id=:p1 AND source IN ('homepage_widget','standalone_chat') AND (attribution->>'$.chatStartOrder' IS NOT NULL OR EXISTS(SELECT 1 FROM messages WHERE conversation_id=conversations.id)) ORDER BY CAST(COALESCE(attribution->>'$.chatStartOrder','0') AS UNSIGNED) DESC, updated_at DESC, id DESC LIMIT 1",
    [visitorId],
  )).rows[0];
}
export async function conversationSnapshot(row: {id:string;source:string;attribution:unknown}, view:'full'|'workspace'='full') {
  const messages = (await pool.query(
    view==='workspace'
      ? "SELECT conversation_id,request_id,role,content,status,metadata,created_at FROM messages WHERE conversation_id=:p1 ORDER BY sequence"
      : "SELECT * FROM messages WHERE conversation_id=:p1 ORDER BY sequence",
    [row.id],
  )).rows;
  return {conversation:{id:row.id,source:row.source,attribution:row.attribution},messages};
}
async function chatEntrySurface(value: unknown, conv: {id:string;visitor_id:string;source:string}, db: Pick<typeof pool,'query'>) {
  if (value === undefined) return conv.source;
  if (value !== 'homepage_widget' && value !== 'standalone_chat') fail(400,'Invalid chat entry');
  if ((await currentVisitorChat(db, conv.visitor_id))?.id !== conv.id)
    throw Object.assign(Error('Current conversation changed'), {status:409, saved:false});
  return value;
}
function requestPermission(req:Request,original:string){
 const path=req.originalUrl.split('?')[0];
 if(original==='notifications.manage'){
  if(path.includes('/policy-config'))return 'crm.operations.manage';
  if(path.includes('/campaigns'))return 'campaigns.manage';
  return ['GET','HEAD'].includes(req.method)?'notifications.read':'notifications.manage';
 }
 if(original==='crm.write'){
  if(req.method==='PATCH'&&path.includes('/leads/')&&ownerAssignmentBody(req.body))return 'crm.assign';
  if(/\/(?:logs|follow-up|contact-arrangement|information|task-actions|identity-actions|engagement-actions)$/.test(path)||path.includes('/tasks/'))return 'crm.followup';
  if(path.endsWith('/attendance'))return 'crm.attendance';
 }
 return original;
}
function requestAllowed(e:Employee,profile:any,req:Request,permission='crm.write'){
 if(!e.grants)return allowed(e,profile,permission==='crm.read'?'read':'write');
 let action=requestPermission(req,permission);if(action==='crm.assign'&&!e.permissions.includes('crm.assign'))action='crm.write';return allowed(e,profile,'read')&&(action==='crm.read'||permittedRecord(e,profile,action));
}
async function staff(req: Request, permission = "crm.read") {
  const e = await platform.authenticate(req);
  if (!e) fail(401, "Education platform authentication required");
  let action=e.grants ? requestPermission(req,permission) : permission;
  if(action==='crm.assign'&&!e.permissions.includes('crm.assign'))action='crm.write';
  if (!e.permissions.includes(action)) fail(403, "Permission denied");
  return e;
}
async function leadAccess(req: Request, permission = "crm.read") {
  const e = await staff(req, permission);
  let l = (
    await pool.query("SELECT * FROM portal_leads WHERE id=:p1", [
      req.params.id || req.body.leadId,
    ])
  ).rows[0];
  if(!l)fail(404,'Lead not found');
  const identityEndpoint=/\/(identity-comparison|identity-actions|operations)(?:\/|$)/.test(req.path);
  if(l.profile.identityMergedInto){
    const root=await canonicalIdentity(pool,l.id);
    if(!root||!requestAllowed(e,root.profile,req,permission))fail(404,'Lead not found');
    if(!identityEndpoint){
      if(!['GET','HEAD'].includes(req.method))fail(409,'IDENTITY_RECORD_MERGED');
      l={...l,...root,profile:{...root.profile,identityResolvedFrom:l.id}};
    }
  }else if(!requestAllowed(e,l.profile,req,permission))fail(404,'Lead not found');
  if(!['GET','HEAD'].includes(req.method)&&!identityEndpoint&&!req.path.endsWith('/contact-authorization'))await assertIdentitySalesAllowed(pool,l.id);
  if(['GET','HEAD'].includes(req.method)&&!identityEndpoint)l.profile=(await projectIdentityProfiles(pool,[l.profile]))[0]||l.profile;
  return { e, l };
}
async function attachEnrollmentEmailVerification(db:any,leads:any[]){
 const ids=leads.filter(l=>l.enrollmentEmailPending===true).map(l=>l.id);if(!ids.length)return;
 const rows=(await db.query(`SELECT p.lead_id,i.mail_state,i.mail_attempts,i.last_mail_at,i.data FROM enrollment_application_intents i JOIN enrollment_intent_customers p ON p.environment=i.environment AND p.id=i.customer_id
  WHERE p.environment=:p1 AND p.lead_id IN (SELECT id FROM JSON_TABLE(:p2,'$[*]' COLUMNS(id VARCHAR(191) PATH '$')) AS visible_ids) AND i.verified_at IS NULL AND i.state<>'superseded' ORDER BY i.updated_at DESC,i.id`,[metaEnvironment(),JSON.stringify(ids)])).rows;
 for(const lead of leads){const row=rows.find((r:any)=>r.lead_id===lead.id);if(row)lead.enrollmentEmailVerification={state:row.mail_state,attempts:Number(row.mail_attempts),acceptedAttempts:Number(row.data?.mailAcceptedAttempts??0),lastMailAt:row.last_mail_at?(row.last_mail_at instanceof Date?row.last_mail_at:new Date(String(row.last_mail_at).replace(' ','T').replace(/Z?$/,'Z'))).toISOString():null};}
}
async function visibleLeadProfiles(e: any) {
  const snapshot = (await pool.query("SELECT DATE_FORMAT(UTC_TIMESTAMP(6),'%Y-%m-%dT%H:%i:%s.%fZ') AS cutoff")).rows[0].cutoff;
  const leads = await projectIdentityProfiles(pool,(await pool.exportLeads([])).rows
    .map((r) => ({
      ...r.profile,
      chatTranscript: (r.profile.chatTranscript || []).map(normalizeCrmMessage),
    }))
    .filter((p) => allowed(e, p)));
  await attachLeadAttention(e, leads, snapshot);
  await attachEnrollmentEmailVerification(pool,leads);
  await attachEnrollmentApplicationSummaries(pool,leads);
  await attachBuyingEvidence(pool,leads);
  await attachPurchaseIntentSuggestions(pool,leads,e);
  await attachFactMilestones(pool,leads);
  await attachPaymentSummaries(pool,leads);
  return leads;
}
async function attachLeadAttention(e: any, leads: any[], snapshot?: string) {
  await attachQuestionnaireBasicSources(pool,leads);
  await attachEnrollmentEvidence(pool,leads);
  await attachIdentity(pool,e,leads);
  await attachIdentityContactHolds(pool,leads);
  await attachInteractionTimelines(pool,leads);
  const textExtractions=leads.length?(await pool.query("SELECT id,lead_id,source_type,source_id,status,input,output,created_at FROM crm_ai_extractions WHERE status='completed' AND JSON_CONTAINS(:p1,JSON_QUOTE(lead_id)) ORDER BY created_at DESC,id DESC",[JSON.stringify(leads.map(l=>l.id))])).rows:[];
  const attention = (await pool.leadAttention([e.id, leads.map(l=>l.id), snapshot])).rows;
  const requests=await identityProjectionRows(pool,leads,"SELECT * FROM crm_engagements WHERE kind='task_request' AND JSON_CONTAINS(:p1,JSON_QUOTE(lead_id))");
  const pendingMap=new Map<string,number>();for(const r of requests)pendingMap.set(r.lead_id,(pendingMap.get(r.lead_id)||0)+1);
  const cuePolicy=(await pool.query("SELECT value FROM portal_settings WHERE id='crm_policy'")).rows[0]?.value?.inactivityWatchdog;
  const byId = new Map(attention.map((a) => [a.id, a]));
  for (const lead of leads) {
    const a = byId.get(lead.id);
    Object.defineProperty(lead, "_taskHistory", {
      value: a?.history || [],
      enumerable: false,
    });
    lead.contactStats = contactStatistics(lead);
    lead.extractionSignalCorrections=correctedSignalSources(textExtractions.filter((r:any)=>r.lead_id===lead.id));
    lead.informationHints=[...extractionHints(textExtractions.filter((r:any)=>r.lead_id===lead.id)),...dynamicProfileHints(lead)];
    lead.contactOverview=contactOverview(lead,{inactivityWatchdog:cuePolicy});
    lead.attention = {
      inactivity: lead.contactOverview.stale,
      requestCount: pendingMap.get(lead.id)||0,
      latest: a?.latest,
      customerRequests:requests.filter((r:any)=>r.lead_id===lead.id).map((r:any)=>({id:r.id,dueAt:r.data.dueAt,action:r.data.action,state:r.state})),
      tasks: (a?.tasks || []).map((t:any)=>({...t,requestDueAt:requestDeadline(t,requests)})),
      isMine:
        lead.owner === e.id || (a?.tasks || []).some((t) => t.ownerId === e.id),
    };
  }

}
export async function mountPortal(app: Express) {
  app.use(metaRequestContext);
  if (!databaseConfigured()) {
    app.use(
      [
        "/api/portal",
        "/api/crm",
        "/api/chatbot-inquiry",
        "/api/standalone-chat-lead",
      ],
      (_q, r) => {
        r.status(503).json({ error: "Database configuration required" });
      },
    );
    return;
  }
  await initialize(); // Read-only preflight; never initialize or repair the database on boot.
  mountCourseRoutes(app,{wrap,staff,authenticate:(q:Request)=>platform.authenticate(q)});
  app.use(accessRestoreGate);
  mountEnrollmentCatalog(app, { wrap, staff });
  mountFaculty(app,{wrap,staff,authenticate:q=>platform.authenticate(q)});
  mountEnrollmentManagement(app, wrap, staff);
  mountEnrollmentApplication(app, { wrap, staff, visitor });
  app.get(advisorServiceHoursPath,wrap(async(_req,res)=>{
    const value=(await pool.query("SELECT value FROM portal_settings WHERE id='sla'")).rows[0]?.value;
    const calendar=globalWorkCalendar(value);
    res.set('Cache-Control','no-store').json({
      service:calendar.source==='sla'?advisorServiceHours(new Date(),calendar):null,
    });
  }));
  mountOperationsDashboard(app, wrap, staff);
  mountEnrollmentMail(app,{wrap,staff});
  mountAccessOperations(app);
  mountLocalAuth(app, (req) => platform.authenticate(req));
  mountAccessHandovers(app);
  mountAccessRecovery(app);
  mountAccessManagement(app);
  mountLarkSelfService(app);
  mountAiServiceConfig(app);
  mountIntegrationCredentials(app,{pool,tx: work => tx((db: any)=>operationContext.run(db,()=>work(db)))});
  mountWhatsAppRoutes(app,visitor);
  mountReceptionRoutes(app);
  mountConsultationMonitorRoutes(app);
  mountMetaPublic(app,{pool,tx:work=>tx(work),wrap,visitor});
  mountGoalReviewRoute(app,{wrap,leadAccess});
  app.use("/api", (req, res, next) => {
    if (
      process.env.PLATFORM_MODE === "local" &&
      req.path.startsWith("/crm") &&
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      req.headers.origin !== trustedOrigin(req)
    ) {
      res.status(403).json({ error: "Origin mismatch" });
      return;
    }
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      req.headers.origin &&
      req.headers.origin !== trustedOrigin(req)
    ) {
      res.status(403).json({ error: "Origin mismatch" });
      return;
    }
    next();
  });
  app.get(
    "/api/portal/ready",
    wrap(async (_req, res) => {
      await pool.query("SELECT 1");
      res.json({ ready: true });
    }),
  );
  app.get(
    "/api/portal/employees",
    wrap(async (req, res) => {
      await staff(req);
      res.json((await platform.employees()).map(e=>({id:e.id,displayName:e.displayName,active:e.active,roles:e.roles,roleLabels:e.roleLabels,permissions:e.permissions.filter(p=>['crm.read','crm.own','crm.followup'].includes(p)),grants:e.grants?{}:undefined})));
    }),
  );
  app.get(
    "/api/portal/session",
    wrap(async (req, res) => {
      const v = await visitor(req, res);
      const lead = v.lead_id ? (await pool.query(`SELECT profile FROM portal_leads WHERE id=:p1`,[v.lead_id])).rows[0]?.profile : null;
      // Return only learner-facing questionnaire fields, never internal CRM notes or routing.
      const publicFields = ['id','fullName','whatsapp','email','currentStatus','goal','goals','city','cityDetail','mode','reportedLevel','levelState','language','submittedAt'];
      res.setHeader('Cache-Control','no-store');
      res.json({
        registered: !!v.lead_id,
        cacheScope: crypto.createHash("sha256").update(v.id).digest("hex"),
        profile: lead ? Object.fromEntries(publicFields.filter(k=>lead[k]!==undefined).map(k=>[k,lead[k]])) : null,
      });
    }),
  );
  app.get('/api/portal/contact-prefill',wrap(async(req,res)=>{
    const own=await visitor(req,res);res.setHeader('Cache-Control','no-store');res.setHeader('Vary','Cookie');
    res.json(await readBrowserContactPrefill(pool,own.id));
  }));
  app.post("/api/portal/new-person",wrap(async(req,res)=>{
    await visitor(req,res);
    await issueVisitor(res);
    res.clearCookie(enrollmentSessionCookie,{path:"/api/enrollment",httpOnly:true,secure:req.secure,sameSite:"strict"});
    res.json({success:true});
  }));
  app.post(
    "/api/portal/conversations",
    wrap(async (req, res) => {
      const v = await visitor(req, res);
      const source = req.body.source;
      if (!["homepage_widget", "standalone_chat"].includes(source))
        fail(400, "Invalid source");
      const shared = req.body.shared === true;
      if (shared && req.body.newSession === true && typeof req.body.previousConversationId !== 'string')
        fail(400, 'Current conversation required');
      const row = await tx(async (c) => {
        const visitorRow = (await c.query(
          "SELECT * FROM visitor_sessions WHERE id=:p1 FOR UPDATE",
          [v.id],
        )).rows[0];
        const current = shared ? await currentVisitorChat(c, v.id) : undefined;
        const startFresh = req.body.newSession === true && current?.id === req.body.previousConversationId;
        const old = shared ? (startFresh ? undefined : current) :
          !req.body.newSession &&
          (
            await c.query(
              "SELECT * FROM conversations WHERE visitor_id=:p1 AND source=:p2 AND updated_at>UTC_TIMESTAMP(6)-INTERVAL 30 minute ORDER BY updated_at DESC LIMIT 1",
              [v.id, source],
            )
          ).rows[0];
        if (old) {
          // Pin the most recently active legacy chat on first use. Late work in
          // another tab must not replace the current conversation after a reset.
          if (shared && !old.attribution?.chatStartOrder)
            await c.query("UPDATE conversations SET attribution=JSON_SET(attribution,'$.chatStartOrder',CAST(:p2 AS UNSIGNED)) WHERE id=:p1",
              [old.id, Date.now()]);
          return old;
        }
        const chatStartOrder = Math.max(Date.now(), Number(current?.attribution?.chatStartOrder ?? 0) + 1);
        const row = (
          await c.query(
            "INSERT INTO conversations(id,visitor_id,lead_id,source,attribution) VALUES(:p1,:p2,:p3,:p4,:p5)",
            [
              id(),
              v.id,
              visitorRow.lead_id,
              source,
              {
                page: chatLandingPage(shared ? current?.attribution?.page ?? req.body.page : req.body.page),
                ...(shared && {chatStartOrder, chatRestarted:startFresh, chatOriginSource:current?.attribution?.chatOriginSource ?? current?.source ?? source}),
              },
            ],
          )
        ).rows[0];
        if (visitorRow.lead_id) {
          const last = (
            await c.query(
              "SELECT updated_at FROM conversations WHERE (lead_id=:p1 OR lead_id IN (SELECT id FROM portal_leads WHERE profile->>'$.identityMergedInto'=:p1)) AND id<>:p2 ORDER BY updated_at DESC LIMIT 1",
              [visitorRow.lead_id, row.id],
            )
          ).rows[0];
          if (
            !last ||
            Date.now() - new Date(last.updated_at).getTime() > 86400000
          )
            await event(c, "conversation.reactivated", visitorRow.lead_id, { source,conversationId:row.id });
        }
        return row;
      });
      if (shared && req.body.includeHistory === true) {
        const snapshot = await conversationSnapshot(row,'workspace');
        const historyDigest = crypto.createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
        res.setHeader('Cache-Control','no-store');
        res.json({conversationId:row.id,historyDigest,
          ...(req.body.historyDigest===historyDigest ? {historyUnchanged:true} : {snapshot})});
      } else res.json({ conversationId: row.id });
    }),
  );
  app.get(
    "/api/portal/conversations/:id",
    wrap(async (req, res) => {
      const c = await own(req, res);
      res.setHeader('Cache-Control','no-store');
      if(req.query.view==='reference'){
        res.json({conversation:{id:c.id,source:c.source}});
        return;
      }
      res.json(await conversationSnapshot(c));
    }),
  );
  mountHskAssessments(app);
  app.get('/api/portal/registrations/:submissionId',wrap(async(req,res)=>{
    const v=await visitor(req,res);
    const submissionId=registrationSubmissionId({submissionId:req.params.submissionId});
    const receipt=await tx(async(c:any)=>{
      const locked=(await c.query('SELECT * FROM visitor_sessions WHERE id=:p1 FOR UPDATE',[v.id])).rows[0];
      const row=(await c.query("SELECT visitor_id,lead_id,payload FROM site_submissions WHERE kind='registration' AND request_id=:p1",[registrationReceiptKey(v.id,submissionId)])).rows[0];
      if(!row||row.visitor_id!==v.id||row.lead_id!==locked.lead_id)fail(404,'Registration result not found');
      return row.payload;
    });
    res.setHeader('Cache-Control','no-store');res.json({success:true,saved:true,submissionId,...receipt});
  }));
  const register = wrap(async (req, res) => {
    validateQuestionnaireAnswers(req.body);
    const submissionId=registrationSubmissionId(req.body);
    const fingerprint=registrationFingerprint(req.body);
    const {submissionId:_submissionId,...b} = req.body;
    validateQuestionnaireAnswers(b);
    const v = await visitor(req, res);
    if (
      [
        "quizScore",
        "quizMaxScore",
        "totalQuestions",
        "levelConfirmed",
        "quizResultSummary",
        "quizBreakdown",
        "latestAssessment",
      ].some((k) => b[k] !== undefined)
    )
      fail(
        400,
        "Submit answers through the assessment endpoint; client scores are not accepted",
      );
    // Hidden/inapplicable fields are not customer answers. Older clients must not save a default plan.
    if (hasInapplicableExamPlan(b))
      fail(400, "未选择HSK备考目标，不能保存考试计划");
    for (const field of ["whatsapp", "phone"]) {
      if (b[field] !== undefined && typeof b[field] !== "string") fail(400, CONTACT_PHONE_ERROR);
    }
    if (!validContactPhone(b.whatsapp || b.phone || "", false)) fail(400, CONTACT_PHONE_ERROR);
    if (!validContactEmail(b.email === undefined ? "" : b.email, false)) fail(400, CONTACT_EMAIL_ERROR);
    const name = String(b.fullName || "").trim(),
      phone = String(b.whatsapp || b.phone || "").trim(),
      email = String(b.email || "")
        .trim()
        .toLowerCase();
    if (
      !name ||
      (!phone && !email) ||
      name.length > 200 ||
      phone.length > 40 ||
      email.length > 254
    )
      fail(400, "Contact fields required");
    const result = await tx(async (c) => {
      await lockIdentityRegistry(c);
      const locked = (
        await c.query(
          "SELECT * FROM visitor_sessions WHERE id=:p1 FOR UPDATE",
          [v.id],
        )
      ).rows[0];
      const receiptKey=registrationReceiptKey(v.id,submissionId);
      const previous=(await c.query("SELECT input_hash,visitor_id,lead_id,payload FROM site_submissions WHERE kind='registration' AND request_id=:p1",[receiptKey])).rows[0];
      if(previous){
        if(previous.input_hash!==fingerprint)fail(409,'Registration submission conflict');
        if(previous.visitor_id!==v.id||previous.lead_id!==locked.lead_id)fail(409,'Visitor identity changed');
        return previous.payload;
      }
      const leadId = locked.lead_id || id();
      const existing =
        (
          await c.query(
            "SELECT profile FROM portal_leads WHERE id=:p1 FOR UPDATE",
            [leadId],
          )
        ).rows[0]?.profile || {};
      if(contactsConflict(existing,b)) fail(409,"Contact identity changed; start a separate visitor session");
      // Hold the campaign row through registration, just as manual review does.
      const promotion = await promotionAttribution(c, existing, b, true);
      let profile:any = {
        ...existing,
        ...firstTouchAttribution(existing, b),
        ...(existing.quizScore !== undefined && !existing.assessmentProvenance
          ? { assessmentProvenance: "legacy_unverified" }
          : {}),
        id: leadId,
        name,
        fullName: name,
        whatsapp: phone,
        email,
        team: existing.team || "sales",
        owner: existing.owner || null,
        currentStage: existing.currentStage || "progress:unreached",
        tier: existing.tier || "Unqualified",
        submittedAt: existing.submittedAt || new Date().toISOString(),
        entryPoint: existing.entryPoint || b.entryPoint || "homepage_widget",
        promotionEntryPoint: existing.promotionEntryPoint || (!locked.lead_id ? promotionEntryPoint(b.promotionEntryPoint) : undefined),
        ...promotion,
      };
      if (!locked.lead_id) {
        profile.ownerChangedAt = new Date().toISOString();
        profile.stageUpdatedAt = profile.submittedAt;
      }
      for (const k of [
        "currentStatus",
        "goal",
        "reportedLevel",
        "levelState",
        "city",
        "mode",
        "buyingSignal",
      ])
        if (b[k] !== undefined) profile[k] = b[k];
      for (const k of ["goals", "buyingSignals"])
        if (b[k] !== undefined) {
          if (
            !Array.isArray(b[k]) ||
            b[k].length > 8 ||
            b[k].some((v: unknown) => typeof v !== "string" || v.length > 160)
          )
            fail(400, "Invalid consultation preferences");
          profile[k] = b[k];
        }
      if (
        [profile.goal, ...(profile.goals || [])].includes(
          "Prepare for HSK certification",
        ) &&
        typeof b.hskExamPlan === "string"
      )
        profile.hskExamPlan = b.hskExamPlan.slice(0, 160);
      const numbered = await c.query(
        locked.lead_id
          ? "UPDATE portal_leads SET profile=:p2 WHERE id=:p1"
          : "INSERT INTO portal_leads(id,profile) VALUES(:p1,:p2)",
        [leadId, profile],
      );
      profile.businessNumber = numbered.rows[0].business_number;
      const questionnaireFactId=randomUUID();
      const fieldInput:any={};for(const k of Object.keys({...profileFields,...basicProfileFields})){if(k==='hskExamPlan'&&!hasHskQuestionnaireGoal(b.goal,b.goals))continue;if(b[k]!==undefined&&b[k]!==null&&b[k]!==''&&(!Array.isArray(b[k])||b[k].length))fieldInput[k]=b[k];if(existing[k]!==undefined)profile[k]=existing[k];else delete profile[k];}
      const updated=await recordProfileUpdates(c,profile,fieldInput,null,{actor:'visitor',sourceType:'questionnaire',sourceRecordId:questionnaireFactId,basisFactIds:[questionnaireFactId],occurredAt:new Date().toISOString(),recordedAt:new Date().toISOString(),reason:'客户提交问卷'});
      profile=updated.profile;await c.query('UPDATE portal_leads SET profile=:p2 WHERE id=:p1',[leadId,profile]);

      await c.query("UPDATE visitor_sessions SET lead_id=:p1 WHERE id=:p2", [
        leadId,
        v.id,
      ]);
      await c.query(
        "UPDATE conversations SET lead_id=:p1 WHERE visitor_id=:p2",
        [leadId, v.id],
      );
      const matches=await discoverIdentity(c,v.id,leadId,profile);
      if(!locked.lead_id&&matches||profile.identityLifecycle==='pending'){
        profile.identityLifecycle='pending';
        delete profile.currentStage;delete profile.tier;delete profile.stageUpdatedAt;
        await c.query('UPDATE portal_leads SET profile=:p2 WHERE id=:p1',[leadId,profile]);
      }
      if (!locked.lead_id&&!matches) {
        const s = (
          await c.query("SELECT value FROM portal_settings WHERE id='sla'")
        ).rows[0].value;
        profile.tier = leadTier(profile);
        Object.assign(profile,initialTierProvenance(profile,questionnaireFactId,new Date().toISOString()));
        const { due, snapshot } = taskDeadline(profile, "consultation", s);
        const taskId = id();
        profile.slaDueTime = due.toISOString();
        await c.query("UPDATE portal_leads SET profile=:p2 WHERE id=:p1", [
          leadId,
          profile,
        ]);
        await c.query(
          "INSERT INTO followup_tasks(id,lead_id,kind,owner_id,due_at) VALUES(:p1,:p2,:p3,:p4,:p5)",
          [taskId, leadId, "consultation", profile.owner || null, due],
        );
        await event(c, "lead.created", leadId, {
          source: b.entryPoint || "homepage_widget",
          questionnaireFactId,
          taskId,
          sla: snapshot,
        });
      }
      await linkConsultationCustomer(c,locked.id,leadId);
      await recordMetaCustomer(c,leadId,{email,phone,age:b.age,isNew:!locked.lead_id,pending:profile.identityLifecycle==='pending',selection:b.enrollmentContext});
      // Anonymous follow-up messages are already saved; link them without copying messages.
      const pending = (
        await c.query(
          "SELECT m.id,m.request_id,m.metadata,c.id conversation_id,c.source FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE c.visitor_id=:p1 AND m.role='assistant' AND NULLIF(JSON_UNQUOTE(JSON_EXTRACT(m.metadata,'$.followupAction')),'null') IN ('handoff','booking','enrollment') AND NULLIF(JSON_UNQUOTE(JSON_EXTRACT(m.metadata,'$.taskId')),'null') IS NULL ORDER BY m.sequence",
          [v.id],
        )
      ).rows;
      // Only this registration's newly linked requests become conversion receipts.
      // Existing recorded requests are not replayed when contact details are edited.
      const advisorRequests:any[]=[];
      for (const message of pending) {
        const action = message.metadata.followupAction as FollowupAction;
        const outcome = await ensureFollowup(
          c,
          {
            id: message.conversation_id,
            lead_id: leadId,
            source: message.source,
          },
          action,
          message.request_id,
          message.metadata.language || "en",
        );
        if(action==='handoff'&&!['recorded','review_required'].includes(message.metadata.taskOperation)
          &&outcome.status==='awaiting_advisor'&&['recorded','review_required'].includes(outcome.taskOperation||''))
          advisorRequests.push({leadId,messageId:message.request_id,action,status:outcome.status,taskOperation:outcome.taskOperation});
        await c.query(
          "UPDATE messages SET metadata=JSON_SET(metadata,'$.taskId',:p2,'$.taskOperation',:p3) WHERE id=:p1",
          [message.id, outcome.taskId, outcome.taskOperation || null],
        );
      }
      const priorMessages=(await c.query("SELECT m.*,c.id AS source_conversation FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE c.visitor_id=:p1 AND (c.lead_id=:p2 OR c.lead_id IN (SELECT id FROM portal_leads WHERE profile->>'$.identityMergedInto'=:p2)) AND m.role='user'",[v.id,leadId])).rows;
      for(const m of priorMessages)await engagement(c,leadId,'message',m.source_conversation+':'+m.request_id,{conversationId:m.source_conversation,requestId:m.request_id,text:m.content,messageRecordedAt:m.created_at});
      // Link previously submitted anonymous attempts without trusting contact-supplied grades.
      await c.query(
        "UPDATE hsk_attempts SET lead_id=:p1 WHERE visitor_id=:p2 AND lead_id IS NULL",
        [leadId, v.id],
      );
      const latestRows = (
        await c.query(
          "SELECT result FROM hsk_attempts WHERE visitor_id=:p1 ORDER BY created_at DESC LIMIT 20",
          [v.id],
        )
      ).rows;
      const attempts=(await c.query("SELECT id,result FROM hsk_attempts WHERE visitor_id=:p1 AND (lead_id=:p2 OR lead_id IN (SELECT id FROM portal_leads WHERE profile->>'$.identityMergedInto'=:p2))",[v.id,leadId])).rows;
      for(const a of attempts.filter((r:any)=>r.result&&typeof r.result==='object'))await engagement(c,leadId,"assessment",a.id,{attemptId:a.id,mode:a.result.mode,score:a.result.score,maxScore:a.result.maxScore});
      const latest = latestRows
        .map((row) => safeHskResult(row.result))
        .find(Boolean);
      if (latest) {
        latest.saveStatus = "saved";
        Object.assign(profile, {
          latestAssessment: latest,
          quizScore: latest.score,
          totalQuestions: latest.questionCount,
          quizMaxScore: latest.maxScore,
          quizResultSummary: latest.summary,
          quizBreakdown: latest.breakdown,
          ...(profile.levelSource === "trial"
            ? {}
            : {
                levelConfirmed: latest.levelConfirmed,
                levelSource: "assessment",
              }),
          assessmentProvenance: "server_recomputed_adapted_paper",
        });
        await c.query("UPDATE portal_leads SET profile=:p2 WHERE id=:p1", [
          leadId,
          profile,
        ]);
      }
      if(!locked.lead_id&&!matches)profile=await assignNewLead(c,leadId,'registration')||profile;
      await fact(c,leadId,"questionnaire.submitted","visitor",{answers:b,previous:Object.fromEntries(["fullName","whatsapp","email","goal","goals","city","mode","reportedLevel"].map(k=>[k,existing[k]??null]))},questionnaireFactId);
      await c.query("INSERT INTO site_submissions(id,kind,request_id,input_hash,visitor_id,lead_id,payload) VALUES(:p1,'registration',:p2,:p3,:p4,:p5,:p6)",[randomUUID(),receiptKey,fingerprint,v.id,leadId,{lead:publicRegistrationProfile(profile),contactInput:{fullName:name,...(email?{email}:{}),...(phone?{whatsapp:phone}:{})},advisorRequests}]);
      return {lead:profile,advisorRequests};
    });
    res.setHeader('Cache-Control','no-store');
    res.json({ success: true, saved:true, submissionId, ...result });
  });
  app.post(
    [
      "/api/portal/register",
      "/api/chatbot-inquiry",
      "/api/standalone-chat-lead",
    ],
    register,
  );
  app.post(
    "/api/portal/actions",
    wrap(async (req, res) => {
      const c = await own(req, res);
      if (!["handoff", "booking", "enrollment"].includes(req.body.action))
        fail(400, "Invalid action");
      const { messageId, content } = req.body;
      if (
        typeof messageId !== "string" ||
        !messageId.trim() ||
        messageId.length > 100 ||
        typeof content !== "string" ||
        !content.trim() ||
        content.length > 5000
      )
        fail(400, "messageId and content required");
      const action = req.body.action as FollowupAction;
      const lang = ["zh", "en", "id"].includes(req.body.language)
        ? req.body.language
        : "en";
      try {
        const outcome = await tx(async (db) => {
          await db.query(
            "SELECT id FROM visitor_sessions WHERE id=:p1 FOR UPDATE",
            [c.visitor_id],
          );
          await db.query("SELECT GET_LOCK(:p1,5) AS acquired", [c.id]);
          const current = (
            await db.query("SELECT * FROM conversations WHERE id=:p1", [c.id])
          ).rows[0];
          const entrySurface = await chatEntrySurface(req.body.entrySurface,c,db);
          const old = (
            await db.query(
              "SELECT * FROM messages WHERE conversation_id=:p1 AND request_id=:p2",
              [c.id, messageId],
            )
          ).rows;
          if (old.length) {
            const user = old.find((m) => m.role === "user"),
              answer = old.find((m) => m.role === "assistant");
            if (
              user?.content !== content ||
              answer?.metadata?.followupAction !== action
            )
              fail(
                409,
                "Idempotency key reused with different action or content",
              );
            const taskId = answer.metadata.taskId;
            const task = !taskId
              ? null
              : (
                  await db.query(
                    "SELECT status FROM followup_tasks WHERE id=:p1",
                    [taskId],
                  )
                ).rows[0];
            const status = !taskId
              ? (current.lead_id && ['recorded', 'review_required'].includes(answer.metadata.taskOperation) ? "awaiting_advisor" : "contact_required")
              : task?.status === "completed"
                ? "completed"
                : "awaiting_advisor";
            return {
              taskId: taskId || null,
              taskOperation: answer.metadata.taskOperation,
              status,
              reply: followupReply(lang, status, action),
            };
          }
          if(action==='booking'&&bookingRequestSuppressed(content))
            fail(400,lang==='zh'?'当前文字是否定、历史引用或撤回预约，请作为普通咨询发送。':lang==='id'?'Pesan menyangkal, mengutip niat lama, atau menarik permintaan reservasi. Kirim sebagai konsultasi biasa.':'This message denies, quotes a past booking intention, or withdraws it. Send it as an ordinary consultation.');
          await db.query(
            "INSERT INTO messages(id,conversation_id,request_id,role,content,status,metadata) VALUES(:p1,:p2,:p3,'user',:p4,'saved',:p5)",
            [id(), c.id, messageId, content, {entrySurface}],
          );
          const result = await ensureFollowup(
            db,
            current,
            action,
            messageId,
            lang,
          );
          await db.query(
            "INSERT INTO messages(id,conversation_id,request_id,role,content,status,metadata) VALUES(:p1,:p2,:p3,'assistant',:p4,'completed',:p5)",
            [
              id(),
              c.id,
              messageId,
              result.reply,
              { followupAction: action, taskId: result.taskId, language: lang, taskOperation: result.taskOperation, entrySurface },
            ],
          );
          await db.query(
            "UPDATE conversations SET updated_at=UTC_TIMESTAMP(6) WHERE id=:p1",
            [c.id],
          );
          if (current.lead_id)
            await event(db, "conversation.updated", current.lead_id, {
              source: c.source,
              taskId: result.taskId,
            });
          return result;
        });
        res.json({ success: true, saved: true, ...outcome });
      } catch (e) {
        throw Object.assign(e, { saved: false });
      }
    }),
  );
  app.post("/api/crm/leads/sync-chat", (_q, r) => {
    r.status(410).json({ error: "Use owned conversations" });
  });
  app.get("/api/crm/lead-changes", wrap(async (req,res)=>{
    const employee=await staff(req);
    res.set("Cache-Control","no-store").json(await leadChanges(pool,employee));
  }));
  app.get(
    "/api/crm/leads",
    wrap(async (req, res) => {
      const e = await staff(req);
      const changes = await leadChanges(pool,e);
      let leads = await visibleLeadProfiles(e);
      let notificationScope:any=null;
      if(req.query.digestJob){notificationScope=await digestTargetScope(pool,String(req.query.digestJob));if(!notificationScope)fail(404,'Notification scope unavailable');const rows=(await pool.query("SELECT id,profile,created_at FROM portal_leads")).rows;const ids=new Set(rows.filter(r=>matchesDigestTarget(r.profile,r.created_at,notificationScope)).map(r=>r.id));leads=leads.filter(l=>ids.has(l.id));}
      let filters;
      try {
        filters = parseLeadFilters(req.query);
      } catch {
        fail(400, "Invalid lead filters");
      }
      const settings = (
        await pool.query(
          "SELECT id,value FROM portal_settings WHERE id IN ('sla','crm_policy')",
        )
      ).rows;
      let timezone = settings.find((r) => r.id === "sla")?.value.timezone || "Asia/Jakarta";
      if (req.query.viewerTimezone !== undefined) {
        if (typeof req.query.viewerTimezone !== 'string') fail(400, 'Invalid display timezone');
        try { new Intl.DateTimeFormat('en', {timeZone: String(req.query.viewerTimezone)}); }
        catch { fail(400, 'Invalid display timezone'); }
        timezone = String(req.query.viewerTimezone);
      }
      const config = {
        ...DEFAULT_CRM_POLICY_CONFIG,
        ...settings.find((r) => r.id === "crm_policy")?.value,
      };
      const now = Date.now();
      const servicing=enrollmentServicePolicy().servicing;
      const needsSummaryBeforeFilter=filters.sort==="priority"||filters.ownership==="unassigned";
      if(servicing&&needsSummaryBeforeFilter)await attachEnrollmentOpportunitySummaries(pool,leads);
      const result = filterAndSummarize(
        leads,
        filters,
        e.id,
        timezone,
        now,
        config,
      );
      if(servicing&&!needsSummaryBeforeFilter)await attachEnrollmentOpportunitySummaries(pool,result.leads);
      res.json({
        ...result,
        notificationScope,
        accessibleCount: leads.length,
        changeCursor: changes.cursor,
        processMetrics: processMetrics(result.leads, now),
        dataScope: e.scope,
        employeeId: e.id,
        timezone,
        ownerOptions: [...new Set(leads.map((l) => l.owner).filter(Boolean))],
      });
    }),
  );
  app.get(
    "/api/crm/leads/:id/tasks",
    wrap(async (req, res) => {
      const { l } = await leadAccess(req);
      res.json(
        (
          await pool.query(
            "SELECT * FROM followup_tasks WHERE (lead_id=:p1 OR lead_id IN (SELECT id FROM portal_leads WHERE profile->>'$.identityMergedInto'=:p1)) ORDER BY due_at",
            [l.id],
          )
        ).rows,
      );
    }),
  );
  app.get('/api/crm/leads/:id/notification-target',wrap(async(req,res)=>{
    const {l}=await leadAccess(req);const kind=String(req.query.kind||''),ref=String(req.query.ref||'');
    if(!notificationTargetKinds.includes(kind as any)||!ref||ref.length>191)fail(400,'Invalid notification target');
    const target=await resolveNotificationTarget(pool,l.id,kind,ref);if(!target)fail(404,'Notification target unavailable');res.json({leadId:l.id,...target});
  }));
  app.get('/api/crm/leads/:id/journey',wrap(async(req,res)=>{
    const {l}=await leadAccess(req);
    res.set('Cache-Control','private, no-store').json(await tx(db=>readCustomerJourney(db,metaEnvironment(),l)));
  }));
  app.get(
    "/api/crm/leads/:id",
    wrap(async (req, res) => {
      const { l, e } = await leadAccess(req);
      await attachLeadAttention(e, [l.profile]);
      if(enrollmentServicePolicy().servicing)await attachEnrollmentOpportunitySummaries(pool,[l.profile]);
      const rows = (
        await pool.query(
          "SELECT m.*,c.source FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE (c.lead_id=:p1 OR c.lead_id IN (SELECT id FROM portal_leads WHERE profile->>'$.identityMergedInto'=:p1)) ORDER BY m.sequence",
          [l.id],
        )
      ).rows;
      const transcript = rows.map(normalizeCrmMessage);
      const tasks = (
        await pool.query("SELECT * FROM followup_tasks WHERE (lead_id=:p1 OR lead_id IN (SELECT id FROM portal_leads WHERE profile->>'$.identityMergedInto'=:p1))", [
          l.id,
        ])
      ).rows;
      await attachBuyingEvidence(pool,[l.profile]);
      await attachPurchaseIntentSuggestions(pool,[l.profile],e);
      await attachFactMilestones(pool,[l.profile]);
      await attachPaymentSummaries(pool,[l.profile]);
      await attachMetaCustomerSource(pool,l.profile);
      res.json({
        ...l.profile,
        lead: { ...l.profile, chatTranscript: transcript },
        chatTranscript: transcript,
        tasks,
      });
    }),
  );
  app.get(
    "/api/crm/leads/:id/conversations",
    wrap(async (req, res) => {
      const { l } = await leadAccess(req);
      res.json(
        (
          await pool.query("SELECT * FROM conversations WHERE (lead_id=:p1 OR lead_id IN (SELECT id FROM portal_leads WHERE profile->>'$.identityMergedInto'=:p1))", [
            l.id,
          ])
        ).rows,
      );
    }),
  );
  app.post(
    "/api/crm/leads/:id/claim",
    wrap(async (req, res) => {
      const { l, e } = await leadAccess(req);
      if (!(e.grants ? e.permissions.includes("crm.claim") : e.roles?.includes("sales") && e.permissions.includes("crm.write")))
        fail(403, "Sales claim permission required");
      const lead = await tx(async (c) => {
        if((await identityControls(c)).ownerAssignmentManagerOnly&&!isCrmManager(e))fail(403,"OWNER_MANAGER_REQUIRED");
        const current = (
          await c.query(
            "SELECT profile FROM portal_leads WHERE id=:p1 FOR UPDATE",
            [l.id],
          )
        ).rows[0]?.profile;
        if (!current) fail(404, "Lead not found");
        await assertIdentitySalesAllowed(c,l.id);
        if ((await pendingIdentity(c,l.id,true)).length) fail(409,"IDENTITY_REVIEW_REQUIRED");
        if (current.owner)
          fail(409, "Lead has already been assigned; refresh the list");
        if (!allowed(e, current)) fail(404, "Lead not found");
        if(e.grants&&!canClaimRecord(e,current))fail(404,'Lead not found');
        if(enrollmentServicePolicy().servicing){
          const [profile]=await projectIdentityProfiles(c,[current]);
          if(profile){
            await attachEnrollmentOpportunitySummaries(c,[profile]);
            if(profile.enrollmentOpportunitySummary?.hasEnrollment&&profile.enrollmentOpportunitySummary.count===0){
              const tasks=await identityProjectionRows(c,[profile],"SELECT lead_id,status FROM followup_tasks WHERE status IN ('open','overdue','migration_hold') AND JSON_CONTAINS(:p1,JSON_QUOTE(lead_id))");
              const customerRequests=await identityProjectionRows(c,[profile],"SELECT lead_id,state FROM crm_engagements WHERE kind='task_request' AND state='pending' AND JSON_CONTAINS(:p1,JSON_QUOTE(lead_id))");
              if(enrollmentNeedsNoSalesClaim({...profile,attention:{tasks,customerRequests}}))
                fail(409,'ENROLLMENT_SALES_CLAIM_NOT_NEEDED');
            }
          }
        }
        const next = {
          ...current,
          owner: e.id,
          ownerChangedAt: new Date().toISOString(),
        };
        await c.query("UPDATE portal_leads SET profile=:p2 WHERE id=:p1", [
          l.id,
          next,
        ]);
        await c.query(
          "UPDATE followup_tasks SET owner_id=:p2 WHERE lead_id=:p1 AND status IN ('open','overdue','migration_hold')",
          [l.id, e.id],
        );
        await c.query(
          "INSERT INTO portal_audit(actor,action,data) VALUES(:p1,'lead.claim',:p2)",
          [e.id, { id: l.id, owner: e.id }],
        );
        auditLog(e.id, "lead.claim", { leadId: l.id });
        const ownershipFactId=randomUUID();
        await fact(c,l.id,'owner.changed',e.id,{before:null,after:e.id,beforeName:'未分配',afterName:e.displayName||e.id,reason:'自己认领',changedAt:next.ownerChangedAt,requestId:randomUUID()},ownershipFactId);
        await event(c, "conversation.updated", l.id, {
          source: "crm_assignment",
          assignmentChanged: true,factId:ownershipFactId,
        });
        return next;
      });
      res.json({ success: true, lead });
    }),
  );
  app.post(
    "/api/crm/leads/:id/attendance",
    wrap(async (req, res) => {
      const { l, e } = await leadAccess(req, "crm.write");
      const lead = await tx(c => saveAttendance(c,l.id,e.id,req.body,loadCampaigns(),current=>requestAllowed(e,current,req)));
      res.json({ success: true, lead });
    }),
  );
  app.patch(
    "/api/crm/leads/:id",
    wrap(async (req, res) => {
      const { l, e } = await leadAccess(req, "crm.write");
      const directory = await platform.employees();
      const next = await tx(async (c) => {
        const current = (
          await c.query(
            "SELECT profile FROM portal_leads WHERE id=:p1 FOR UPDATE",
            [l.id],
          )
        ).rows[0]?.profile;
        if (!current || !requestAllowed(e,current,req))
          fail(404, "Lead not found");
        await assertIdentitySalesAllowed(c,l.id);
        if(Object.hasOwn(req.body||{},'owner')){
          if(!ownerAssignmentBody(req.body))fail(400,'负责人变更必须单独保存');
          return changeLeadOwner(c,{actor:e,current,body:req.body,directory,managerOnly:(await identityControls(c)).ownerAssignmentManagerOnly,pendingIdentity:(await pendingIdentity(c,l.id,true)).length>0,fact,event});
        }
        if (
          req.body.communicationLanguage !== undefined &&
          !["en", "id", "zh", "unknown"].includes(
            req.body.communicationLanguage,
          )
        )
          fail(400, "Invalid communication language");
        if(req.body.currentStage!==undefined&&req.body.currentStage!==current.currentStage)fail(400,'请使用销售阶段独立保存入口并关联依据');
        let next = { ...current };
        if(req.body.tier!==undefined){
          if(!['Hot','Warm-Offline','Warm-Online','Cold-Nurture','School','Unqualified'].includes(req.body.tier))fail(400,'Invalid Tier');
          next.tierConfirmed=req.body.tier;
          next.tierSource='sales_confirmed';
          next.tierUpdatedAt=new Date().toISOString();
        }
        for (const k of [
          "currentStage",
          "tier",
          "nextAction",
          "communicationLanguage",
        ])
          if (req.body[k] !== undefined) next[k] = req.body[k];
        if (
          req.body.currentStage !== undefined &&
          ![
            "New",
            "Contacted",
            "Assessment Booked",
            "Assessment Done",
            "Trial Booked",
            "Trial Attended",
            "Enrolled",
            "Lost",
          ].includes(req.body.currentStage)
        )
          fail(400, "Invalid sales stage");
        if(req.body.communicationLanguage!==undefined){const changed=await recordProfileUpdates(c,{...next,communicationLanguage:current.communicationLanguage,profileFieldMeta:current.profileFieldMeta},{communicationLanguage:req.body.communicationLanguage},null,{actor:e.id,sourceType:'sales_edit',occurredAt:null,recordedAt:new Date().toISOString(),reason:'员工明确更新首选沟通语言'});next=changed.profile;}
        if (next.currentStage !== current.currentStage){
          await stageFact(c,l.id,e.id,current,{newStage:next.currentStage,expectedStage:req.body.expectedStage,expectedStageRevision:req.body.expectedStageRevision},req.body.stageReason);
          next.stageUpdatedAt = new Date().toISOString();
          next.stageRevision=(current.stageRevision||0)+1;
        }
        await fact(c,l.id,"profile.changed",e.id,{before:Object.fromEntries(Object.keys(req.body).filter(k=>k in current).map(k=>[k,current[k]])),changes:req.body});
        await c.query("UPDATE portal_leads SET profile=:p2 WHERE id=:p1", [
          l.id,
          next,
        ]);
        await c.query(
          "INSERT INTO portal_audit(actor,action,data) VALUES(:p1,:p2,:p3)",
          [e.id, "lead.update", { id: l.id, changes: req.body }],
        );
        auditLog(e.id, "lead.update", { leadId: l.id });
        return next;
      });
      res.json(next?.receipt ? {success:true,...next} : { success: true, lead: next });
    }),
  );
  app.get('/api/crm/leads/:id/owner-result/:requestId',wrap(async(req,res)=>{
    const {l,e}=await leadAccess(req);
    const saved=await ownerReceipt(pool,e,l.profile,String(req.params.requestId),(await identityControls(pool)).ownerAssignmentManagerOnly);
    res.set('Cache-Control','no-store').json({success:true,receipt:saved.receipt,lead:l.profile});
  }));
  app.get(
    "/api/crm/tasks",
    wrap(async (req, res) => {
      const e = await staff(req);
      res.json(
        (
          await pool.query(
            "SELECT t.*,l.profile FROM followup_tasks t JOIN portal_leads l ON l.id=t.lead_id",
          )
        ).rows
          .filter((t) => allowed(e, t.profile))
          .map(({ profile, ...task }) => task),
      );
    }),
  );
  app.post(
    "/api/crm/tasks/:id/activate",
    wrap(async (req, res) => {
      const e = await staff(req, "crm.write");
      const t = (
        await pool.query(
          "SELECT t.*,l.profile FROM followup_tasks t JOIN portal_leads l ON l.id=t.lead_id WHERE t.id=:p1",
          [req.params.id],
        )
      ).rows[0];
      if (!t || !requestAllowed(e,t.profile,req)) fail(404, "Task not found");
      await tx(async (c) => {
        const current = (
          await c.query(
            "SELECT profile FROM portal_leads WHERE id=:p1 FOR UPDATE",
            [t.lead_id],
          )
        ).rows[0]?.profile;
        if (!current || !requestAllowed(e,current,req))
          fail(404, "Task not found");
        await assertIdentitySalesAllowed(c,t.lead_id);
        await c.query(
          "UPDATE followup_tasks SET status='open' WHERE id=:p1 AND status='migration_hold'",
          [t.id],
        );
      });
      res.json({ success: true });
    }),
  );
  app.post(
    "/api/crm/tasks/:id/complete",
    wrap(async (req, res) => {
      const e = await staff(req, "crm.write");
      const task = (
        await pool.query(
          "SELECT t.*,l.profile FROM followup_tasks t JOIN portal_leads l ON l.id=t.lead_id WHERE t.id=:p1",
          [req.params.id],
        )
      ).rows[0];
      if (!task || !requestAllowed(e,task.profile,req))
        fail(404, "Task not found");
      fail(400, "Record a follow-up result and explicitly select the task");
    }),
  );
  app.get('/api/crm/notifications/inbox',wrap(async(req,res)=>{const e=await staff(req);res.setHeader('Cache-Control','no-store');res.json(await tx(c=>listInbox(c,e,typeof req.query.cursor==='string'?req.query.cursor:undefined,req.query.summary==='1')));}));
  app.post('/api/crm/notifications/inbox/:id/read',wrap(async(req,res)=>{const e=await staff(req);res.setHeader('Cache-Control','no-store');res.json(await tx(c=>readInbox(c,e,String(req.params.id),false)));}));
  app.post('/api/crm/notifications/inbox/:id/open',wrap(async(req,res)=>{const e=await staff(req);res.setHeader('Cache-Control','no-store');res.json(await tx(c=>readInbox(c,e,String(req.params.id),true)));}));
  app.get(
    "/api/crm/notifications",
    wrap(async (req, res) => {
      const e = await staff(req);
      res.json(
        (
          await pool.query(
            "SELECT ranked.* FROM (SELECT i.*,l.profile AS lead_profile,ROW_NUMBER() OVER (PARTITION BY i.content->>'$.leadId',i.content->>'$.event' ORDER BY j.due_at DESC,j.id DESC) AS rn FROM notification_inbox i JOIN notification_jobs j ON j.id=i.id LEFT JOIN portal_leads l ON l.id=i.content->>'$.leadId' WHERE i.employee_id=:p1) ranked WHERE rn=1 LIMIT 200",
            [e.id],
          )
        ).rows
          .filter((row) =>
            row.lead_profile
              ? allowed(e, row.lead_profile)
              : e.permissions.includes("notifications.manage"),
          )
          .map(({ lead_profile, ...row }) => row),
      );
    }),
  );
  app.get(
    "/api/crm/notification-routing",
    wrap(async (req, res) => {
      await staff(req, "notifications.manage");
      const employees = await platform.employees();
      res.json({
        mode: "owner_then_crm_leader",
        leaderRole: CRM_LEADER_ROLE,
        identityMode: process.env.PLATFORM_MODE || "disabled",
        leaders: employees
          .filter(
            (e) =>
              e.active === true &&
              (e.grants?e.permissions.includes("crm.leader"):e.roles?.includes(CRM_LEADER_ROLE)) &&
              e.permissions.includes("crm.read") &&
              e.permissions.includes("crm.assign"),
          )
          .map((e) => ({ id: e.id, scope: e.scope })),
        unresolved: "audit_and_operations_event",
        scope: "owner_based_lead_notifications",
      });
    }),
  );
  app.get(
    "/api/crm/notification-options",
    wrap(async (req, res) => {
      await staff(req, "notifications.manage");
      const options = {
        sources: ["homepage_widget", "standalone_chat", "legacy_unknown"],
        tiers: [
          "Unqualified",
          "Hot",
          "Warm-Offline",
          "Warm-Online",
          "School",
          "Cold-Nurture",
        ],
        states: [
          ...salesProgressStages.map(s=>s[0]),
          "New",
          "Contacted",
          "Assessment Booked",
          "Assessment Done",
          "Trial Booked",
          "Trial Attended",
          "Enrolled",
          "Lost",
        ],
      };
      const actualSources = (
        await pool.query(
          "SELECT DISTINCT NULLIF(JSON_UNQUOTE(JSON_EXTRACT(payload,'$.source')),'null') value FROM outbox WHERE JSON_CONTAINS_PATH(payload,'one','$.\"source\"') UNION SELECT DISTINCT source value FROM conversations",
        )
      ).rows
        .map((r) => r.value)
        .filter(
          (v) => typeof v === "string" && v.length > 0 && v.length <= 100,
        );
      options.sources = Array.from(
        new Set([...options.sources, ...actualSources]),
      );
      // Historical values remain selectable and are never silently dropped.
      const rules = (await pool.query("SELECT config FROM notification_rules"))
        .rows;
      const leads = (
        await pool.query(
          "SELECT NULLIF(JSON_UNQUOTE(JSON_EXTRACT(profile,'$.tier')),'null') tier,NULLIF(JSON_UNQUOTE(JSON_EXTRACT(profile,'$.currentStage')),'null') state,NULLIF(JSON_UNQUOTE(JSON_EXTRACT(profile,'$.team')),'null') team FROM portal_leads",
        )
      ).rows;
      for (const key of ["sources", "tiers", "states"] as const) {
        const legacy = rules.flatMap((r) =>
          Array.isArray(r.config[key]) ? r.config[key] : [],
        );
        const current =
          key === "sources"
            ? []
            : leads.map(
                (l) =>
                  l[
                    key === "tiers" ? "tier" : "state"
                  ],
              );
        options[key] = Array.from(
          new Set(
            [...options[key], ...legacy, ...current].filter(
              (v) => typeof v === "string" && v.length > 0 && v.length <= 100,
            ),
          ),
        );
      }
      res.json(options);
    }),
  );
  app.get(
    "/api/crm/notification-calendar",
    wrap(async (req, res) => {
      await staff(req, "notifications.manage");
      const value = (
        await pool.query("SELECT value FROM portal_settings WHERE id='sla'")
      ).rows[0]?.value;
      res.json(globalWorkCalendar(value));
    }),
  );
  app.get('/api/crm/notification-settings/results/:requestId',wrap(async(req,res)=>{
    const employee=await staff(req,'notifications.manage');
    if(!employee.permissions.includes('notifications.manage'))fail(403,'Permission denied');
    res.set('Cache-Control','no-store').json(await readNotificationSettingsReceipt(pool,employee.id,String(req.params.requestId)));
  }));
  app.get(
    "/api/crm/notification-rules",
    wrap(async (req, res) => {
      await staff(req, "notifications.manage");
      res.json(
        (await pool.query("SELECT * FROM notification_rules")).rows
          .filter(row => !row.config.deleted && !isRetiredNotificationEvent(row.config.event))
          .map(row => ({ ...row, config: withCalendarMode(row.config) })),
      );
    }),
  );
  app.post(
    "/api/crm/notification-rules/:id",
    wrap(async (req, res) => {
      const e = await staff(req, "notifications.manage");
      if (
        !req.body.config ||
        typeof req.body.config !== "object" ||
        Array.isArray(req.body.config)
      )
        fail(400, "Invalid policy");
      const config = withCalendarMode(req.body.config);
      if (isRetiredNotificationEvent(config.event) || isRetiredNotificationEvent(req.params.id))
        fail(400, "This notification event has been retired.");
      if(config.teams?.length)fail(400,"Retired team filters require explicit review");
      delete config.team;delete config.teams;
      // Order and proof notices also follow the customer's owner; other enrollment records stay with managers.
      config.recipient=isEnrollmentOwnerNotice(config.event)?"owner":isEnrollmentNotification(config.event)||config.event.includes("failed") || config.event==="daily.digest"?"managers":"owner";
      const calendar = (
        await pool.query("SELECT value FROM portal_settings WHERE id='sla'")
      ).rows[0]?.value;
      try {
        validate(resolveCalendar(config, calendar));
      } catch (e) {
        fail(400, (e as Error).message);
      }
      await tx(c=>writeNotificationSettings(c,e.id,'rule',String(req.params.id),req.body,async()=>{
        const groupIds = notificationGroupIds(config);
        const groupRows = await lockNotificationGroupChannels(c, groupIds);
        if (groupRows.some(row => row.config.deleted) || (config.groupIds !== undefined && groupRows.length !== groupIds.length))
          fail(409, "One or more Lark group channels are no longer available.");
        const old = (
          await c.query("SELECT version,config FROM notification_rules WHERE id=:p1 FOR UPDATE", [
            req.params.id,
          ])
        ).rows[0];
        checkNotificationSettingsVersion(req.body.expectedVersion,Number(old?.version??0));
        if (old?.config.deleted) fail(409, "This policy has been deleted. Use a new configuration ID.");
        if((old?.config.requiresRoutingReview || config.requiresRoutingReview) && req.body.confirmRoutingReset!==true){config.requiresRoutingReview=true;if(req.body.enabled===true)fail(409,"Confirm routing review before enabling");}
        if(req.body.confirmRoutingReset===true)delete config.requiresRoutingReview;
        const version = (old?.version || 0) + 1;
        await c.query(
          "INSERT INTO notification_rules(id,version,config,enabled,effective_at) VALUES(:p1,:p2,:p3,:p4,UTC_TIMESTAMP(6)) ON DUPLICATE KEY UPDATE version=:p2,config=:p3,enabled=:p4,effective_at=UTC_TIMESTAMP(6)",
          [req.params.id, version, config, req.body.enabled === true],
        );
        await c.query("INSERT INTO rule_versions VALUES(:p1,:p2,:p3)", [
          req.params.id,
          version,
          config,
        ]);
        await c.query(
          "INSERT INTO portal_audit(actor,action,data) VALUES(:p1,:p2,:p3)",
          [e.id, "rule.save", { id: req.params.id, version }],
        );
        auditLog(e.id, "rule.save");
        return {success:true};
      }));
      res.json({ success: true });
    }),
  );
  app.delete(
    "/api/crm/notification-rules/:id",
    wrap(async (req, res) => {
      const employee = await staff(req, "notifications.manage");
      const id = req.params.id;
      const version = req.body?.version;
      if (typeof id !== "string" || !Number.isSafeInteger(version) || version < 1)
        fail(400, "Invalid policy");
      const deleted = await tx(c => deleteNotificationPolicy(c, id, version, employee.id));
      res.json({ success: true, deleted });
    }),
  );
  app.post(
    "/api/crm/notification-simulate",
    wrap(async (req, res) => {
      await staff(req, "notifications.manage");
      if (
        !req.body.config ||
        typeof req.body.config !== "object" ||
        Array.isArray(req.body.config)
      )
        fail(400, "Invalid policy");
      const config = withCalendarMode(req.body.config);
      if(config.teams?.length)fail(400,"Retired team filters require explicit review");
      delete config.team;delete config.teams;
      config.recipient=config.event.includes("failed") || config.event==="daily.digest"?"managers":"owner";
      const calendar = (
        await pool.query("SELECT value FROM portal_settings WHERE id='sla'")
      ).rows[0]?.value;
      try {
        validate(resolveCalendar(config, calendar));
      } catch (e) {
        fail(400, (e as Error).message);
      }
      const effective = resolveCalendar(config, calendar);
      const at = new Date(req.body.at || Date.now());
      const eventTime =
        config.event === "daily.digest"
          ? schedule(
              at,
              {
                ...effective,
                timing: "digest",
                businessOnly: false,
                quiet: undefined,
              },
              "lark",
            )
          : at;
      res.json({
        calendar: globalWorkCalendar(calendar),
        sendAt: config.channels.map(channel => ({
          channel,
          at: scheduleNotification(
            (channel==="lark" || channel===LARK_GROUP) && config.event==='daily.digest' ? scheduleLarkV2(at,{...effective,timing:'digest',quiet:undefined}) : eventTime,
            config.event === "daily.digest"
              ? { ...effective, timing: "immediate" }
              : effective,
            channel === "inapp" ? "inapp" : "lark",
            {notificationPolicyVersion:2},
          ),
        })),
        simulation: true,
      });
    }),
  );
  app.get(
    "/api/crm/notification-audit",
    wrap(async (req, res) => {
      await staff(req, "notifications.manage");
      const [audit, systemGroups] = await Promise.all([
        pool.query("SELECT * FROM portal_audit WHERE action NOT LIKE 'access.%' ORDER BY id DESC LIMIT 200"),
        readSystemLarkGroupIds(pool),
      ]);
      res.json(audit.rows.map(row => ({
        ...row,
        systemGroupChannel: row.action.startsWith("channel.") &&
          systemGroups.has(row.data?.channelId ?? row.data?.id),
      })));
    }),
  );
  app.post(
    "/api/crm/notification-jobs/:id/cancel",
    wrap(async (req, res) => {
      const employee = await staff(req, "notifications.manage");
      const reason=typeof req.body?.reason==='string'?req.body.reason.trim():'';
      if(!reason||reason.length>300) fail(400,"Cancellation reason is required");
      await tx(async (c) => {
        const job = (
          await c.query(
            "SELECT * FROM notification_jobs WHERE id=:p1 FOR UPDATE",
            [req.params.id],
          )
        ).rows[0];
        if (!job) fail(404, "Notification not found");
        if (job.state !== "pending")
          fail(409, "Only pending notifications can be cancelled");
        await c.query(
          "UPDATE notification_jobs SET state='cancelled',result=:p2,completed_at=UTC_TIMESTAMP(6) WHERE id=:p1",
          [job.id, reason],
        );
        await c.query(
          "INSERT INTO portal_audit(actor,action,data) VALUES(:p1,:p2,:p3)",
          [employee.id, "notification.cancel", { jobId: job.id, reason }],
        );
        auditLog(employee.id, "notification.cancel");
      });
      res.json({ success: true });
    }),
  );
  async function notificationReadiness(){
      const businessContext=await readLarkBusinessContext(pool);
      const channels = await Promise.all((
        await pool.query("SELECT * FROM notification_channels")
      ).rows.filter(row => !row.config.deleted).map(async (row) => {
        const config = row.config;
        const connection = channelConnection(row.id, config, await groupCredential(row.id, config) ?? {});
        const rateLimit=await groupRateLimit(pool,row.id,config);
        return {
          id: row.id,
          groupName: config.groupName,
          systemManaged: isSystemLarkGroup(row.id, config),
          team: config.team,
          mode: config.mode,
          webhookConfigured: connection.webhookConfigured,
          signingSecretConfigured: connection.signingSecretConfigured,
          status: connection.status,
          realReceiptVerified: false,
          businessDelivery:larkBusinessDelivery(businessContext,config,{...connection,maxPerHour:rateLimit.maxPerHour}),
        };
      }));
      const channelIds = new Set(channels.map(channel => channel.id));
      const refs=await notificationGroupPolicyReferences(pool);
      const missingReferences = refs.filter(ref => !channelIds.has(ref.channel));
      for(const channel of channels)Object.assign(channel,{policies:refs.filter(ref=>ref.channel===channel.id&&ref.enabled)});
      return {
        missingReferences,
        businessContext,
        identity: {
          mode: process.env.PLATFORM_MODE || "disabled",
          adapter:
            process.env.PLATFORM_MODE === "local"
              ? "local-staff-accounts"
              : "local-fixtures-only",
          realPlatformVerified: false,
        },
        channels,
        releaseReady: false,
        required: [
          "Real platform identity/directory/scope contract",
          "Lark group receipt with event/job IDs",
        ],
      };
  }
  app.get('/api/crm/integration-readiness',wrap(async(req,res)=>{await staff(req,'notifications.manage');res.set('Cache-Control','private, no-store').json(await notificationReadiness());}));
  app.get('/api/crm/notification-issues',wrap(async(req,res)=>{
    await staff(req,'notifications.manage');
    const ready=await notificationReadiness();
    res.set('Cache-Control','private, no-store').json(await tx(c=>readNotificationIssues(c,ready,new URL('http://localhost'+req.originalUrl).searchParams)));
  }));
  app.get(
    "/api/crm/notification-jobs",
    wrap(async (req, res) => {
      await staff(req, "notifications.manage");
      const [jobs, systemGroups, directory] = await Promise.all([
        pool.query(
          "SELECT j.*,EXISTS(SELECT 1 FROM notification_migration_holds h WHERE h.kind='job' AND h.id=j.id) AS historicalHold FROM notification_jobs j WHERE (:p1 IS NULL OR j.id=:p1) ORDER BY due_at DESC LIMIT 200",
          [typeof req.query.job === "string" ? req.query.job : null],
        ),
        readSystemLarkGroupIds(pool),
        platform.employees(),
      ]);
      res.json(jobs.rows.map(job => ({
        ...job,
        systemGroupRecipient: job.channel === "lark" && systemGroups.has(job.recipient),
        recipientName: recipientDisplayName(job.recipient, directory),
      })));
    }),
  );
  const personalTestChannelId = "lark:personal";
  const testAuditId = (channelId: string, employeeId: string) => {
    if (channelId.startsWith(personalTestChannelId + ":")) fail(404, "Notification channel not found.");
    return channelId === personalTestChannelId ? channelId + ":" + employeeId : channelId;
  };
  async function personalTestPlan(db: Pick<typeof pool, "query">, employeeId: string, lock = false) {
    // Use the same lock as binding and access changes before pinning the channel mode.
    if (lock) await db.query("SELECT value FROM access_state WHERE id='policy' FOR UPDATE");
    const channel = await personalLarkChannel(db, lock);
    const binding = (await larkBindings(db))[employeeId];
    const app=await larkApplication(db);
    return { channel, ...planPersonalChannelTest(channel, binding, {...process.env,LARK_APP_ID:app.appId,LARK_APP_SECRET:app.key}) };
  }
  async function lockedChannelTestPlan(db: Pick<typeof pool, "query">, channelId: string, employeeId: string) {
    if (channelId === personalTestChannelId)
      return { kind: "personal" as const, plan: await personalTestPlan(db, employeeId, true) };
    const channel = (await db.query(
      "SELECT config FROM notification_channels WHERE id=:p1 FOR UPDATE", [channelId],
    )).rows[0];
    if (!channel || channel.config.deleted) fail(404, "Notification channel not found.");
    return { kind: "group" as const, plan: planGroupChannelTest(channelId, channel.config, process.env, await groupCredential(channelId, channel.config, db) ?? {}) };
  }
  app.get(
    "/api/crm/notification-channels",
    wrap(async (req, res) => {
      const employee = await staff(req, "notifications.manage");
      const [references, personal, personalLatest] = await Promise.all([
        notificationGroupPolicyReferences(pool),
        personalTestPlan(pool, employee.id),
        findLarkChannelTest(pool, testAuditId(personalTestChannelId, employee.id), null),
      ]);
      const businessContext=await readLarkBusinessContext(pool);
      const channelRows=(await pool.query("SELECT * FROM notification_channels")).rows.filter(row=>!row.config.deleted);
      const channelIds=new Set(channelRows.map(row=>row.id));
      res.json({
        businessContext,
        missingReferences:references.filter(ref=>!channelIds.has(ref.channel)),
        channels: await Promise.all(
          channelRows.map(
            async (row) => {
              const credential = await groupCredential(row.id, row.config) ?? {};
              const { blocked, simulated, version } = planGroupChannelTest(row.id, row.config, process.env, credential);
              const latest = await findLarkChannelTest(pool, row.id, null);
              const linked = references.filter(ref => ref.channel === row.id);
              const connection=channelConnection(row.id,row.config,credential),rateLimit=await groupRateLimit(pool,row.id,row.config);
              return {
              ...row,
              settingsVersion:notificationGroupSettingsVersion(row.config),
              config: {
                ...publicGroupChannelConfig(row.config),
                ...(usesLegacyProductionGroupWebhook(row.config) ? { secretRef: row.config.secretRef } : {}),
              },
              systemManaged: isSystemLarkGroup(row.id, row.config),
              connection,
              businessDelivery:larkBusinessDelivery(businessContext,row.config,{...connection,maxPerHour:rateLimit.maxPerHour}),
              testDelivery: {
                blocked, simulated, version,
                latest: latest?.data.version === version ? latest.data : null,
              },
              rateLimit,
              usage: { total: linked.length, enabled: linked.filter(ref => ref.enabled).length },
              };
            },
          ),
        ),
        unconnected: ["email", "sms"],
        groupWebhookUsesEnvironment: groupWebhookUsesEnvironment(),
        managedCredentials: Boolean(process.env.PORTAL_CREDENTIAL_KEYRING_FILE),
        canManageCredentials: isAiAdministrator(employee),
        personalChannel: {
          ...personal.channel, systemManaged: true, appConfigured: personal.appConfigured,
          businessDelivery:larkBusinessDelivery(businessContext,personal.channel,{personal:true,appConfigured:personal.appConfigured}),
          testDelivery: {
            blocked: personal.blocked, simulated: personal.simulated, version: personal.version,
            latest: personalLatest?.data.version === personal.version ? personalLatest.data : null,
          },
        },
      });
    }),
  );
  app.post(
    "/api/crm/notification-personal-channel",
    wrap(async (req, res) => {
      const employee = await staff(req, "notifications.manage");
      if (!validMutationOrigin(req)) fail(403, "Permission denied");
      const { mode, revision } = req.body;
      if (!["simulation", "live"].includes(mode) || !Number.isSafeInteger(revision) || revision < 1)
        fail(400, "Invalid channel config");
      const app=mode==='live'?await larkApplication():undefined;
      if (mode === "live" && (isolatedLarkRuntime() || !app?.appId || !app.key))
        fail(409, "Live personal delivery is unavailable.");
      const result = await tx(c=>writeNotificationSettings(c,employee.id,'personal',PERSONAL_CHANNEL_SETTING,req.body,async()=>{
        const current = await personalLarkChannel(c, true);
        checkNotificationSettingsVersion(req.body.expectedVersion,current.revision);
        if (current.mode === mode) return current;
        if (current.revision !== revision) fail(409, "Channel settings changed. Refresh before saving.");
        const next = { mode, revision: revision + 1 };
        await c.query("UPDATE portal_settings SET value=:p2 WHERE id=:p1", [PERSONAL_CHANNEL_SETTING, next]);
        await c.query("INSERT INTO portal_audit(actor,action,data) VALUES(:p1,:p2,:p3)", [
          employee.id, "channel.save", { id: PERSONAL_CHANNEL_SETTING, mode, version: next.revision },
        ]);
        return next;
      }));
      res.json({mode:result.mode,revision:result.revision});
    }),
  );
  app.post(
    "/api/crm/notification-channels/:id/test-message",
    wrap(async (req, res) => {
      const employee = await staff(req, "notifications.manage");
      if (!validMutationOrigin(req)) fail(403, "Permission denied");
      const channelId = String(req.params.id);
      const auditId = testAuditId(channelId, employee.id);
      const { requestId, version, confirmed } = req.body;
      if (typeof requestId !== "string" || !/^[a-f0-9-]{36}$/.test(requestId) || confirmed !== true)
        fail(400, "Confirm the test destination first.");
      const attempt = await tx(async (c) => {
        const locked = await lockedChannelTestPlan(c, channelId, employee.id);
        const prior = await findLarkChannelTest(c, auditId, requestId);
        if (prior) return { receipt: prior.data, target: null };
        // Manual tests never enable business delivery. Omitted mode is always simulation.
        const target = {...locked,plan:confirmedLarkTestPlan(locked.plan,req.body.deliveryMode,req.body.confirmedLive)} as typeof locked;
        const { plan } = target;
        if (version !== plan.version) fail(409, "Channel settings changed. Refresh before testing.");
        if (plan.blocked) fail(409, "Channel is not ready for a test message.");
        const latest = await findLarkChannelTest(c, auditId, null);
        if (latest && Date.now() - new Date(latest.created_at).getTime() < 60000)
          fail(429, "Wait one minute between tests for this channel.");
        const receipt: LarkChannelTestReceipt = { requestId, channelId: auditId, version: plan.version, simulated: plan.simulated, state: "pending", received: false };
        await recordLarkChannelTest(c, employee.id, "start", receipt);
        return { receipt, target };
      });
      if (!attempt.target) { res.json(attempt.receipt); return; }
      const state = attempt.target.kind === "personal"
        ? await sendPersonalChannelTest(attempt.target.plan, requestId)
        : await sendGroupChannelTest(attempt.target.plan, requestId);
      const receipt = { ...attempt.receipt, state };
      await recordLarkChannelTest(pool, employee.id, "result", receipt);
      res.json(receipt);
    }),
  );
  app.get(
    "/api/crm/notification-channels/:id/test-message/:requestId",
    wrap(async (req, res) => {
      const employee = await staff(req, "notifications.manage");
      const attempt = await findLarkChannelTest(pool, testAuditId(String(req.params.id), employee.id), String(req.params.requestId));
      if (!attempt) fail(404, "Test result not found.");
      res.json(attempt.data);
    }),
  );
  app.post(
    "/api/crm/notification-channels/:id/test-message/:requestId/received",
    wrap(async (req, res) => {
      const employee = await staff(req, "notifications.manage");
      if (!validMutationOrigin(req)) fail(403, "Permission denied");
      const channelId = String(req.params.id);
      const auditId = testAuditId(channelId, employee.id);
      const receipt = await tx(async (c) => {
        const { plan } = await lockedChannelTestPlan(c, channelId, employee.id);
        const latest = await findLarkChannelTest(c, auditId, null);
        if (!latest || latest.data.requestId !== req.params.requestId || latest.data.simulated ||
            latest.data.state !== "accepted" || latest.data.version !== plan.version)
          fail(409, "This test cannot be confirmed as received.");
        if (latest.data.received) return latest.data;
        const confirmed = { ...latest.data, received: true };
        await recordLarkChannelTest(c, employee.id, "received", confirmed);
        return confirmed;
      });
      res.json(receipt);
    }),
  );
  app.delete(
    "/api/crm/notification-channels/:id",
    wrap(async (req, res) => {
      const employee = await staff(req, "notifications.manage");
      if (!validMutationOrigin(req)) fail(403, "Permission denied");
      const channelId = String(req.params.id), version = req.body?.version;
      if (!/^[A-Za-z0-9._-]{1,100}$/.test(channelId) || typeof version !== "string" || !/^[a-f0-9]{64}$/.test(version))
        fail(400, "Invalid channel config");
      await tx(c => deleteNotificationGroupChannel(c, channelId, version, employee.id));
      res.json({ success: true });
    }),
  );
  app.post(
    "/api/crm/notification-channels/:id",
    wrap(async (req, res) => {
      const e = await staff(req, "notifications.manage");
      const {
        team,
        webhook,
        secretRef,
        webhookRevision,
        mode,
        signingSecretRef,
        signingEnabled,
        groupName,
        teamName,
        maxPerHour,
      } = req.body;
      const channelId = String(req.params.id);
      const changingWebhook = webhook !== undefined;
      if (changingWebhook && !isAiAdministrator(e)) fail(403, "Permission denied");
      if (process.env.PORTAL_CREDENTIAL_KEYRING_FILE && (changingWebhook || secretRef !== undefined || signingSecretRef !== undefined))
        fail(409, "Use the credential editor for group Webhook and signing credentials.");
      if (changingWebhook && groupWebhookUsesEnvironment())
        fail(409, "The group Webhook is managed in the server environment.");
      if (!/^[A-Za-z0-9._-]{1,100}$/.test(channelId) ||
          (secretRef !== undefined && (changingWebhook || typeof secretRef !== "string" ||
            !/^[A-Z0-9_]{1,80}$/.test(secretRef) || !usesLegacyProductionGroupWebhook({secretRef}))))
        fail(400, "Invalid channel config");
      if (webhook !== undefined && webhook !== null &&
          (typeof webhook !== "string" || webhook.length > 512 || !validWebhook(webhook.trim())))
        fail(400, "Enter a valid Lark group Webhook address");
      await tx(c=>writeNotificationSettings(c,e.id,'group',channelId,req.body,async()=>{
        const previous = (
          await c.query(
            "SELECT config FROM notification_channels WHERE id=:p1 FOR UPDATE",
            [channelId],
          )
        ).rows[0]?.config;
        checkNotificationSettingsVersion(req.body.expectedVersion,notificationGroupSettingsVersion(previous));
        if (previous?.deleted) fail(409, "Notification channel has been deleted.");
        const previousSigning = previous?.signingEnabled ?? Boolean(previous?.signingSecretRef);
        if (!isAiAdministrator(e) &&
          (secretRef !== undefined && secretRef !== previous?.secretRef ||
           signingSecretRef !== undefined && signingSecretRef !== previous?.signingSecretRef ||
           signingEnabled !== undefined && signingEnabled !== previousSigning))
          fail(403, "Permission denied");
        if (secretRef !== undefined && previous?.encryptedWebhook !== undefined)
          fail(409, "Webhook configuration changed. Reopen the channel and try again.");
        if (changingWebhook && (previous?.webhookRevision ?? null) !== (webhookRevision ?? null))
          fail(409, "Webhook configuration changed. Reopen the channel and try again.");
        const signing =
          signingEnabled ??
          previous?.signingEnabled ??
          !!(signingSecretRef ?? previous?.signingSecretRef);
        const signingRef = signingSecretRef ?? previous?.signingSecretRef;
        const retainedRef = !changingWebhook && previous &&
          (usesEnvironmentGroupWebhook(previous) || usesLegacyProductionGroupWebhook(previous))
          ? previous.secretRef : undefined;
        const savedRef = secretRef ?? retainedRef;
        const targetConfig = {...previous, team:team ?? previous?.team,
          groupName:systemLarkGroupName(channelId, previous, groupName), signingEnabled:signing,
          signingSecretRef:signingRef, secretRef:savedRef};
        const currentCredential = changingWebhook ? undefined : await groupCredential(channelId,targetConfig,c);
        const requiresManagedSigning = Boolean(process.env.PORTAL_CREDENTIAL_KEYRING_FILE && mode === "live" &&
          signing && !currentCredential?.signingKey);
        if (
          !["simulation", "live"].includes(mode) || requiresManagedSigning ||
          (mode === "live" && previous?.mode !== "live" &&
            !(changingWebhook ? webhook : currentCredential?.webhook)) ||
          (signingSecretRef !== undefined &&
            (typeof signingSecretRef !== "string" ||
              !/^[A-Z0-9_]{1,80}$/.test(signingSecretRef))) ||
          (signingEnabled !== undefined && typeof signingEnabled !== "boolean") ||
          (mode === "live" &&
            signing &&
            !currentCredential?.signingKey &&
            (typeof signingRef !== "string" ||
              !/^[A-Z0-9_]{1,80}$/.test(signingRef))) ||
          (maxPerHour !== undefined &&
            (!Number.isInteger(maxPerHour) ||
              maxPerHour < 0 ||
              maxPerHour > 10080)) ||
          (groupName !== undefined &&
            (typeof groupName !== "string" ||
              !groupName.trim() ||
              groupName.length > 100)) ||
          (!previous && !groupName?.trim()) ||
          (team !== undefined &&
            (typeof team !== "string" || team.length > 100)) ||
          (teamName !== undefined &&
            (typeof teamName !== "string" || teamName.length > 100))
        )
          fail(400, "Invalid channel config");
        const savedGroupName = systemLarkGroupName(channelId, previous, groupName);
        let encryptedWebhook = previous?.encryptedWebhook;
        if (changingWebhook) {
          encryptedWebhook = typeof webhook === "string" ? encryptGroupWebhook(channelId, webhook.trim()) : undefined;
          if (typeof webhook === "string" && !encryptedWebhook)
            fail(503, "Ask a system administrator to configure Webhook encryption.");
        }
        const limit =
          maxPerHour ??
          (await groupRateLimit(c, channelId, previous))
            .maxPerHour;
        await c.query(
          "INSERT INTO notification_channels VALUES(:p1,:p2) ON DUPLICATE KEY UPDATE config=:p2",
          [
            channelId,
            {
              ...previous,
              team: team ?? previous?.team,
              teamName: teamName ?? previous?.teamName,
              groupName: savedGroupName,
              mode,
              maxPerHour: limit,
              secretRef: savedRef,
              encryptedWebhook,
              webhookRevision: changingWebhook ? randomUUID() : previous?.webhookRevision,
              signingSecretRef: signingRef,
              signingEnabled: signing,
            },
          ],
        );
        await c.query(
          "INSERT INTO portal_audit(actor,action,data) VALUES(:p1,:p2,:p3)",
          [
            e.id,
            "channel.save",
            { id: channelId, team, mode, maxPerHour: limit, ...(changingWebhook ? {
              webhookChange: webhook === null ? "cleared" : "stored",
            } : {}) },
          ],
        );
        return {success:true};
      }));
      auditLog(e.id, "channel.save");
      res.json({ success: true });
    }),
  );
  app.get(
    "/api/crm/policy-config",
    wrap(async (req, res) => {
      await staff(req);
      const v = (
        await pool.query("SELECT value FROM portal_settings WHERE id='sla'")
      ).rows[0].value;
      const configured =
        (
          await pool.query(
            "SELECT value FROM portal_settings WHERE id='crm_policy'",
          )
        ).rows[0]?.value || DEFAULT_CRM_POLICY_CONFIG;
      res.json(effectivePolicy(configured,v));
    }),
  );
  app.post('/api/crm/assignment-backfill/preview',wrap(async(req,res)=>{const e=await staff(req,'crm.assign');res.setHeader('Cache-Control','no-store');res.json(await tx(c=>previewBackfill(c,e,req.body)));}));
  app.post('/api/crm/assignment-backfill/confirm',wrap(async(req,res)=>{const e=await staff(req,'crm.assign');if(!req.body||Object.keys(req.body).some(k=>k!=='token'))fail(400,'backfill_preview_invalid');res.setHeader('Cache-Control','no-store');res.json(await tx(c=>confirmBackfill(c,e,req.body.token)));}));
  app.get('/api/crm/assignment-backfill/results/:id',wrap(async(req,res)=>{const e=await staff(req,'crm.assign');res.setHeader('Cache-Control','no-store');res.json(await tx(c=>backfillResult(c,e,String(req.params.id))));}));
  app.post('/api/crm/policy-config/topics/:topic',wrap(async(req,res)=>{
    const employee=await staff(req,'notifications.manage');
    const result=await tx(async(db)=>{
      const rows=(await db.query("SELECT id,value FROM portal_settings WHERE id IN ('sla','crm_policy') ORDER BY id FOR UPDATE")).rows;
      const sla=rows.find((row:any)=>row.id==='sla').value,configured=rows.find((row:any)=>row.id==='crm_policy')?.value;
      const current=effectivePolicy(configured,sla),merged=mergePolicyTopic(current,String(req.params.topic),req.body);
      if(merged.kind!=='saved')return merged;
      const value=merged.value;await prepareAssignmentPolicy(db,current,value,employee);value.updatedAt=new Date().toISOString();
      const before={identityReviewManagerOnly:current.identityReviewManagerOnly,ownerAssignmentManagerOnly:current.ownerAssignmentManagerOnly,sourceAttributionManagerOnly:current.sourceAttributionManagerOnly};
      const after={identityReviewManagerOnly:value.identityReviewManagerOnly,ownerAssignmentManagerOnly:value.ownerAssignmentManagerOnly,sourceAttributionManagerOnly:value.sourceAttributionManagerOnly};
      if(JSON.stringify(before)!==JSON.stringify(after)){await db.query("INSERT INTO portal_audit(actor,action,data) VALUES(:p1,:p2,:p3)",[employee.id,'crm.access-controls.save',{before,after}]);auditLog(employee.id,'crm.access-controls.save');}
      await db.query("UPDATE portal_settings SET value=:p1 WHERE id='sla'",[policySla(sla,value)]);
      await db.query("INSERT INTO portal_settings(id,value) VALUES('crm_policy',:p1) ON DUPLICATE KEY UPDATE value=:p1",[value]);
      await db.query("INSERT INTO portal_audit(actor,action,data) VALUES(:p1,:p2,:p3)",[employee.id,'sla.topic.save',{topic:req.params.topic,before:topicPatch(current,req.params.topic as PolicyTopic),after:topicPatch(value,req.params.topic as PolicyTopic)}]);
      auditLog(employee.id,'sla.topic.save');
      return {kind:'saved' as const,value};
    });
    if(result.kind==='invalid'){res.status(400).json({error:'policy_topic_invalid'});return;}
    if(result.kind==='validation'){res.status(400).json({error:'policy_save_rejected',fieldErrors:result.errors});return;}
    if(result.kind==='conflict'){res.status(409).json({error:'policy_topic_conflict',currentPolicy:result.current});return;}
    res.json({success:true,policy:result.value,unchanged:result.kind==='unchanged'});
  }));
  app.post(
    "/api/crm/policy-config",
    wrap(async (req, res) => {
      const e = await staff(req, "notifications.manage");
      const result = await tx(async (db) => {
        const rows = (await db.query("SELECT id,value FROM portal_settings WHERE id IN ('sla','crm_policy') ORDER BY id FOR UPDATE")).rows;
        const old=rows.find((row:any)=>row.id==='sla').value;
        const configured=rows.find((row:any)=>row.id==='crm_policy')?.value;
        const {value,errors}=mergePolicyConfig(effectivePolicy(configured,old),req.body);
        if(Object.keys(errors).length) return {errors};
        await prepareAssignmentPolicy(db,effectivePolicy(configured,old),value,e);
        const previousControls={identityReviewManagerOnly:configured?.identityReviewManagerOnly!==false,ownerAssignmentManagerOnly:effectivePolicy(configured,old).ownerAssignmentManagerOnly,sourceAttributionManagerOnly:configured?.sourceAttributionManagerOnly!==false};
        const currentControls={identityReviewManagerOnly:value.identityReviewManagerOnly,ownerAssignmentManagerOnly:value.ownerAssignmentManagerOnly,sourceAttributionManagerOnly:value.sourceAttributionManagerOnly};
        if(JSON.stringify(previousControls)!==JSON.stringify(currentControls)){await db.query("INSERT INTO portal_audit(actor,action,data) VALUES(:p1,:p2,:p3)",[e.id,"crm.access-controls.save",{before:previousControls,after:currentControls}]);auditLog(e.id,"crm.access-controls.save");}
        const next=policySla(old,value);
        value.updatedAt=new Date().toISOString();
        await db.query("UPDATE portal_settings SET value=:p1 WHERE id='sla'",[next]);
        await db.query("INSERT INTO portal_settings(id,value) VALUES('crm_policy',:p1) ON DUPLICATE KEY UPDATE value=:p1",[value]);
        await db.query("INSERT INTO portal_audit(actor,action,data) VALUES(:p1,:p2,:p3)",[e.id,"sla.save",next]);
        auditLog(e.id,"sla.save");
        return {errors:null};
      });
      if(result.errors) {
        res.status(400).json({error:"Invalid sales operations configuration",fieldErrors:result.errors});
        return;
      }
      res.json({ success: true });
    }),
  );
  mountTrustRoutes(app,{wrap,leadAccess,requestAllowed,staff});
  mountPaymentRoutes(app,{wrap,leadAccess,staff});
  app.post(
    [
      "/api/crm/leads/:id/follow-up",
      "/api/crm/leads/:id/logs",
      "/api/crm/leads/:id/contact-arrangement",
    ],
    wrap(async (req, res) => {
      const { l, e } = await leadAccess(req, "crm.write");
      const linkOpportunity=req.body?.opportunityLink!==undefined;
      if(linkOpportunity&&(!validMutationOrigin(req)||!e.permissions.includes('crm.followup')))fail(403,'Permission denied');
      try {
        const result = await tx((c) =>
          saveSalesWorkflow(c, l.id, e.id, req.body, (current) =>
            requestAllowed(e,current,req)&&(!linkOpportunity||permittedRecord(e,current,'crm.followup')),
          ),
        );
        result.lead=(await projectIdentityProfiles(pool,[result.lead]))[0]||result.lead;
        await attachLeadAttention(e,[result.lead]);
        await attachBuyingEvidence(pool,[result.lead]);
        await attachFactMilestones(pool,[result.lead]);
        res.json({ success: true, ...result });
      } catch (error) {
        fail(
          (error as any).status||(error instanceof WorkflowValidationError ? 400 : 503),
          error instanceof WorkflowValidationError||(error as any).status
            ? error.message
            : "Follow-up service unavailable",
        );
      }
    }),
  );
  app.get(
    "/api/crm/export",
    wrap(async (req, res) => {
      const e = await staff(req, "crm.export");
      const rows = (await visibleLeadProfiles(e)).filter(p=>!e.grants||permittedRecord(e,p,"crm.export"));
      let filters;
      try {
        filters = parseLeadFilters(req.query);
      } catch {
        fail(400, "Invalid lead filters");
      }
      const settings = (
        await pool.query(
          "SELECT id,value FROM portal_settings WHERE id IN ('sla','crm_policy')",
        )
      ).rows;
      let timezone = settings.find((r) => r.id === "sla")?.value.timezone || "Asia/Jakarta";
      if (req.query.viewerTimezone !== undefined) {
        if (typeof req.query.viewerTimezone !== 'string') fail(400, 'Invalid display timezone');
        try { new Intl.DateTimeFormat('en', {timeZone: String(req.query.viewerTimezone)}); }
        catch { fail(400, 'Invalid display timezone'); }
        timezone = String(req.query.viewerTimezone);
      }
      const config = {
        ...DEFAULT_CRM_POLICY_CONFIG,
        ...settings.find((r) => r.id === "crm_policy")?.value,
      };
      const useOpportunityPriority=filters.sort==="priority"&&enrollmentServicePolicy().servicing;
      const rankingRows=useOpportunityPriority?rows.map(row=>({...row})):rows;
      if(useOpportunityPriority)await attachEnrollmentOpportunitySummaries(pool,rankingRows);
      const {leads}=filterAndSummarize(rankingRows,filters,e.id,timezone,Date.now(),config);
      const originalRows=new Map(rows.map(row=>[row.id,row]));
      res.attachment("leads.json").json(leads.map(lead=>originalRows.get(lead.id)));
    }),
  );
  app.get('/api/crm/campaign-save-results/:requestId',wrap(campaignSaveResultHandler(pool,req=>platform.authenticate(req))));
  app.use("/api/crm/campaigns", (req, res, next) => {
    staff(req, req.method === "GET" && !req.path.startsWith("/sources") ? "crm.read" : "notifications.manage")
      .then((e) => {
        res.locals.crmEmployee = e;
        next();
      })
      .catch((e) =>{reportHttpFailure(e,'runtime');return res.status(e.status || 503).json({ error: e.message });});
  });
  app.use("/api/crm", (q, r, next) => {
    if (q.path.startsWith("/campaigns")) {
      next();
      return;
    }
    staff(q)
      .then(() =>
        r
          .status(501)
          .json({
            error: "Legacy administrative endpoint disabled; use portal APIs",
          }),
      )
      .catch((e) =>{reportHttpFailure(e,'runtime');return r.status(e.status || 503).json({ error: e.message });});
  });
}
export { wrap, own, fail, visitor, chatEntrySurface };
