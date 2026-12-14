import './helpers/mockPortalDatabase.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {EventEmitter} from 'node:events';
import {observeWhatsAppPost} from '../server/observability/whatsappWebhook.ts';
import {beginAiCall,observeQueue,observeWait} from '../server/observability/aiCapacity.ts';
import {startTelemetry,stopTelemetry} from '../server/observability/telemetry.ts';
import {httpRoute,mountHttpMetrics,requestAttributes} from '../server/observability/httpMetrics.ts';
import {collectors,operationalInstruments,resetOperationalState} from '../server/observability/businessMetrics.ts';

/** The exporter's own HTTP handler, so the text is exactly what Prometheus receives. */
async function scrape(){
  const exporter=await startTelemetry({host:'127.0.0.1',version:'abc1234',environment:'dev',serve:false});
  return new Promise<string>((resolve,reject)=>{
    let body='';
    const response={statusCode:200,setHeader(){},write(chunk:string){body+=chunk;},end(chunk?:string){if(chunk)body+=chunk;resolve(body);},
      on(){return response;},once(){return response;},emit(){return false;}};
    try{exporter.getMetricsRequestHandler({} as any,response as any);}catch(error){reject(error);}
  });
}

/** One fixture value for every collector, so every business instrument reports. */
function fixtureCollectors(){
  const now=new Date().toISOString();
  Object.assign(collectors,{
    mail:async()=>({mode:'smtp',enabled:true,queue:{count:1,oldestAt:now},deliveries:{accepted:3},
      accounts:[{address:'a@uperedu.com',enabled:true,inPool:true,daily:{used:1,limit:10},external:{used:0,limit:5},monthly:{used:1,limit:100}}],
      pools:[{id:'main',enabled:true,daily:{used:1,limit:50},recipients:{used:1,limit:20}}]}),
    notifications:async()=>[{channel:'lark',overdue:1,oldestDueAt:now,stuck:0}],
    notificationTotals:async()=>[{channel:'lark',result:'accepted',total:4}],
    outbox:async()=>({pending:1,oldestAt:now}),
    finance:async()=>({pending:1,oldestAt:now}),
    intake:async()=>({open:true,enabled:true}),
    sync:async()=>[{source:'ga_traffic',through:'2026-12-04'}],
    meta:async()=>({enabled:true,lastSuccessAt:now}),
    promotionOpens:async()=>[{campaign:'organic',total:2}],
    chat:async()=>[{outcome:'completed',total:5}],
    ai:async()=>[{model:'gpt-4.1-mini',result:'success',total:5}],
    orders:async()=>[{entry:'direct',total:2}],
    paymentsConfirmed:async()=>1,
  });
  resetOperationalState();
}

test('AI capacity exporter separates channels and releases slots on timeouts and throttling',async()=>{
  fixtureCollectors();
  try{
    await scrape();
    observeQueue(5,31,3);
    observeWait(6);
    const finish=beginAiCall('web');
    assert.match(await scrape(),/uper_ai_inflight\{[^}]*channel="web"[^}]*\} 1/);
    finish(90000,'error','provider_timeout');
    beginAiCall('whatsapp')(100,'error','provider_http_429');
    const text=await scrape();
    assert.match(text,/uper_ai_inflight\{[^}]*channel="web"[^}]*\} 0/);
    assert.match(text,/uper_ai_calls_total\{[^}]*outcome="limited"[^}]*\} 1/);
    assert.match(text,/uper_ai_calls_total\{[^}]*outcome="timeout"[^}]*\} 1/);
    for(const name of ['uper_ai_call_duration_seconds_bucket','uper_wa_queue_wait_seconds_bucket','uper_wa_queue_oldest_seconds','uper_wa_worker_limit','uper_wa_snapshot_age_seconds','uper_wa_queue_pending'])assert.ok(text.includes(name),name);
  }finally{await stopTelemetry();}
});
test('WhatsApp timing exporter counts one POST, preserves duplicate classification and has bounded labels',async()=>{
  fixtureCollectors();
  try{
    await scrape();
    const res=Object.assign(new EventEmitter(),{statusCode:200,locals:{traceId:'synthetic-sensitive-identifier'} as any});
    observeWhatsAppPost({} as any,res as any,()=>{});
    const timing=res.locals.waPost;
    timing.change('transaction');timing.change('receipt_lookup');timing.duplicate=true;
    timing.change('commit');timing.change('publish');
    res.emit('finish');res.emit('close');
    const text=await scrape();
    assert.match(text,/uper_wa_webhook_response_seconds_count\{[^}]*outcome="duplicate"[^}]*\} 1/);
    assert.match(text,/uper_wa_webhook_transaction_seconds_count\{[^}]*outcome="duplicate"[^}]*\} 1/);
    assert.match(text,/uper_wa_webhook_phase_seconds_count\{[^}]*stage="commit"[^}]*\} 1/);
    assert.doesNotMatch(text,/synthetic-sensitive-identifier|outcome="aborted"/);
  }finally{await stopTelemetry();}
});

test('only the matched route template becomes a label; unknown methods are folded', () => {
  assert.equal(httpRoute({baseUrl:'/api/crm',route:{path:'/leads/:id'}} as any),'/api/crm/leads/:id');
  assert.equal(httpRoute({baseUrl:'',route:undefined} as any),undefined,'static files and 404s carry no route');
  assert.deepEqual(requestAttributes({method:'BREW',baseUrl:'',route:undefined} as any,404),
    {'http.request.method':'_OTHER','http.response.status_code':404});
});

test('HTTP requests are exported as the semantic-convention histogram without raw paths or ids', async () => {
  const handlers:((q:any,r:any,n:()=>void)=>void)[]=[];
  mountHttpMetrics({use:(handler:any)=>handlers.push(handler)} as any);
  try{
    await startTelemetry({host:'127.0.0.1',version:'abc1234',environment:'dev',serve:false});
    const response=Object.assign(new EventEmitter(),{statusCode:503});
    const request={method:'POST',baseUrl:'',path:'/api/enrollment/orders/123e4567',route:{path:'/api/enrollment/orders/:id'}};
    handlers[0](request,response,()=>undefined);
    response.emit('finish');
    response.emit('close');
    const text=await scrape();
    const count=text.split('\n').filter(line=>line.startsWith('http_server_request_duration_count{'));
    assert.equal(count.length,1,'finish and close record the request once');
    assert.match(count[0],/http_request_method="POST"/);
    assert.match(count[0],/http_route="\/api\/enrollment\/orders\/:id"/);
    assert.match(count[0],/http_response_status_code="503"/);
    assert.ok(!text.includes('123e4567'),'the concrete id never becomes a label');
    assert.match(text,/^uper_build_info\{version="abc1234",environment="dev"\} 1$/m);
  }finally{await stopTelemetry();}
});

test('exported names match the catalogue and alert rules (pins the exporter naming)', async () => {
  // The JS exporter adds no unit suffix and appends _total to counters. If an upgrade changes that,
  // this fails before the rules in deploy/monitoring silently stop matching.
  const expected=operationalInstruments.map(([name,kind])=>name.replaceAll('.','_')+(kind==='counter'?'_total':''));
  assert.ok(expected.includes('uper_mail_queue_age'));
  assert.ok(expected.includes('uper_notification_deliveries_total'));
  fixtureCollectors();
  try{
    const text=await scrape();
    // The worker heartbeat only exists in a process that runs the worker.
    for(const name of expected.filter(name=>name!=='uper_worker_heartbeat_timestamp'))assert.match(text,new RegExp(`^# TYPE ${name} (gauge|counter)$`,'m'),name);
    assert.match(text,/^# TYPE nodejs_eventloop_utilization gauge$/m,'Node runtime metrics are present');
    // Every collector starts at 0 failures, so increase() also counts a collector's first failure.
    for(const collector of Object.keys(collectors))
      assert.match(text,new RegExp(`^uper_metrics_collect_errors_total\\{collector="${collector}"\\} 0$`,'m'),collector);
  }finally{await stopTelemetry();}
});

test('event-loop delay is reported in seconds at millisecond scale, not offset by the sampling resolution', async () => {
  try{
    await scrape();
    await new Promise(resolve=>setTimeout(resolve,300));
    const text=await scrape();
    const p99=text.split('\n').find(line=>line.startsWith('nodejs_eventloop_delay_p99'));
    assert.ok(p99,'the runtime p99 delay is exported');
    const value=Number(p99.split(' ').at(-1));
    assert.ok(value>0&&value<0.5,`an idle test process reports a small delay, got ${value}s`);
  }finally{await stopTelemetry();}
});
