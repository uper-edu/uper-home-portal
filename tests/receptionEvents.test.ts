import test from 'node:test';
import assert from 'node:assert/strict';
import {publishReceptionChange,subscribeReceptionChanges,trackReceptionStream,closeReceptionStreams} from '../server/portal/receptionEvents.ts';

test('reception invalidations contain only a channel and thread key and fan out to independent viewers',()=>{
  const first:any[]=[],second:any[]=[];
  const a=subscribeReceptionChanges(value=>first.push(value)),b=subscribeReceptionChanges(value=>second.push(value));
  try{publishReceptionChange('web','fixture');assert.deepEqual(first,[{channel:'web',id:'fixture'}]);assert.deepEqual(second,first);}finally{a();b();}
});
test('a disconnected or failing viewer cannot interrupt a committed sender or other viewers',()=>{
  let received=0;const broken=subscribeReceptionChanges(()=>{throw Error('Disconnected');}),healthy=subscribeReceptionChanges(()=>received++);
  broken();publishReceptionChange('whatsapp','fixture');assert.equal(received,1);
  const throwing=subscribeReceptionChanges(()=>{throw Error('Disconnected');});
  try{assert.doesNotThrow(()=>publishReceptionChange('whatsapp','fixture'));assert.equal(received,2);}finally{throwing();healthy();}
});
test('shutdown closes reception streams once and removed streams are not retained',()=>{
  let closed=0;const active={end:()=>closed++},gone={end:()=>{throw Error('Should be removed');}};
  const untrack=trackReceptionStream(gone as any);untrack();trackReceptionStream(active as any);closeReceptionStreams();closeReceptionStreams();assert.equal(closed,1);
});
