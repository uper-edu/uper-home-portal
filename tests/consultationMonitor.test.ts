import assert from 'node:assert/strict';
import {test} from 'node:test';
import {metricGuide,groupText} from '../src/components/crm/monitor/monitorText.ts';
import {monitorMetricIds,monitorDateRangeIssue,monitorPresetRange,monitorGroups,monitorRules,monitorDefaults,monitorThreadUrl} from '../src/utils/consultationMonitor.ts';
import {isPrivatePath,resolveMetadata} from '../src/utils/siteMetadata.ts';

test('all monitor measures have a distinct ID and usable explanations in all three languages',()=>{
  assert.equal(new Set(monitorMetricIds).size,monitorMetricIds.length);
  assert.deepEqual(Object.keys(metricGuide).sort(),[...monitorMetricIds].sort());
  for(const id of monitorMetricIds)for(const part of Object.values(metricGuide[id])){
    assert.equal(part.length,3,id);
    assert.ok(part.every(p=>p.trim().length>=3),id);
  }
  for(const id of Object.values(monitorGroups).flat()){
    const {purpose,find,action}=groupText[id];
    for(const part of [purpose,find,action])assert.ok(part.length===3&&part.every(p=>p.trim().length>8),id);
  }
});

test('monitor rules prevent thresholds contradicting their escalation order',()=>{
  assert.deepEqual(monitorRules(monitorDefaults),monitorDefaults);
  assert.equal(monitorRules({...monitorDefaults,slowSeconds:180}),undefined);
  assert.equal(monitorRules({...monitorDefaults,staffWarningPercent:101}),undefined);
  assert.equal(monitorRules({...monitorDefaults,failureWarningPercent:20}),undefined);
  assert.equal(monitorRules({...monitorDefaults,windowMinutes:0.5}),undefined);
});

test('monitor is private and record links encode the conversation identity',()=>{
  assert.equal(isPrivatePath('/monitor'),true);
  assert.equal(resolveMetadata('/monitor','zh').indexable,false);
  const link=new URL(monitorThreadUrl('whatsapp','id?new=1','zh'),'https://example.invalid');
  assert.equal(link.pathname,'/inbox');
  assert.equal(link.searchParams.get('thread'),'whatsapp/id?new=1');
  assert.equal(link.searchParams.has('new'),false);
});

test('date shortcuts count today in WIB, including across the UTC date boundary',()=>{
  const now=Date.parse('2026-12-11T23:30:00Z');
  assert.deepEqual(monitorPresetRange(1,now),{from:'2026-12-12',to:'2026-12-12'});
  assert.deepEqual(monitorPresetRange(7,now),{from:'2026-12-06',to:'2026-12-12'});
  assert.deepEqual(monitorPresetRange(14,now),{from:'2026-11-29',to:'2026-12-12'});
  assert.deepEqual(monitorPresetRange(30,now),{from:'2026-11-13',to:'2026-12-12'});
});

test('custom dates are inclusive and reject incomplete, reversed, future and oversized ranges',()=>{
  const today='2026-12-12';
  assert.equal(monitorDateRangeIssue({from:'2026-11-12',to:today},today),undefined);
  assert.equal(monitorDateRangeIssue({from:'2026-11-11',to:today},today),'too_long');
  assert.equal(monitorDateRangeIssue({from:'2026-12-08',to:'2026-12-07'},today),'reversed');
  assert.equal(monitorDateRangeIssue({from:today,to:'2026-12-13'},today),'future');
  assert.equal(monitorDateRangeIssue({from:'2026-02-30',to:today},today),'missing');
});
