import test from 'node:test';
import assert from 'node:assert/strict';
import {createMetaPixel,metaPublicLocation,type Pixel} from '../src/services/metaPixel.ts';
const config={enabled:true,pixelEnabled:true,mode:'test_events',datasetId:'123456789',policyVersion:'2026-12-03',choice:'accepted'};
function fixture(){
  let pixel:Pixel|undefined,sequence=0;const scripts:string[]=[],calls:unknown[][]=[];
  const runtime=createMetaPixel({get:()=>pixel,set:p=>{pixel=p;p.callMethod=(...args)=>calls.push(args);},appendScript:(url,ready)=>{scripts.push(url);ready();},eventId:()=>String(++sequence)});
  return {runtime,scripts,calls};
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
