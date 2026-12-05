import './helpers/mockPortalDatabase.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import {operationalInstruments} from '../server/observability/businessMetrics.ts';

const monitoring='deploy/monitoring';
const release='releases/v20261205162902';
const read=(file:string)=>fs.readFileSync(file,'utf8');
const files=(dir:string,ext:string)=>fs.readdirSync(dir).filter(name=>name.endsWith(ext)).map(name=>path.join(dir,name));
const rules=files(`${monitoring}/prometheus/rules`,'.yml');
const dashboards=files(`${monitoring}/grafana/dashboards`,'.json');
const exported=new Set([...operationalInstruments.map(([name,kind])=>name.replaceAll('.','_')+(kind==='counter'?'_total':'')),
  'uper_build_info','uper_metrics_collect_errors_total']);

test('every uper_* metric used by an alert rule or dashboard is one the portal exports', () => {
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
  const name='v20261205162903_reporting_views.sql';
  const prod=read(`${release}/prod/sql/increments/${name}`);
  for(const environment of ['dev','test','prod']){
    const sql=read(`${release}/${environment}/sql/increments/${name}`);
    assert.equal(sql,prod.replace("@uper_expected_environment='prod'",`@uper_expected_environment='${environment}'`),`${environment} differs only in its gate`);
    assert.equal(read(`${release}/${environment}/sql/full.sql`),sql,`${environment} full.sql is the ordered increments`);
  }
  assert.doesNotMatch(prod,/FOREIGN KEY|REFERENCES|ON DELETE|ON UPDATE/i);
  assert.doesNotMatch(prod,/\b(CREATE TABLE|ALTER TABLE|DROP TABLE|UPDATE |DELETE FROM|CREATE USER|GRANT )/i,'views and one audit row only');
  assert.match(prod,/^-- MANUAL ONLY\./);
  assert.match(read('sql/README.md'),new RegExp(name));
  const views=new Set([...prod.matchAll(/CREATE OR REPLACE SQL SECURITY DEFINER VIEW (rpt_\w+)/g)].map(match=>match[1]));
  assert.equal(views.size,9);
  for(const file of dashboards)
    for(const [view] of read(file).matchAll(/\brpt_daily_\w+/g))assert.ok(views.has(view),`${file} queries ${view}, which the release does not create`);
  // Views expose daily aggregates only: no customer identity columns.
  assert.doesNotMatch(prod,/\b(email|phone|name)\b\s+AS\b/i);
});
