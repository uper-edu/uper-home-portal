import test from 'node:test';
import assert from 'node:assert/strict';
import {formatConversationTime} from '../src/utils/receptionMessageTime.ts';
test('conversation times show seconds on both sides of the viewer day boundary',()=>{
 const print=(t:string)=>formatConversationTime(t,Date.parse('2026-12-13T17:30Z'),'Asia/Jakarta');
 assert.equal(print('2026-12-13 17:08:00'),'00:08:00');
 assert.equal(print('2026-12-13T17:08:29.696Z'),'00:08:29');
 assert.equal(print('2026-12-13T16:59:59Z'),'12-13 23:59:59');
 assert.equal(print(''),'—');
});
