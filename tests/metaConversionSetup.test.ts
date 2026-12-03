import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyMetaSettings} from '../src/utils/metaConversions.ts';
import {metaConversionSetup} from '../src/utils/metaConversionSetup.ts';

const saved={...emptyMetaSettings(),datasetId:'1234567890',testEventCode:'TEST_FIXTURE',mode:'test_events' as const};
const verified={source:'managed',context:[saved.datasetId,saved.testEventCode,'dev'],metaCapi:{datasetId:saved.datasetId}};

test('new connections can be prepared with delivery off; simulation needs no token',()=>{
  const blank=emptyMetaSettings();
  assert.equal(metaConversionSetup(blank,blank,null).tokenSetupBlock,'save_target');
  assert.equal(metaConversionSetup(blank,{...blank,enabled:true},null).deliveryBlock,undefined);
  const prepared=metaConversionSetup(saved,saved,{source:'missing',context:verified.context});
  assert.equal(prepared.tokenSetupBlock,undefined);
  assert.equal(prepared.deliveryBlock,'verify_token');
  assert.equal(prepared.targetLocked,false);
});
test('unsaved targets and verification codes cannot send a probe against the old saved connection',()=>{
  const changed=metaConversionSetup(saved,{...saved,datasetId:'9999999999'},verified);
  assert.equal(changed.tokenSetupBlock,'save_connection');assert.equal(changed.deliveryBlock,'save_connection');
  assert.equal(metaConversionSetup(saved,{...saved,testEventCode:'DIFFERENT'},verified).tokenSetupBlock,'save_connection');
  assert.equal(metaConversionSetup({...saved,testEventCode:''},{...saved,testEventCode:''},verified).tokenSetupBlock,'save_test_code');
});
test('real delivery waits for a current matching receipt and rejects missing, revoked or old-target tokens',()=>{
  assert.equal(metaConversionSetup(saved,saved,null).deliveryBlock,'credential_loading');
  for(const credential of [
    {...verified,source:'revoked'}, {...verified,source:'target_changed'}, {...verified,metaCapi:undefined},
    {...verified,context:['9999999999']}, {...verified,metaCapi:{datasetId:'9999999999'}},
  ])assert.equal(metaConversionSetup(saved,saved,credential).deliveryBlock,'verify_token');
  assert.equal(metaConversionSetup(saved,saved,verified).deliveryBlock,undefined);
});
test('an accepted token permits a test-code update without another setup loop; live delivery needs no test code',()=>{
  assert.equal(metaConversionSetup(saved,{...saved,testEventCode:'NEW_CODE'},verified).deliveryBlock,undefined);
  assert.equal(metaConversionSetup(saved,{...saved,testEventCode:''},verified).deliveryBlock,'save_test_code');
  assert.equal(metaConversionSetup(saved,{...saved,mode:'live',testEventCode:''},verified).deliveryBlock,undefined);
});
test('active connections lock their website ID until their switches have been saved off',()=>{
  assert.equal(metaConversionSetup({...saved,pixelEnabled:true},saved,verified).targetLocked,true);
  assert.equal(metaConversionSetup({...saved,enabled:true},saved,verified).targetLocked,true);
  assert.equal(metaConversionSetup(saved,{...saved,pixelEnabled:true},verified).targetLocked,false);
});
