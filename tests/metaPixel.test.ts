import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createMetaPixel,metaPublicLocation,type Pixel} from '../src/services/metaPixel.ts';
const config={enabled:true,pixelEnabled:true,mode:'test_events',datasetId:'123456789',policyVersion:'2026-12-03',choice:'accepted'};
function fixture(){
  let pixel:Pixel|undefined,sequence=0;const scripts:string[]=[],calls:unknown[][]=[];
  const runtime=createMetaPixel({get:()=>pixel,set:p=>{pixel=p;p.callMethod=(...args)=>calls.push(args);},appendScript:(url,ready)=>{scripts.push(url);ready();},eventId:()=>String(++sequence)});
  return {runtime,scripts,calls};
}
function sharingFixture(eventId:()=>string=randomUUID){
  let pixel:Pixel|undefined,loaded=()=>{};const calls:unknown[][]=[],shared:unknown[]=[];
  const runtime=createMetaPixel({get:()=>pixel,set:p=>{pixel=p;},eventId,appendScript:(_url,ready)=>{loaded=ready;},share:view=>{shared.push(view);}});
  return {runtime,calls,shared,loadSdk(){pixel!.callMethod=(...args)=>calls.push(args);loaded();}};
}
test('automatic Pixel ignores retired choices and switches but still requires a valid target',()=>{
 for(const choice of ['unknown','rejected','revoked']){const f=fixture();f.runtime.track({...config,choice,enabled:false,pixelEnabled:false},'/enrollment','',true);assert.equal(f.scripts.length,1);assert.equal(f.calls.filter(c=>c[2]==='PageView').length,1);}
 for(const datasetId of ['', 'invalid']){const f=fixture();f.runtime.track({...config,datasetId},'/chat','',false);assert.equal(f.scripts.length,0);}
});

test('private pages stop Pixel independently of the removed user controls',()=>{const f=fixture();f.runtime.track(config,'/chat','',false);f.runtime.track(config,'/enrollment/payment','?order=private',false);assert.deepEqual(f.calls.at(-1),['consent','revoke']);assert.equal(f.calls.filter(c=>c[2]==='PageView').length,1);});

test('only public pages emit PageView; private identifiers and admin routes stay excluded',()=>{
  for(const path of ['/crm','/system','/cms','/chat/session','/enrollment/mine','/enrollment/payment','/enrollment/assist','/enrollment/recover'])assert.equal(metaPublicLocation(path,''),false,path);
  assert.equal(metaPublicLocation('/enrollment','?order=private'),false);assert.equal(metaPublicLocation('/chat','?token=private'),false);
  for(const key of ['session','message','assessment','consult_ref'])assert.equal(metaPublicLocation('/chat','?'+key+'=private'),false);
  const f=fixture();f.runtime.track(config,'/enrollment','?lang=en',false);assert.equal(f.scripts.length,1);
  assert.ok(f.calls.some(call=>call[0]==='set'&&call[1]==='autoConfig'&&call[2]===false));
  assert.equal(f.calls.filter(call=>call[2]==='PageView').length,1);
  f.runtime.track(config,'/enrollment','?lang=en',false);assert.equal(f.calls.filter(call=>call[2]==='PageView').length,1);
  f.runtime.track(config,'/enrollment/mine','?order=private',false);assert.deepEqual(f.calls.at(-1),['consent','revoke']);
});
test('course views use the course ID and separate class metadata; Purchase and Lead are never browser-emitted',()=>{
  const f=fixture();f.runtime.track(config,'/enrollment/class-123','?lang=id',false);
  assert.equal(f.calls.filter(call=>call[2]==='ViewContent').length,0);
  f.runtime.track(config,'/enrollment/class-123','?lang=id',false,{courseId:'course-1',templateId:'template-1',classId:'class-123',level:'HSK 1',format:'small',teacherOrigin:'china'});
  assert.equal(f.calls.filter(call=>call[2]==='ViewContent').length,1);
  assert.deepEqual(f.calls.find(call=>call[2]==='ViewContent')?.[3],{content_ids:['course-1'],content_type:'product',course_id:'course-1',template_id:'template-1',class_id:'class-123',hsk_level:'HSK 1',class_format:'small',teacher_origin:'china'});
  assert.ok(!f.calls.some(call=>call[2]==='Lead'||call[2]==='Purchase'||call[2]==='InitiateCheckout'));
  f.runtime.track(config,'/chat','',true);assert.equal(f.calls.filter(c=>c[2]==='PageView').length,2);
});
test('stale selections and missing course IDs cannot emit a misleading content identity',()=>{
  const f=fixture();
  f.runtime.track(config,'/enrollment/class-123','',false,{classId:'class-123'});
  f.runtime.track(config,'/enrollment/class-123','',false,{classId:'old-class',courseId:'old-course'});
  assert.equal(f.calls.filter(call=>call[2]==='ViewContent').length,0);
});
test('configuration refresh does not duplicate a view and target changes require a fresh page',()=>{
  const f=fixture();f.runtime.track(config,'/chat','',false);f.runtime.track({...config},'/chat','',false);assert.equal(f.scripts.length,1);assert.equal(f.calls.filter(call=>call[2]==='PageView').length,1);
  f.runtime.track({...config,datasetId:'987654321'},'/chat','',false);assert.equal(f.scripts.length,1);assert.deepEqual(f.calls.at(-1),['consent','revoke']);
});
test('SDK automatic history tracking is disabled before loading, so private navigation emits no PageView',()=>{
  let pixel:Pixel|undefined,automaticHistoryView:(()=>void)|undefined;
  const calls:unknown[][]=[];
  const runtime=createMetaPixel({get:()=>pixel,set:value=>{pixel=value;value.callMethod=(...args)=>calls.push(args);},eventId:()=> 'explicit-view',appendScript:(_url,ready)=>{
    assert.equal(pixel?.disablePushState,true);
    // This is the public SDK's independent history hook, not the application's track call.
    if(!pixel?.disablePushState)automaticHistoryView=()=>calls.push(['automatic','PageView']);
    ready();
  }});
  runtime.track(config,'/enrollment','',false);
  runtime.track(config,'/enrollment/class-123','?apply=1',false);
  automaticHistoryView?.();
  assert.equal(calls.filter(call=>call[2]==='PageView').length,1);
  assert.equal(calls.some(call=>call[0]==='automatic'),false);
  assert.deepEqual(calls.at(-1),['consent','revoke']);
});
test('slow SDK load discards old visits after private navigation and checks the actual current URL',()=>{
  for(const reactObserved of [true,false]){
    let pixel:Pixel|undefined,loaded!:()=>void,location={path:'/chat',search:''};const calls:unknown[][]=[];
    const runtime=createMetaPixel({get:()=>pixel,set:value=>{pixel=value;},eventId:()=> 'never-private',location:()=>location,appendScript:(_url,ready)=>{loaded=ready;}});
    runtime.track(config,'/chat','',false);
    assert.equal(pixel?.queue?.some((entry:any)=>entry[0]==='trackSingle'),false);
    location={path:'/enrollment/payment',search:'?order=private'};
    if(reactObserved)runtime.track(config,location.path,location.search,false);
    pixel!.callMethod=(...args)=>calls.push(args);loaded();
    assert.equal(calls.some(call=>call[0]==='trackSingle'),false);
  }
});

test('every Pixel view is shared once under the exact event ID sent to Meta',()=>{
  const f=sharingFixture();
  f.runtime.track(config,'/enrollment','?lang=zh',false);
  assert.equal(f.shared.length,0);
  f.loadSdk();
  const page=f.calls.find(call=>call[0]==='trackSingle'&&call[2]==='PageView')!;
  assert.equal(f.shared.length,1);
  assert.deepEqual(f.shared[0],{eventId:page[4].eventID,event:'PageView',path:'/enrollment'});
  assert.match(page[4].eventID,/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
  f.runtime.track(config,'/enrollment/class-123','?lang=zh',false,{courseId:'course-1',templateId:'template-1',classId:'class-123'});
  const content=f.calls.find(call=>call[2]==='ViewContent')!;
  const views=f.calls.filter(call=>call[2]==='PageView');
  assert.equal(views.length,2);
  assert.equal(f.shared.length,3);
  assert.deepEqual(f.shared[1],{eventId:views[1][4].eventID,event:'PageView',path:'/enrollment/class-123'});
  assert.deepEqual(f.shared[2],{eventId:content[4].eventID,event:'ViewContent',path:'/enrollment/class-123',classId:'class-123'});
  assert.equal(new Set([page[4].eventID,views[1][4].eventID,content[4].eventID]).size,3);
  f.runtime.track(config,'/enrollment/class-123','?lang=zh',false,{courseId:'course-1',templateId:'template-1',classId:'class-123'});
  f.runtime.track({...config},'/enrollment/class-123','?lang=zh',false,{courseId:'course-1',templateId:'template-1',classId:'class-123'});
  assert.equal(f.shared.length,3);
  f.runtime.track(config,'/enrollment/class-123','?apply=1',false);
  f.runtime.track(config,'/enrollment/mine','',false);
  assert.equal(f.shared.length,3);
  f.runtime.track(config,'/chat','',false);
  assert.equal(f.shared.length,4);
  assert.deepEqual(f.shared[3],{eventId:f.calls.filter(call=>call[2]==='PageView').at(-1)![4].eventID,event:'PageView',path:'/chat'});
});
test('a non-UUID event ID still fires Pixel and is never shared as a server copy',()=>{
  for(const eventId of ['explicit-view','4F9A2F36-3F8B-4C4A-9D0E-8B1F5C2A7E11']){
    const f=sharingFixture(()=>eventId);
    f.runtime.track(config,'/enrollment/class-123','',false);
    f.loadSdk();
    f.runtime.track(config,'/enrollment/class-123','',false,{courseId:'course-1',classId:'class-123'});
    assert.equal(f.calls.filter(call=>call[2]==='PageView').length,1);
    assert.equal(f.calls.filter(call=>call[2]==='ViewContent').length,1);
    assert.equal(f.shared.length,0);
  }
});
test('a missing share host leaves Pixel tracking unchanged',()=>{
  const f=fixture();f.runtime.track(config,'/chat','',false);
  assert.equal(f.calls.filter(call=>call[2]==='PageView').length,1);
  assert.equal(f.calls.filter(call=>call[2]==='PageView')[0][4].eventID,'1');
});
