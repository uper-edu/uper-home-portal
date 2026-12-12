import {crmInstant} from '../../src/utils/crmOperatingTime.ts';
import {historicalQualifications,type HistoricalDraft,type HistoricalQualification} from '../../src/utils/historicalConsultation.ts';
import {mergeConsultationFacts,readConsultationDecision,type ConsultationDecision} from '../../src/utils/consultationRecord.ts';
import {runtimeProviders} from './aiServiceConfig.ts';
import {consultationHash,ensureConsultationRecord,readConsultationRecord,type ConsultationDb,type ConsultationChannel,type ConsultationSource} from './consultationRecords.ts';
import {recognizeConsultation} from './consultationRecognition.ts';
import {openCredential,readCredentialKeyring,sealCredential} from './integrationCredentialCrypto.ts';
import type {Employee} from './identity.ts';
import {receptionAccess} from './reception.ts';
import {dashboardScopes} from '../../src/utils/crmOperationsDashboard.ts';
import {waEnvironment} from './whatsappSettings.ts';
import {invalid} from './trustWorkflow.ts';

type Message={id:string;role:'customer'|'assistant';text:string;created_at:string | Date};
type DraftData={expires:number;snapshot:string;model?:string;decision:ConsultationDecision};
const purpose='historical-enquiry';
const messageTime=(value?:string|Date)=>value instanceof Date?value:crmInstant(value??'');

async function history(db:ConsultationDb,ch:ConsultationChannel,id:string,lock=false){
  const suffix=lock?' FOR UPDATE':'';
  const env=waEnvironment();
  const messages=(await db.query(ch==='web'
    ? "SELECT id,IF(role='user','customer','assistant') AS role,LEFT(content,2400) AS text,created_at FROM messages WHERE conversation_id=:p1 AND (role='user' OR role='assistant' AND status='completed' AND error IS NULL) ORDER BY sequence DESC LIMIT 48"+suffix
    : "SELECT id,IF(direction='in','customer','assistant') AS role,LEFT(body,2400) AS text,created_at FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND kind<>'reaction' AND (direction='in' OR direction='out' AND state IN ('delivered','read')) ORDER BY created_at DESC,id DESC LIMIT 48"+suffix,
    ch==='web'?[id]:[env,id])).rows.reverse() as Message[];
  const customer=messages.filter(m=>m.role==='customer'&&typeof m.text==='string'&&m.text.trim());
  const first=(await db.query(ch==='web'
    ? "SELECT MIN(created_at) AS first_at FROM messages WHERE conversation_id=:p1 AND role='user'"
    : "SELECT MIN(created_at) AS first_at FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction='in' AND kind<>'reaction'",ch==='web'?[id]:[env,id])).rows[0]?.first_at;
  const firstAt=messageTime(first)?.toISOString();
  if(!customer.length||!firstAt||customer.some(row=>!messageTime(row.created_at)))invalid('historical_evidence_unavailable',422);
  return {messages,customer,firstAt};
}

function reviewSnapshot(source:ConsultationSource,history: {firstAt:string;messages:Message[]}){
  return consultationHash([source.lead_id,source.identity_id,source.visitor_id,source.source,source.attribution,history.firstAt,history.messages]);
}

async function analyzeHistory(db:ConsultationDb,messages:Message[],customer:Message[]){
  return recognizeConsultation({value:undefined,messages:customer,currentMessageIds:customer.map(m=>m.id),history:[],
    context:{transcript:messages},providers:await runtimeProviders(db),historical:true});
}

async function access(db:ConsultationDb,e:Employee,ch:ConsultationChannel,id:string,lock=false){
  // Same operations grant as monitorScopes.review, without importing HTTP routes or a live pool.
  if(!dashboardScopes(e).operations)invalid('monitor_forbidden',403);
  return receptionAccess(db,e,ch,id,lock);
}
const scope=(ch:ConsultationChannel,id:string)=>({environment:waEnvironment(),type:purpose,resource:ch+'/'+id});

export async function draftHistoricalConsultation(db:ConsultationDb,e:Employee,ch:ConsultationChannel,id:string,analyze=analyzeHistory):Promise<HistoricalDraft>{
  const {source}=await access(db,e,ch,id);
  if(await readConsultationRecord(db,ch,id))invalid('historical_assessment_changed',409);
  const transcript=await history(db,ch,id);
  const {messages,customer,firstAt}=transcript;
  const snapshot=reviewSnapshot(source,transcript);
  const keys=readCredentialKeyring(undefined,waEnvironment());
  const result=await analyze(db,messages,customer);
  const candidate=result.decision;
  if(!candidate||!candidate.evidence.length)invalid('historical_analysis_unavailable',422);
  const qualification=candidate.qualification==='withdrawn'?'not_qualified':candidate.qualification;
  const decision:ConsultationDecision={version:'consultation-v3',qualification,summary:candidate.summary,subject:candidate.subject,
    subjectChanged:candidate.subjectChanged,evidence:candidate.evidence,facts:candidate.facts.filter(f=>f.certainty==='stated'),
    contactInvitation:'none',nextAction:'wait_return'};
  const token=sealCredential(keys,scope(ch,id),e.id,purpose,{draft:JSON.stringify({
    expires:Date.now()+30*60_000,snapshot,model:result.model,decision
  } satisfies DraftData)});
  return {token,qualification,summary:decision.summary,firstAt,facts:decision.facts,
    evidence:decision.evidence.map(item=>({...item,at:messageTime(customer.find(row=>row.id===item.messageId)?.created_at)!.toISOString()}))};
}

export async function saveHistoricalConsultation(db:ConsultationDb,e:Employee,ch:ConsultationChannel,id:string,input:any,clock=new Date()){
  const {source}=await access(db,e,ch,id,true);
  const {token,qualification}=input??{};
  if(typeof token!=='string'||token.length>110_000||!historicalQualifications.includes(qualification))invalid('historical_invalid_confirmation',400);
  let draft:DraftData;
  try{
    draft=JSON.parse(openCredential(readCredentialKeyring(undefined,waEnvironment()),scope(ch,id),e.id,purpose,token).draft);
  }catch{invalid('historical_draft_invalid',409);}
  const confirmation=consultationHash([token,qualification]);
  const existing=await readConsultationRecord(db,ch,id,true);
  if(existing){
    if(existing.data.historicalReview?.confirmation===confirmation)return {saved:true};
    invalid('historical_assessment_changed',409);
  }
  if(draft.expires<=clock.getTime())invalid('historical_draft_invalid',409);
  const transcript=await history(db,ch,id,true);
  const {customer,firstAt}=transcript;
  if(draft.snapshot!==reviewSnapshot(source,transcript))invalid('historical_assessment_changed',409);
  const checked=readConsultationDecision({...draft.decision,qualification:qualification as HistoricalQualification},
    customer,customer.map(m=>m.id)).decision;
  if(!checked?.evidence.length)invalid('historical_invalid_confirmation',400);
  const anchor=customer.filter(row=>checked.evidence.some(evidence=>evidence.messageId===row.id));
  const at=messageTime(anchor.at(-1)?.created_at);
  const firstQualified=checked.qualification==='qualified'?messageTime(anchor[0]?.created_at):null;
  if(!at||(checked.qualification==='qualified'&&!firstQualified))invalid('historical_evidence_unavailable',422);
  // Only these assessment rows are written. The live decision path also handles
  // customer preferences, service offers and acquisition signals.
  const record=await ensureConsultationRecord(db,ch,source,clock);
  if(Number(record.revision)!==0)invalid('historical_assessment_changed',409);
  const review={confirmation,qualification:checked.qualification,reviewedBy:e.id,reviewedAt:clock.toISOString(),firstAt,model:draft.model??null,
    sourceEvidence:consultationHash(source.attribution??source.source??null)};
  const data={...record.data,summary:checked.summary,subject:checked.subject,nextAction:'wait_return',
    facts:mergeConsultationFacts(undefined,checked,at.toISOString()),lastDecisionAt:at.toISOString(),historicalReview:review};
  const messageId=anchor.at(-1)!.id;
  await db.query(`INSERT INTO consultation_decisions(environment,id,record_id,source_message_id,state,data,created_at)
    VALUES(:p1,:p2,:p3,:p4,'applied',:p5,:p6)`,
    [record.environment,consultationHash(['historical-consultation',record.environment,record.id,messageId]),record.id,messageId,
      {version:'consultation-v3',decision:checked,historicalReview:review},clock]);
  await db.query(`UPDATE consultation_records SET qualification=:p3,first_qualified_at=:p4,latest_message_id=:p5,revision=:p6,data=:p7,updated_at=:p8 WHERE environment=:p1 AND id=:p2`,
    [record.environment,record.id,checked.qualification,firstQualified,messageId,1,data,clock]);
  return {saved:true};
}
