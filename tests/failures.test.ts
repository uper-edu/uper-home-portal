import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import type {Express} from 'express';
import {reportHttpFailure} from '../server/failures.ts';
import {mountRequestTracing} from '../server/requestTracing.ts';
import {sendWhatsApp} from '../server/portal/whatsappDelivery.ts';
import {transaction} from '../cloud/mysql/database.mjs';

test('concurrent 5xx preserve sanitized causes, deduplicate and cover silent responses',async context=>{
  const records:any[]=[];
  context.mock.method(console,'error',(line:string)=>records.push(JSON.parse(line)));
  context.mock.method(console,'log',()=>{});
  let middleware:any;
  mountRequestTracing({use(handler:unknown){middleware=handler;}} as unknown as Express);
  await Promise.all([503,502,403].map(status=>{
    const request={method:'GET',path:'/api/orders/private',route:{path:'/api/orders/:id'},headers:{'x-trace-id':`request_${status}`}};
    const response=Object.assign(new EventEmitter(),{locals:{},setHeader(){},statusCode:status});
    return middleware(request,response,async()=>{
      await Promise.resolve();
      const cause=Object.assign(Error('private\nsecret'),{code:'ER_LOCK_DEADLOCK'});
      const failure=Object.assign(new TypeError('secret',{cause}),{status});
      if(status!==502){reportHttpFailure(failure,'orders');reportHttpFailure(failure,'duplicate');}
      response.emit('finish');response.emit('close');
    });
  }));
  assert.equal(records.length,2);
  const detail=records.find(record=>record.event==='http.error');
  assert.equal(detail.traceId,'request_503');
  assert.equal(detail.route,'/api/orders/:id');
  assert.equal(detail.cause.code,'ER_LOCK_DEADLOCK');
  assert.match(detail.stack,/failures.test.ts:\d+/);
  assert.equal(records.find(record=>record.event==='http.unreported_5xx').traceId,'request_502');
  assert.doesNotMatch(JSON.stringify(records),/private|secret/);
});

test('WhatsApp unknown delivery is logged without a retry or customer data',async context=>{
  const lines:string[]=[];
  context.mock.method(console,'error',(line:string)=>lines.push(line));
  let requests=0;
  const outcome=await sendWhatsApp({mode:'test',testRecipients:['12345678']},{accessToken:'secret'},{waId:'12345678'},{body:'private'},async()=>{
    requests++;throw Object.assign(Error('secret'),{code:'ECONNRESET'});
  });
  assert.equal(requests,1);
  assert.equal(outcome.state,'unknown');
  assert.equal(JSON.parse(lines[0]).code,'ECONNRESET');
  assert.doesNotMatch(lines.join(''),/secret|private|12345678/);
});

test('rollback failure is visible but never replaces the original exception',async context=>{
  const lines:string[]=[];
  context.mock.method(console,'error',(line:string)=>lines.push(line));
  const original=Error('original');
  const connection={async query(){},async beginTransaction(){},async rollback(){throw Error('secret');},release(){}};
  await assert.rejects(transaction({getConnection:async()=>connection},async()=>{throw original;}),error=>error===original);
  assert.equal(JSON.parse(lines[0]).event,'mysql.rollback_failed');
  assert.doesNotMatch(lines[0],/secret/);
});
