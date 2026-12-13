import './helpers/mockPortalDatabase.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import {operationalInstruments} from '../server/observability/businessMetrics.ts';
import {beginAiCall,observeQueue,observeWait} from '../server/observability/aiCapacity.ts';
import {startTelemetry,stopTelemetry} from '../server/observability/telemetry.ts';

const monitoring='deploy/monitoring';
const release='releases/v20261205162902';
const read=(file:string)=>fs.readFileSync(file,'utf8');
const files=(dir:string,ext:string)=>fs.readdirSync(dir).filter(name=>name.endsWith(ext)).map(name=>path.join(dir,name));
const rules=files(`${monitoring}/prometheus/rules`,'.yml');
const dashboards=files(`${monitoring}/grafana/dashboards`,'.json');
const exported=new Set([...operationalInstruments.map(([name,kind])=>name.replaceAll('.','_')+(kind==='counter'?'_total':'')),
  'uper_build_info','uper_metrics_collect_errors_total']);

test('every uper_* metric used by an alert rule or dashboard is one the portal exports', async context => {
  const exporter=await startTelemetry({host:'127.0.0.1',version:'test',environment:'dev',serve:false});
  context.after(()=>stopTelemetry());
  beginAiCall('web')(500,'received');
  observeQueue(0,0,3);
  observeWait(1);
  const scrape=await new Promise<string>(resolve=>{
    let output='';
    exporter.getMetricsRequestHandler({} as any,{
      setHeader(){},write(chunk:string){output+=chunk;},end(chunk?:string){resolve(output+(chunk??''));},
      on(){return this;},once(){return this;},emit(){return false;}
    } as any);
  });
  for(const [name] of scrape.matchAll(/^uper_(?:ai|wa)_[a-z_]+/gm))exported.add(name);
  for(const file of [...rules,...dashboards]){
    for(const [name] of read(file).matchAll(/\buper_[a-z_]+/g))
      assert.ok(exported.has(name),`${file} uses ${name}, which the portal does not export`);
  }
});

test('dashboards are valid, laid out on the 24-column grid and use only known data sources', () => {
  for(const file of dashboards){
    const dashboard=JSON.parse(read(file));
    const ids=dashboard.panels.map((panel:any)=>panel.id);
    assert.equal(new Set(ids).size,ids.length,`${file} panel ids are unique`);
    for(const panel of dashboard.panels){
      assert.ok(panel.gridPos.x+panel.gridPos.w<=24,`${file}: ${panel.title} fits the grid`);
      for(const target of panel.targets??[])assert.ok(['prometheus','portal-mysql'].includes(target.datasource?.uid),`${file}: ${panel.title}`);
    }
  }
});

test('the kustomization ships every rule file and dashboard in the repository', () => {
  const kustomization=read(`${monitoring}/kustomization.yaml`);
  for(const file of [...rules,...dashboards])assert.ok(kustomization.includes(path.relative(monitoring,file)),`${file} is in kustomization.yaml`);
});

test('reporting views: one reviewed definition for every environment, read-only and registered', () => {
  const releases=[
    {dir:release,name:'v20261205162903_reporting_views.sql',views:9},
    {dir:'releases/v20261205212827',name:'v20261205212828_reporting_views_delivery.sql',views:2},
  ];
  const views=new Set<string>();
  for(const {dir,name,views:count} of releases){
    const prod=read(`${dir}/prod/sql/increments/${name}`);
    for(const environment of ['dev','test','prod']){
      const sql=read(`${dir}/${environment}/sql/increments/${name}`);
      assert.equal(sql,prod.replace("@uper_expected_environment='prod'",`@uper_expected_environment='${environment}'`),`${name}: ${environment} differs only in its gate`);
      assert.equal(read(`${dir}/${environment}/sql/full.sql`),sql,`${name}: ${environment} full.sql is the ordered increments`);
    }
    assert.doesNotMatch(prod,/FOREIGN KEY|REFERENCES|ON DELETE|ON UPDATE/i);
    assert.doesNotMatch(prod,/\b(CREATE TABLE|ALTER TABLE|DROP TABLE|UPDATE |DELETE FROM|CREATE USER|GRANT )/i,`${name}: views and one audit row only`);
    assert.match(prod,/^-- MANUAL ONLY\./);
    assert.match(read('sql/README.md'),new RegExp(name));
    const created=[...prod.matchAll(/CREATE OR REPLACE SQL SECURITY DEFINER VIEW (rpt_\w+)/g)].map(match=>match[1]);
    assert.equal(new Set(created).size,count,`${name} creates ${count} views`);
    for(const view of created){
      assert.ok(!views.has(view),`${view} is defined by one release only`);
      views.add(view);
    }
    // Views expose daily aggregates only: no customer identity or recipient columns.
    assert.doesNotMatch(prod,/\b(email|phone|name|recipient)\b\s+AS\b/i);
  }
  for(const file of dashboards)
    for(const [view] of read(file).matchAll(/\brpt_daily_\w+/g))assert.ok(views.has(view),`${file} queries ${view}, which no release creates`);
});
