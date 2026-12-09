import test from 'node:test';import assert from 'node:assert/strict';
import {receptionModeAction} from '../src/utils/receptionMode.ts';
test('AI switch finishes a delivered staff handoff even when every selected question is already answered',()=>{
 const row={canReply:true,ownerId:'me',mode:'manual',help:{state:'replied',issues:[]},service:{canGenerate:false}};
 assert.equal(receptionModeAction(row,'me',false,false,true),'finish');
 assert.equal(receptionModeAction(row,'me',false,false,false),'confirm');
 assert.equal(receptionModeAction({...row,help:undefined},'me',false,false,true),'mode');
});
