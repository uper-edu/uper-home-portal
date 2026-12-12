import {test} from 'node:test';
import assert from 'node:assert/strict';
import {monitorLayoutOrder,monitorOverviewBlocks,moveMonitorBlock,readMonitorLayout} from '../src/utils/consultationMonitorLayout.ts';
import {monitorMetricTone,highestMonitorRisk} from '../src/utils/consultationMonitorTone.ts';
import {monitorDefaults,monitorTopics,type MonitorIssue,type MonitorSnapshot} from '../src/utils/consultationMonitor.ts';
import {allDemoStages,makeMonitorDemoConversion,makeMonitorDemo,demoConversionEvidence,demoMonitorPoint} from '../src/components/crm/monitor/monitorDemo.ts';

test('layout moves one whole block, preserves every other block, and rejects bad persisted orders',()=>{
  const order=[...monitorOverviewBlocks];
  const moved=moveMonitorBlock(order,'conversion',0);
  assert.deepEqual(moved,['conversion','attention','summary','topics']);
  assert.deepEqual(monitorLayoutOrder(moved),moved);
  assert.deepEqual(order,monitorOverviewBlocks);
  assert.equal(moveMonitorBlock(moved,'conversion',-1),moved);
  assert.equal(monitorLayoutOrder(['attention','attention','conversion','topics']),undefined);
  assert.equal(monitorLayoutOrder(['attention','conversion','summary','channel']),undefined);
  assert.deepEqual(readMonitorLayout({order:['attention'],revision:1}),{order,revision:1});
});

test('only evidence-backed failures are red and zero or unavailable counts are neutral',()=>{
  assert.equal(monitorMetricTone({id:'delivery_failed',value:0},[]),undefined);
  assert.equal(monitorMetricTone({id:'meta_failed',value:null},[]),undefined);
  assert.equal(monitorMetricTone({id:'delivery_failed',value:2},[]),'danger');
  assert.equal(monitorMetricTone({id:'reply_late',value:2},[]),'danger');
  assert.equal(monitorMetricTone({id:'meta_unknown',value:2},[]),'warning');
  assert.equal(monitorMetricTone({id:'meta_blocked',value:2},[]),'info');
  assert.equal(monitorMetricTone({id:'reply_coverage',value:0,denominator:30},[]),'warning');
  const critical:MonitorIssue={code:'failure_rate',metric:'failure_rate',group:'models',severity:'danger',oldest:'',count:10};
  assert.equal(monitorMetricTone({id:'failure_rate',value:18},[critical]),'danger');
  assert.equal(highestMonitorRisk(['info','success','warning','danger']),'danger');
});

test('demo covers every current stage, includes mature and recent records, and marks sample records',()=>{
  const input:MonitorSnapshot={from:'2026-11-28T17:00:00.000Z',to:'2026-12-12T17:00:00.000Z',asOf:'2026-12-12T13:40:00.000Z',
    environment:'dev',coverageSince:null,scope:'visible',metrics:[],issues:[],canReview:true,canConfigure:true,rules:monitorDefaults,revision:0};
  const conversion=makeMonitorDemoConversion(input,'zh');
  assert.equal(allDemoStages(conversion),true);
  const companyTestDemo=makeMonitorDemoConversion({...input,environment:'test'},'zh');
  assert.equal(companyTestDemo.threads.length,78);
  assert.ok(companyTestDemo.threads.length<conversion.threads.length);
  assert.equal(allDemoStages(companyTestDemo),true);
  for(const channel of ['web','whatsapp']){
    assert.equal(allDemoStages({...companyTestDemo,threads:companyTestDemo.threads.filter(row=>row.channel===channel)}),true);
  }
  assert.ok(companyTestDemo.threads.some(row=>row.observing));
  assert.ok(companyTestDemo.threads.some(row=>!row.observing));

  assert.equal(conversion.days.length,14);
  assert.ok(new Set(conversion.days.map(day=>conversion.threads.filter(row=>row.day===day).length)).size>3);
  assert.ok(conversion.threads.some(row=>row.observing));
  assert.ok(conversion.threads.some(row=>!row.observing&&row.stages.current==='paid'&&row.stages.seven==='order'));
  assert.deepEqual(new Set(conversion.threads.map(row=>row.risk)),new Set(['normal','staff','urgent','support']));
  assert.ok(conversion.threads.some(row=>row.sourcePath==='/chat'));
  assert.ok(conversion.threads.some(row=>row.sourcePath==='/enrollment'));
  for(const topic of monitorTopics){
    const dashboard=makeMonitorDemo(input,topic,'all',conversion);
    assert.ok(dashboard.issues.length>0);
    assert.equal(dashboard.canReview,false);assert.equal(dashboard.canConfigure,false);
  }
  const chat=makeMonitorDemo(input,'overview','web',conversion);
  assert.equal(chat.metrics.find(metric=>metric.id==='delivery_failed')?.value,0);
  const firstChat=chat.metrics.find(metric=>metric.id==='new_threads')?.value??0;
  assert.equal(firstChat,conversion.threads.filter(row=>row.channel==='web').length);
  const inbound=chat.metrics.find(metric=>metric.id==='inbound')!;
  assert.ok(inbound.value!>=firstChat);
  assert.equal(inbound.series.reduce((sum,day)=>sum+day.web+day.whatsapp,0),inbound.value);
  assert.equal(demoMonitorPoint('reply_late','zh',input.asOf,'web',2).items[0].simulated,true);
  assert.ok(demoConversionEvidence(conversion.threads[0],'zh').name?.startsWith('模拟客户'));
});
