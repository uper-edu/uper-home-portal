import {reportHttpFailure} from './failures.ts';
import {closeReceptionStreams} from './portal/receptionEvents.ts';
import {mountWhatsAppWebhook} from './portal/whatsappWebhook.ts';
import {readPublicHomeContent} from './publicHomeContent.ts';
import {mountPublicDiscoveryRoutes} from './publicDiscoveryRoutes.ts';
import {readPublicEnrollmentAppointments,readPublicEnrollmentClasses} from './portal/enrollmentCatalog.ts';
import {passwordChangeGate} from './portal/localAuth.ts';
import {mountClientDiagnostics} from './clientDiagnostics.ts';
import {listPromotionReviews,promotionReviewCounts,reviewPromotion,promotionReviewResult} from "./portal/promotionReviews.ts";
import {campaignPromotionPath,campaignPromotionShortUrl,promotionIdForShortSlug,PROMOTION_SHORT_CODE_PREFIX} from "../src/utils/campaignPromotion.ts";
import {presetPromotionOwner,promotionShortCodePattern} from '../cloud/mysql/promotion-short-links.mjs';
import {addCampaignPromotion,campaignPromotionResult,deleteCampaignPromotion,resolvePromotion,publicPromotion} from "./portal/campaignPromotion.ts";
import {campaignTemplate} from "../src/utils/campaignWorkspace.ts";
import {resolveCampaignLinks} from "../src/utils/campaignCode.ts";
import {createRuntimeVersion,mountRuntimeVersion} from './runtimeVersion.mjs';
import {startEnrollmentMaintenance} from './portal/enrollmentApplication.ts';
import {startEnrollmentMail} from './portal/enrollmentMail.ts';
import {canonicalCampaignId} from '../src/utils/organicCampaign.ts';
import {mountMetadataHeaders,mountMetadataHtml} from './siteMetadata.ts';
import {frontendStaticCompression,frontendStaticOptions} from './staticCache.ts';
import {companyConfiguration,productionConfiguration} from './companyTrial.ts';
import {acquireCompanyRuntimeLease} from '../cloud/mysql/company-maintenance.mjs';
import { configureAccessTransport, validMutationOrigin } from "./portal/accessTransport.ts";
import express from 'express';
import path from 'node:path';
import {mountHskAssets} from './hskAssets.ts';
import {mountPortal} from './portal/runtime.ts';
import {mountChat} from './portal/chat.ts';
import {startWorker,stopWorker} from './portal/worker.ts';
import {startMetaSpendSync} from './portal/metaAdsSpendRuntime.ts';
import {pool,tx} from './portal/store.ts';
import {nativePool} from '../cloud/mysql/runtime.mjs';
import {mountSite} from '../cloud/mysql/site.mjs';
import {approvedRemoteDevelopment} from '../cloud/mysql/transport.mjs';
import {portalWorkerEnabled} from './environment.mjs';
import {platform} from './portal/identity.ts';
import {visitor} from './portal/runtime.ts';
import {leadTier,taskDeadline} from './portal/followup.ts';
import {campaignContextMiddleware} from '../cloud/mysql/campaign-context.mjs';
import {loadCampaigns,getCurrentCampaigns,saveCampaign,deleteCampaign,trackPromotionOpen,synthesizeCampaignAiAssets,getCampaignByIdOrCode} from './campaignStorage.ts';
import {log} from './logger.ts';
import {mountRequestTracing,requestErrorContext} from './requestTracing.ts';
import {mountHttpMetrics} from './observability/httpMetrics.ts';
import {startTelemetry,stopTelemetry} from './observability/telemetry.ts';
import './observability/businessMetrics.ts';
import {mountLocalCanonicalHost} from './localCanonicalHost.ts';
export async function startMysqlApplication(runtimeVersion=createRuntimeVersion()){
const company=companyConfiguration();
const production=productionConfiguration();
const deployment=company || production;
const releaseCompanyLease=company?await acquireCompanyRuntimeLease(nativePool,process.env,()=>{log.error('company.lease_lost');process.exit(1);}):null;
if(process.env.PORTAL_DATABASE_DRIVER!=='mysql')throw Error('Explicit MySQL driver required');
if(process.env.ACCESS_ALLOW_TEST_PASSWORDS==='true'&&(process.env.TRIAL_DATASET!=='synthetic'||process.env.APP_ENV!=='test'))throw Error('Fixed test credentials are forbidden outside isolated synthetic tests');
const activeLocal=process.env.TRIAL_DATASET==='local-crm'&&process.env.PORTAL_LOCAL_CUTOVER==='true';
if(!activeLocal&&process.env.TRIAL_DATASET!=='synthetic')throw Error('Migration-copy databases cannot run the application');
if(process.env.PLATFORM_MODE!=='local')throw Error('Local acceptance only; server deployment requires a separate gate');
const port=deployment?.port || Number(process.env.PORT || 4412);
const remoteDev=approvedRemoteDevelopment(process.env);
const workerEnabled=portalWorkerEnabled();
if(remoteDev&&port!==3000)throw Error('Remote development requires port 3000 and no notification worker');
if(!Number.isInteger(port)||port<1024||port>65535||(port===3000&&!activeLocal&&!remoteDev))throw Error('Independent local MySQL port required; 3000 cutover not authorized');
const faults=process.env.PORTAL_FAULT_TEST==='true';
if(!faults && ['TRIAL_MODEL_STUB','TRIAL_PRIMARY_FAILURE','TRIAL_CONTENT_FAILURE_ONCE','TRIAL_FOLLOWUP_FAILURE_ONCE'].some(k=>process.env[k]==='true'))throw Error('Fault injection requires explicit local test mode');
let modelStub:any;
if(process.env.TRIAL_MODEL_STUB==='true'||process.env.TRIAL_PRIMARY_FAILURE==='true'){
  const stub=express();stub.use(express.json());
  stub.post('/openai',(_q,r)=>{r.setHeader('Content-Type','text/event-stream');r.end('data: '+JSON.stringify({choices:[{delta:{content:'FAILED PRIMARY PARTIAL'}}]})+'\n\n');});
  stub.post('/deepseek',(_q,r)=>r.json({choices:[{message:{content:JSON.stringify({reply:'TEST DeepSeek response: What schedule works for you?',catalogue:null})},finish_reason:'stop'}]}));
  modelStub=stub.listen(4413,'127.0.0.1');
  process.env.OPENAI_API_BASE_URL='http://127.0.0.1:4413/openai';
  if(process.env.TRIAL_MODEL_STUB==='true'){
    process.env.OPENAI_API_KEY='local-model-stub';process.env.DEEPSEEK_API_KEY='local-model-stub';
    process.env.DEEPSEEK_API_BASE_URL='http://127.0.0.1:4413/deepseek';
  }
}
const app=express();
// First middleware: trace id adoption plus the per-request access-log line.
mountRequestTracing(app);
mountHttpMetrics(app);
mountLocalCanonicalHost(app,{environment:runtimeVersion.environment,port,localDevelopment:activeLocal&&!deployment&&!remoteDev});
mountMetadataHeaders(app);configureAccessTransport(app);mountRuntimeVersion(app,runtimeVersion);app.use('/api/client-diagnostics',express.json({limit:'12kb'}));mountClientDiagnostics(app);mountWhatsAppWebhook(app);app.use(express.json({limit:'16mb'}));
app.use('/api',passwordChangeGate);
if(company){
 app.get('/robots.txt',(_q,r)=>r.type('text').send('User-agent: *\nDisallow: /\n'));
 app.get(['/sitemap.xml','/llms.txt','/llms-full.txt'],(_q,r)=>r.status(404).end());
}
let failContent=process.env.TRIAL_CONTENT_FAILURE_ONCE==='true';
app.post(['/api/content','/api/sanity'],(_q,r,next)=>{if(!failContent)return next();failContent=false;r.status(503).json({error:'TEST content storage unavailable'});});
app.use((_q,r,next)=>{r.setHeader('X-Content-Type-Options','nosniff');r.setHeader('Referrer-Policy','same-origin');next();});
let failFollowup=process.env.TRIAL_FOLLOWUP_FAILURE_ONCE==='true';
app.post('/api/crm/leads/:id/logs',(_q,r,next)=>{
  if(!failFollowup)return next();
  failFollowup=false;r.status(503).json({error:'TEST injected unavailable service; retry the same request'});
});
mountHskAssets(app);
const wrap=(fn:any)=>(q:any,r:any)=>Promise.resolve(fn(q,r)).catch((e:any)=>{const status=e.status||503;if(status>=500)reportHttpFailure(e,'mysqlApplication',status);else log.warn('http.error',{method:q.method,path:q.path,status,traceId:r.locals.traceId,error:e});r.status(status).json({error:status<500?e.message:'Storage unavailable; operation not saved'});});
app.get(`${PROMOTION_SHORT_CODE_PREFIX}/:code`,wrap(async(q:any,r:any)=>{
 r.set('Cache-Control','no-store');
 const code=q.params.code;
 const presetId=promotionIdForShortSlug(code);
 const presetOwner=presetPromotionOwner(presetId);
 const p=presetOwner ? presetId : promotionShortCodePattern.test(code)
  ? (await pool.query('SELECT p FROM campaign_promotion_short_links WHERE short_code=:p1',[code])).rows[0]?.p
  : undefined;
 const resolved=p?await resolvePromotion(pool,p):null;
 if(!resolved||(presetOwner&&resolved.campaign.id!==presetOwner))return r.status(404).type('text').send('Promotion link not found.');
 const adQuery=new URL(q.originalUrl,'https://portal.invalid').searchParams;
 return r.redirect(302,campaignPromotionPath(resolved.link,resolved.campaign.code,adQuery));
}));
app.get('/api/promotion-links/:p',wrap(async(q:any,r:any)=>{
 r.set('Cache-Control','no-store');
 const resolved=await resolvePromotion(pool,q.params.p);
 if(!resolved)return r.status(404).json({status:'unverified'});
 r.json({status:'verified',promotion:publicPromotion(resolved)});
}));
app.post('/api/promotion-links/:p/open',wrap(async(q:any,r:any)=>{
 r.set('Cache-Control','no-store');
 if(!await trackPromotionOpen(q.params.p))return r.status(404).json({status:'unverified'});
 r.json({success:true});
}));
app.use('/api',campaignContextMiddleware(pool));
await mountPortal(app);mountChat(app);
const readHome=async()=>{
  const [content,classes]=await Promise.all([readPublicHomeContent(nativePool),readPublicEnrollmentClasses(pool,{summaryOnly:true})]);
  return {...content,classes};
};
mountPublicDiscoveryRoutes(app,pool,nativePool,{home:readHome});
await mountSite(app,{db:nativePool,platform,visitor,portalTx:tx,leadTier,taskDeadline,runtimeVersion});
app.get(['/api/crm/campaigns','/api/campaigns'],wrap(async(q:any,r:any)=>r.json({success:true,campaigns:q.path.startsWith('/api/crm')?await getCurrentCampaigns(r.locals.crmEmployee):loadCampaigns().map(({stats,...c})=>c)})));
app.get('/api/crm/campaigns/sources/promotions',wrap(async(q:any,r:any)=>{
 const actor=r.locals.crmEmployee;
 r.set('Cache-Control','no-store');
 r.json(q.query.summary==='1' ? await promotionReviewCounts(actor) : {reviews:await listPromotionReviews(actor)});
}));
app.get('/api/crm/campaigns/sources/promotions/:leadId/results/:requestId',wrap(async(q:any,r:any)=>r.json(await promotionReviewResult(q.params.leadId,q.params.requestId,r.locals.crmEmployee))));
app.post('/api/crm/campaigns/sources/promotions/:leadId/review',wrap(async(q:any,r:any)=>r.json(await reviewPromotion(q.params.leadId,q.body,r.locals.crmEmployee))));
app.get(['/api/crm/campaigns/:idOrCode','/api/campaigns/:idOrCode'],wrap(async(q:any,r:any)=>{const list=q.path.startsWith('/api/crm')?await getCurrentCampaigns(r.locals.crmEmployee):loadCampaigns();const resolved=await getCampaignByIdOrCode(q.params.idOrCode);const campaign=resolved && list.find(c=>c.id===resolved.id);if(!campaign)return r.status(404).json({error:'Campaign not found'});const {stats,...publicCampaign}=campaign;r.json({success:true,campaign:q.path.startsWith('/api/crm')?campaign:publicCampaign});}));
app.get('/api/crm/campaigns/:id/links/results/:requestId',wrap(async(q:any,r:any)=>{
 const actor=r.locals.crmEmployee;
 if(!actor.permissions.includes('campaigns.manage'))return r.status(403).json({error:'Permission denied'});
 r.set('Cache-Control','no-store').json(await campaignPromotionResult(q.params.id,q.params.requestId,actor.id));
}));
app.post('/api/crm/campaigns/:id/links',wrap(async(q:any,r:any)=>r.json({success:true,...await addCampaignPromotion(q.params.id,q.body,r.locals.crmEmployee.id)})));
app.delete('/api/crm/campaigns/:id/links/:linkId',wrap(async(q:any,r:any)=>{
 if(!r.locals.crmEmployee.permissions.includes('campaigns.manage')||!validMutationOrigin(q))return r.status(403).json({error:'Permission denied'});
 r.json(await deleteCampaignPromotion(q.params.id,q.params.linkId,r.locals.crmEmployee.id));
}));
app.post('/api/crm/campaigns',wrap(async(q:any,r:any)=>r.json({success:true,campaign:await saveCampaign({...q.body,__actor:r.locals.crmEmployee.id},{kind:"create"})})));
app.put('/api/crm/campaigns/:id',wrap(async(q:any,r:any)=>r.json({success:true,campaign:await saveCampaign({...q.body,__actor:r.locals.crmEmployee.id},{kind:"update",id:q.params.id})})));
app.delete('/api/crm/campaigns/:id',wrap(async(q:any,r:any)=>r.json({success:await deleteCampaign(q.params.id)})));
app.post('/api/crm/campaigns/:id/templates',wrap(async(q:any,r:any)=>{
 const c=await getCampaignByIdOrCode(q.params.id);if(!c)return r.status(404).json({error:'campaign_not_found'});
 if(!['en','id','zh'].includes(q.body.lang))return r.status(400).json({error:'campaign_entry_invalid'});
 const link=c.promotionLinks?.find((link:any)=>link.id===q.body.promotionLinkId);
 if(!link)return r.status(400).json({error:'Select a saved promotion link before preparing materials.'});
 const shortCode=(await pool.query('SELECT short_code FROM campaign_promotion_short_links WHERE p=:p1',[link.id])).rows[0]?.short_code;
 const url=campaignPromotionShortUrl(link.id,process.env.APP_URL||'http://localhost:3000',shortCode);
 r.json({success:true,kind:'template',lang:q.body.lang,draft:resolveCampaignLinks(campaignTemplate(c,q.body.lang),url)});
}));
app.post('/api/crm/campaigns/ai-generate',wrap(async(q:any,r:any)=>{if(typeof q.body.name!=='string'||!q.body.name.trim())return r.status(400).json({error:'Campaign name required'});r.json({success:true,aiAssets:synthesizeCampaignAiAssets(q.body)});}));
app.use('/api',(_q,r)=>r.status(404).json({error:'API endpoint not found'}));
if(process.env.TRIAL_FRONTEND_DIRECTORY){
  const directory=path.resolve(process.env.TRIAL_FRONTEND_DIRECTORY);
  app.use(frontendStaticCompression);
  app.use(express.static(directory,frontendStaticOptions(directory)));
  mountMetadataHtml(app,directory,nativePool,{home:readHome,courses:()=>import('./publicDiscovery.ts').then(m=>m.readPublicCourses(pool)),catalog:()=>readPublicEnrollmentClasses(pool),appointments:()=>readPublicEnrollmentAppointments(pool),promotion:async p=>(await resolvePromotion(pool,p))?.link.language});
}
app.use((e:any,q:any,r:any,_next:any)=>{const status=e.status||503;if(status>=500)reportHttpFailure(e,'mysqlApplication',status);else log.warn('http.error',{method:q.method,status,traceId:r.locals.traceId,...requestErrorContext(q,e)});r.status(status).json({error:status===413?'Request too large':'Request could not be processed'});});
if(workerEnabled&&!activeLocal&&!company&&!production){
 const channels=(await pool.query("SELECT * FROM notification_channels")).rows;
 if(channels.some(c=>!c.config.deleted&&c.config.mode!=='simulation'))throw Error('Live channels must not be consumed by local acceptance workers');
}
let timer:ReturnType<typeof startWorker>|null=null;
let metaTimer:ReturnType<typeof startMetaSpendSync>=null;
const server=app.listen(port,deployment?.host || '127.0.0.1',()=>{
  if(workerEnabled)timer=startWorker({paymentAnalytics:true});
  startEnrollmentMail();
  startEnrollmentMaintenance();
  metaTimer=startMetaSpendSync();
  // Internal metrics port on the application's own bind address; never published through a Service or Ingress.
  void startTelemetry({serve:process.env.PORTAL_DEPLOYMENT!=='local-acceptance',host:deployment?.host || '127.0.0.1',environment:runtimeVersion.environment,
    version:runtimeVersion.backend?.gitCommit?.slice(0,7) || 'source'});
  log.info('app.ready',{mysqlReady:true,port,workerEnabled:!!timer});
});
let closing=false;
async function shutdown(){if(closing)return;closing=true;log.info('app.shutdown',{draining:true});closeReceptionStreams();if(metaTimer)await metaTimer.stop();if(timer)await stopWorker(timer);await stopTelemetry();modelStub?.close();server.close(async()=>{if(releaseCompanyLease)await releaseCompanyLease();await pool.end();log.info('app.shutdown',{draining:false});setImmediate(()=>process.exit(0));});}
process.once('SIGINT',shutdown);process.once('SIGTERM',shutdown);
return {app,server};
}
