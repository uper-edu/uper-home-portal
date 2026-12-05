// Fixture browser timezone is explicit; cross-zone conversion is tested in crmViewerTime.
process.env.TZ='Asia/Jakarta';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {CampaignList,CampaignSidebarRow} from '../src/components/crm/CampaignList.tsx';
import {campaignDateRange,campaignEntrySummary,campaignCollectionLabel,campaignLocation,campaignDeliveryLabel,campaignTimeRange,campaignScheduleRange} from '../src/utils/campaignPresentation.ts';
const campaign:any={id:'legacy',code:'cl-original',name:'TEST Original Name',nameEn:'Do not substitute',status:'active',type:'campus_seminar',locationType:'hybrid',startDate:'2026-11-10',endDate:'2026-11-11',city:'Jakarta',stats:{leadsCount:4,assessedCount:2,enrolledCount:0,confirmedAttendanceCount:3},promotionLinks:[{id:'p1'},{id:'p2'}]};
const render=(campaigns:any[],props:any={})=>renderToStaticMarkup(React.createElement(CampaignList,{campaigns,lang:'en',onOpen:()=>{},...props}));

test('date summaries handle same-day, month/year boundaries and date-only timezones without hiding end dates',()=>{
 assert.equal(campaignDateRange(campaign),'10–11 Nov 2026');
 assert.equal(campaignDateRange({startDate:'2026-11-10',endDate:'2026-11-10'}),'10 Nov 2026');
 assert.equal(campaignDateRange({startDate:'2026-11-30',endDate:'2026-12-02'}),'30 Nov–2 Dec 2026');
 assert.equal(campaignDateRange({startDate:'2026-12-30',endDate:'2027-01-02'}),'30 Dec 2026–2 Jan 2027');
 assert.equal(campaignDateRange({endDate:'2026-11-11'}),'Ends 11 Nov 2026');assert.equal(campaignDateRange({}),'');
 assert.equal(campaignDateRange({startDate:'2026-02-30'}),'Recorded dates need review');
 assert.equal(campaignDateRange({startDate:'2026-11-11',endDate:'2026-11-10'}),'Recorded dates need review');
 assert.match(campaignTimeRange({...campaign,startTime:'10:00',endTime:'16:00'}),/^Start 10:00 · End 16:00$/);
});
test('card schedule attaches times to dates in one row without inventing missing endpoints or daily hours',()=>{
 const c={...campaign,startTime:'10:00',endTime:'16:00'};
 assert.equal(campaignScheduleRange(c),'10 Nov 10:00 → 11 Nov 16:00, 2026');
 assert.equal(campaignScheduleRange({...c,endDate:c.startDate}),'10 Nov 2026, 10:00–16:00');
 assert.equal(campaignScheduleRange({startDate:'2026-11-10',startTime:'10:00'}),'Starts 10 Nov 2026, 10:00');
 assert.equal(campaignScheduleRange({endDate:'2026-11-11',endTime:'16:00'}),'Ends 11 Nov 2026, 16:00');
 assert.equal(campaignScheduleRange({...c,startDate:'2026-12-31',endDate:'2027-01-01'}),'31 Dec 2026, 10:00 → 1 Jan 2027, 16:00');
 assert.equal(campaignScheduleRange(campaign),'10–11 Nov 2026');assert.equal(campaignScheduleRange({}),'');
 assert.equal(campaignScheduleRange({...c,startTime:''}),'10 Nov 2026 · Time not recorded → 11 Nov 2026, 16:00');
 assert.equal(campaignScheduleRange({startTime:'10:00'}),'Starts Date not recorded, 10:00');
 assert.equal(campaignScheduleRange({...c,startDate:'2026-02-30'}),'Recorded schedule needs review');
 assert.equal(campaignScheduleRange({...c,endDate:c.startDate,endTime:'09:59'}),'Recorded schedule needs review');
 const html=render([c]);assert.equal((html.match(/class="campaign-catalogue-schedule"/g)||[]).length,1);
 assert.match(html,/10 Nov 10:00 → 11 Nov 16:00, 2026/);assert.doesNotMatch(html,/Start 10:00 · End 16:00/);
});
test('shared table retains original campaign facts and independent customer units',()=>{
 const before=JSON.stringify(campaign),html=render([campaign]);for(const value of ['Open campaign: TEST Original Name','Campus Seminar','Hybrid','cl-original','2 promotion links','Registered customers','Assessed customers','Enrollment recorded'])assert(html.includes(value),value);for(const n of [4,2,0])assert(html.includes('class="crm-list-number">'+n));assert(!html.includes('Do not substitute'));assert(!html.includes('Planned budget'));assert.equal(JSON.stringify(campaign),before);assert(html.includes('<table'));assert(!html.includes('<article'));
});
test('new, retained and saved link configurations use appropriate actions and preserve reader restrictions',()=>{
 const fresh={...campaign,promotionModel:'multiple',promotionLinks:[]},legacy={...campaign,promotionLinks:[]};assert.equal(campaignEntrySummary(fresh as any).kind,'empty');assert.equal(campaignEntrySummary(legacy).kind,'legacy');assert(render([fresh],{onEdit:()=>{}}).includes('>Add promotion link<'));assert(render([fresh]).includes('>View link setup<'));assert(!render([fresh]).includes('>Edit information<'));assert(render([legacy]).includes('Legacy campaign link retained'));assert(render([campaign]).includes('>Manage links<'));
});
test('system buckets and preset entries cannot display destructive campaign actions',()=>{
 const organic={...campaign,id:'organic',code:'organic'},html=render([organic],{onEdit:()=>{},onDelete:()=>{}});assert(html.includes('Non-campaign source'));assert(html.includes('View customers'));for(const text of ['Manage links','Delete campaign','Edit information','Add promotion link'])assert(!html.includes(text));const preset=render([{...campaign,id:'social-bio',code:'social-bio'}],{onEdit:()=>{},onDelete:()=>{}});assert(!preset.includes('Delete campaign'));assert(!preset.includes('Edit information'));assert(preset.includes('Manage links'));
});
test('source review has an independent action and unavailable counts are never invented',()=>{
 const props={reviewCounts:{available:true,counts:{legacy:2}},onReview:()=>{}},html=render([campaign],props);assert(html.includes('data-campaign-review="legacy"'));assert(!render([campaign],{...props,reviewCounts:{available:false,counts:{legacy:2}}}).includes('data-campaign-review='));
});
test('organizer and safe attendance address remain explicit facts, never whole-row navigation',()=>{
 const c={...campaign,organizer:'TEST original organiser',onlineLink:'https://meeting.example.invalid/room'},html=render([c]);assert(html.includes('TEST original organiser'));assert(html.includes('href="https://meeting.example.invalid/room" target="_blank" rel="noopener noreferrer"'));assert(html.includes('data-campaign-row="legacy"'));for(const onlineLink of ['',undefined,'javascript:alert(1)'])assert(!render([{...c,onlineLink}]).includes('>Online attendance link<'));
});
