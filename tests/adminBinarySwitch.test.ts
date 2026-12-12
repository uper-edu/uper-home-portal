import test from 'node:test';import assert from 'node:assert/strict';import {renderToStaticMarkup} from 'react-dom/server';
import {AdminBinarySwitch} from '../src/components/admin/AdminBinarySwitch';
import {receptionModeControl,receptionModeAction} from '../src/utils/receptionMode';
const common={label:'回复模式',offLabel:'AI',onLabel:'人工'};
test('two-ended mode exposes the actual selection and keeps one Tab stop',()=>{
 for(const checked of [false,true,null]){const control=AdminBinarySwitch({...common,checked,onChange:()=>{}}),html=renderToStaticMarkup(control);assert.match(html,/role="radiogroup"/);assert.equal((html.match(/role="radio"/g)||[]).length,2);assert.equal((html.match(/tabindex="0"/g)||[]).length,1);assert.equal((html.match(/aria-checked="true"/g)||[]).length,checked===null?0:1);assert.doesNotMatch(html,/combobox|listbox/);}
});
test('choosing an end and directional keys request that mode; selecting current mode is a no-op',()=>{
 const changes:boolean[]=[];const control=AdminBinarySwitch({...common,checked:false,onChange:value=>changes.push(value)}),[ai,human]=control.props.children;ai.props.onClick();human.props.onClick();let prevented=0;ai.props.onKeyDown({key:'ArrowRight',preventDefault:()=>prevented++,currentTarget:{parentElement:null}});assert.deepEqual(changes,[true,true]);assert.equal(prevented,1);
});
test('permission or in-flight guard prevents pointer and keyboard changes',()=>{
 for(const guard of [{disabled:true},{busy:true}]){const changes:boolean[]=[];const control=AdminBinarySwitch({...common,checked:true,...guard,onChange:value=>changes.push(value)});for(const option of control.props.children){assert.equal(option.props.disabled,!!guard.disabled);assert.equal(option.props['aria-disabled'],true);option.props.onClick();option.props.onKeyDown({key:'ArrowLeft',preventDefault:()=>{},currentTarget:{parentElement:null}});}assert.deepEqual(changes,[]);}
});
const automatic={mode:'auto',ownerId:null,canReply:true,service:{state:'automatic',canGenerate:true}};
test('AI selects AI; awaiting a person selects neither and routes both choices to existing actions',()=>{
 assert.equal(receptionModeControl(automatic,'me').value,false);const waiting={...automatic,service:{state:'waiting_human',canGenerate:false,canResume:true}};
 assert.equal(receptionModeControl(waiting,'me').value,null);assert.equal(receptionModeAction(waiting,'me',true,true,false),'claim');assert.equal(receptionModeAction(waiting,'me',false,true,false),'resume');
});
test('own manual service retains finish protection; colleague and restricted states cannot be taken over',()=>{
 const mine={...automatic,mode:'manual',ownerId:'me',service:{state:'manual',canGenerate:false}};assert.equal(receptionModeControl(mine,'me').value,true);assert.equal(receptionModeAction(mine,'me',false,true,false),'confirm');assert.equal(receptionModeAction(mine,'me',false,true,true),'finish');assert.equal(receptionModeAction(mine,'me',false,false,true),'mode');
 for(const row of [{...mine,ownerId:'other'},{...automatic,canReply:false},{...automatic,automation:{paused:{kind:'contact_stopped'}}},{...automatic,automation:{paused:{kind:'delivery_unknown'}}}]){assert.equal(receptionModeControl(row,'me').disabled,true);assert.equal(receptionModeAction(row,'me',true,false,true),undefined);assert.equal(receptionModeAction(row,'me',false,false,true),undefined);}
});
