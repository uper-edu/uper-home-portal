import './helpers/mockPortalDatabase.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {collectors,operationalPoints,readOperationalState,resetOperationalState,type OperationalState} from '../server/observability/businessMetrics.ts';

const now=Date.parse('2026-12-05T08:00:00Z');
const minutesAgo=(minutes:number)=>new Date(now-minutes*60_000).toISOString();
const values=(points:ReturnType<typeof operationalPoints>,name:string)=>points[name]??[];

test('mail quotas report only enabled mailboxes in the pool; an empty queue has zero age', () => {
  const state:OperationalState={mail:{mode:'smtp',enabled:true,queue:{count:0,oldestAt:null},deliveries:{accepted:7,rejected:1},
    accounts:[
      {address:'a@uperedu.com',enabled:true,inPool:true,daily:{used:170,limit:200},external:{used:3,limit:50},monthly:{used:900,limit:null}},
      {address:'b@uperedu.com',enabled:false,inPool:true,daily:{used:0,limit:200},external:{used:0,limit:50},monthly:{used:0,limit:1000}},
      {address:'c@uperedu.com',enabled:true,inPool:false,daily:{used:5,limit:200},external:{used:0,limit:50},monthly:{used:5,limit:1000}},
    ],pools:[]}};
  const points=operationalPoints(state,now);
  assert.deepEqual(values(points,'uper.mail.queue.age'),[{value:0,attributes:undefined}]);
  const used=values(points,'uper.mail.quota.used');
  assert.deepEqual(used.map(point=>point.attributes),[
    {account:'a@uperedu.com',period:'daily'},{account:'a@uperedu.com',period:'external'},{account:'a@uperedu.com',period:'monthly'}]);
  // A monthly limit that is not set produces no limit series, so no ratio alert can fire on it.
  assert.deepEqual(values(points,'uper.mail.quota.limit').map(point=>point.attributes?.period),['daily','external']);
  assert.deepEqual(values(points,'uper.mail.deliveries'),[{value:7,attributes:{result:'accepted'}},{value:1,attributes:{result:'rejected'}},
    {value:0,attributes:{result:'unknown'}},{value:0,attributes:{result:'simulated'}}],'results that never happened are reported as 0');
});

test('ages are measured from the oldest waiting item; sync freshness from the end of the last covered Jakarta day', () => {
  const points=operationalPoints({
    notifications:[{channel:'lark',overdue:2,oldestDueAt:minutesAgo(12),stuck:0},{channel:'inapp',overdue:0,oldestDueAt:null,stuck:0}],
    outbox:{pending:1,oldestAt:minutesAgo(3)},
    finance:{pending:0,oldestAt:null},
    sync:[{source:'ga_traffic',through:'2026-12-03'},{source:'ga_funnel',through:null}],
    meta:{enabled:false,lastSuccessAt:minutesAgo(5)},
  },now);
  assert.deepEqual(values(points,'uper.notification.overdue.age'),[{value:0,attributes:{channel:'inapp'}},{value:720,attributes:{channel:'lark'}}]);
  assert.deepEqual(values(points,'uper.outbox.age'),[{value:180,attributes:undefined}]);
  assert.deepEqual(values(points,'uper.finance.review.age'),[{value:0,attributes:undefined}]);
  // 2026-12-03 ends at 2026-12-03T17:00Z (00:00 WIB on the 4th); now is 2026-12-05T08:00Z.
  assert.deepEqual(values(points,'uper.data_sync.age'),[{value:39*3600,attributes:{source:'ga_traffic'}}],
    'a source never synced and Meta with sync switched off report nothing rather than a misleading age');
});

test('the intake gauges distinguish switched off from switched on but not accepting', () => {
  const points=operationalPoints({intake:{open:false,enabled:true}},now);
  assert.deepEqual(values(points,'uper.enrollment.intake.open'),[{value:0,attributes:undefined}]);
  assert.deepEqual(values(points,'uper.enrollment.enabled'),[{value:1,attributes:undefined}]);
});

test('database values become bounded labels: unexpected text folds into other', async () => {
  const client={async query(sql:string){
    if(sql.includes('FROM enrollment_orders'))return {rows:[{entry:'direct',total:3},{entry:'Weird entry <script>',total:1},{entry:null,total:2}]};
    throw Error('unexpected SQL');
  }};
  assert.deepEqual(await collectors.orders(client,now),[{entry:'direct',total:3},{entry:'other',total:1},{entry:'other',total:2}]);
});

test('state is cached for a minute and a failing collector keeps its previous value', async () => {
  const original={...collectors};
  let outboxCalls=0,financeFails=false;
  try{
    for(const name of Object.keys(collectors) as (keyof typeof collectors)[])(collectors as any)[name]=async()=>undefined;
    collectors.outbox=async()=>{outboxCalls++;return {pending:outboxCalls,oldestAt:null};};
    collectors.finance=async()=>{if(financeFails)throw Error('database down');return {pending:4,oldestAt:null};};
    resetOperationalState();
    const client={query:async()=>({rows:[]})};
    assert.equal((await readOperationalState(now,client)).outbox?.pending,1);
    assert.equal((await readOperationalState(now+30_000,client)).outbox?.pending,1,'within a minute the cached state is reused');
    financeFails=true;
    const later=await readOperationalState(now+61_000,client);
    assert.equal(later.outbox?.pending,2,'after a minute every collector runs again');
    assert.equal(later.finance?.pending,4,'a failed collector keeps its last known value');
  }finally{
    Object.assign(collectors,original);
    resetOperationalState();
  }
});

test('counters start at 0 for every known label so the first failure is counted by increase()', () => {
  const points=operationalPoints({notifications:[],notificationTotals:[{channel:'lark',result:'accepted',total:3}],chat:[]},now);
  const deliveries=values(points,'uper.notification.deliveries');
  assert.equal(deliveries.length,10,'2 channels x 5 results');
  assert.deepEqual(deliveries.find(point=>point.attributes?.channel==='lark'&&point.attributes?.result==='failed'),{value:0,attributes:{channel:'lark',result:'failed'}});
  assert.deepEqual(deliveries.find(point=>point.attributes?.result==='accepted'&&point.attributes?.channel==='lark')?.value,3);
  assert.deepEqual(values(points,'uper.chat.replies'),[{value:0,attributes:{outcome:'completed'}},{value:0,attributes:{outcome:'failed'}}]);
  assert.deepEqual(values(points,'uper.notification.overdue.jobs').map(point=>point.attributes?.channel),['inapp','lark']);
  // An unexpected channel from the database is still reported, alongside the known ones.
  const extra=operationalPoints({notificationTotals:[{channel:'email',result:'failed',total:1}]},now);
  assert.equal(values(extra,'uper.notification.deliveries').find(point=>point.attributes?.channel==='email'&&point.attributes?.result==='failed')?.value,1);
});
