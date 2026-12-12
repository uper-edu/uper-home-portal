import assert from 'node:assert/strict';
import {test,type TestContext} from 'node:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createPrivateFile} from '../server/privateFile.mjs';
import {draftHistoricalConsultation,saveHistoricalConsultation} from '../server/portal/historicalConsultation.ts';
import {recognizeConsultation} from '../server/portal/consultationRecognition.ts';
import {recordConsultationDecision,type ConsultationChannel} from '../server/portal/consultationRecords.ts';
import type {Employee} from '../server/portal/identity.ts';
import {firstQualifiedByReview,type HistoricalQualification} from '../src/utils/historicalConsultation.ts';

const manager:Employee={id:'reviewer',teams:['ops'],permissions:['crm.read','crm.operations.manage'],scope:'all'};
const first='2026-11-07T02:00:00.000Z', at='2026-11-07T03:00:00.000Z';
const quote='Kapan kelas HSK 1 dimulai?';
function assessment(messageId='ask'){
  return {version:'consultation-v3',qualification:'qualified',subject:'contact',subjectChanged:false,summary:'HSK 1',
    evidence:[{messageId,quote}],facts:[],nextAction:'wait_return',contactInvitation:'none'};
}
function fixture(t:TestContext,channel:ConsultationChannel){
  const dir=mkdtempSync(join(tmpdir(),'uper-review-')),file=join(dir,'fixture.json');
  const prev={PORTAL_ENV:process.env.PORTAL_ENV,PORTAL_CREDENTIAL_KEYRING_FILE:process.env.PORTAL_CREDENTIAL_KEYRING_FILE};
  t.after(()=>{
    for(const [k,v] of Object.entries(prev))if(v===undefined)delete process.env[k];else process.env[k]=v;
    rmSync(dir,{recursive:true,force:true});
  });
  createPrivateFile(file,JSON.stringify({environment:'dev',active:'fixture',keys:{fixture:'a'.repeat(64)}}));
  process.env.PORTAL_ENV='dev';process.env.PORTAL_CREDENTIAL_KEYRING_FILE=file;
  const source={id:'thread',lead_id:'customer',profile:{owner:'rep'},source:{kind:'instagram_profile'}};
  const messages=[
    {id:'hi',role:'customer',text:'Halo',created_at:first},
    {id:'response',role:'assistant',text:'Selamat siang',created_at:first},
    {id:'ask',role:'customer',text:quote,created_at:at},
  ];
  const state:{record?:any;decisions:any[];writes:number}={decisions:[],writes:0};
  const db={async query(sql:string,a:any[]=[]){
    if(sql.startsWith('SELECT c.*,l.profile')||sql.startsWith('SELECT id,visitor_id')||sql.startsWith('SELECT id,identity_id'))return {rows:[source]};
    if(sql.startsWith('SELECT * FROM reception_threads')||sql.startsWith('SELECT source_message_id')||sql.startsWith('SELECT value FROM portal_settings'))return {rows:[]};
    if(sql.startsWith('SELECT * FROM consultation_records'))return {rows:state.record?[structuredClone(state.record)]:[]};
    if(sql.startsWith('SELECT MIN(created_at)'))return {rows:[{first_at:first}]};
    if(sql.startsWith('SELECT id,IF(')){
      assert.ok(sql.includes(channel==='web'?'FROM messages':'FROM whatsapp_messages'));
      assert.match(sql,/LIMIT 48/);
      return {rows:messages.slice().reverse()};
    }
    if(sql.startsWith('SELECT id,content AS text')||sql.startsWith('SELECT id,body AS text'))return {rows:messages.slice(-1)};
    if(sql.startsWith('INSERT INTO consultation_records')){
      state.record??={environment:a[0],id:a[1],channel,conversation_id:a[3],lead_id:a[5],revision:0,data:a[6]};
    }else if(sql.startsWith('INSERT INTO consultation_decisions')){
      state.decisions.push(a);
    }else if(sql.startsWith('UPDATE consultation_records SET qualification=')){
      Object.assign(state.record,{qualification:a[2],first_qualified_at:a[3],revision:a[5],data:a[6]});
    }else assert.fail('Unexpected database operation '+sql.slice(0,80));
    state.writes++;
    return {rows:[]};
  }};
  const draft=(actor=manager,messageId='ask')=>draftHistoricalConsultation(db,actor,channel,'thread',async(_,transcript,customer)=>
    recognizeConsultation({value:undefined,messages:customer,currentMessageIds:customer.map(m=>m.id),history:[],
      context:{transcript},providers:[{provider:'openai',model:'fixture',url:'https://fixture.invalid',key:'fixture'}],
      historical:true,request:async(_url,init)=>{
        const body=JSON.parse(String(init?.body));
        assert.match(body.messages[0].content,/historical transcript/);
        return Response.json({choices:[{message:{content:JSON.stringify({consultation:assessment(messageId)})},finish_reason:'stop'}]});
      }}));
  const confirm=(token:string,qualification:HistoricalQualification='qualified',actor=manager,clock=new Date())=>
    saveHistoricalConsultation(db,actor,channel,'thread',{token,qualification},clock);
  return {db,messages,state,source,draft,confirm};
}

for(const channel of ['web','whatsapp'] as const){
  test(channel+' review requires a separate confirmation, preserves the customer quote and cannot acquire or send',async t=>{
    const {state,draft,confirm}=fixture(t,channel);
    const item=await draft();
    assert.equal(state.writes,0);
    assert.equal(item.firstAt,first);
    assert.deepEqual(item.evidence,[{messageId:'ask',quote,at}]);
    await confirm(item.token);
    assert.equal(state.record.lead_id,'customer');
    assert.equal(state.record.first_qualified_at.toISOString(),at);
    assert.equal(state.record.data.historicalReview.reviewedBy,manager.id);
    assert.ok(firstQualifiedByReview(state.record.data.historicalReview));
    assert.equal(state.decisions[0][3],'ask');
    assert.equal(state.decisions[0][4].decision.evidence[0].quote,quote);
    await confirm(item.token);
    assert.equal(state.writes,3);
    await assert.rejects(()=>confirm(item.token,'uncertain'),/historical_assessment_changed/);
    await assert.rejects(()=>draft(),/historical_assessment_changed/);
  });
  test(channel+' refuses stale, expired, cross-account and unauthorized drafts',async t=>{
    const {messages,state,source,draft,confirm}=fixture(t,channel);
    await assert.rejects(()=>draft({...manager,permissions:['crm.read']}),/monitor_forbidden/);
    const {token}=await draft();
    await assert.rejects(()=>confirm(token,'qualified',{...manager,id:'other'}),/historical_draft_invalid/);
    await assert.rejects(()=>confirm(token,'qualified',manager,new Date(Date.now()+31*60_000)),/historical_draft_invalid/);
    source.lead_id='other';
    await assert.rejects(()=>confirm(token),/historical_assessment_changed/);
    source.lead_id='customer';
    source.source.kind='website';
    await assert.rejects(()=>confirm(token),/historical_assessment_changed/);
    source.source.kind='instagram_profile';
    messages.push({...messages[2],id:'new'});
    await assert.rejects(()=>confirm(token),/historical_assessment_changed/);
    messages.pop();
    state.record={data:{},revision:1};
    await assert.rejects(()=>confirm(token),/historical_assessment_changed/);
    assert.equal(state.writes,0);
  });
  test(channel+' first live qualification following an uncertain historical review still counts',async t=>{
    const {db,messages,state,draft,confirm}=fixture(t,channel);
    const {token}=await draft();
    await confirm(token,'uncertain');
    assert.equal(state.record.first_qualified_at,null);
    const created_at='2026-12-11T04:00:00.000Z';
    messages.push({id:'new',role:'customer',text:quote,created_at});
    const saved=await recordConsultationDecision(db,{channel,conversationId:'thread',currentMessageIds:['new'],value:assessment('new')});
    assert.equal(saved.record.qualification,'qualified');
    assert.equal(new Date(saved.record.first_qualified_at as string).toISOString(),created_at);
    assert.equal(firstQualifiedByReview(saved.record.data.historicalReview),false);
  });
}
test('assistant text cannot support a review and a missing transcript cannot be saved',async t=>{
  const {messages,state,draft}=fixture(t,'web');
  messages[1].text=quote;
  await assert.rejects(()=>draft(manager,'response'),/historical_analysis_unavailable/);
  messages.length=0;
  await assert.rejects(()=>draft(),/historical_evidence_unavailable/);
  assert.equal(state.writes,0);
  assert.equal(firstQualifiedByReview({qualification:'not_qualified'}),false);
  assert.equal(firstQualifiedByReview({}),true);
});
