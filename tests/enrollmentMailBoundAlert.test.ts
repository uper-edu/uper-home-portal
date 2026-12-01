import assert from 'node:assert/strict';
import test from 'node:test';

test('mail held for a full fixed sender logs one business alert and a resume record',async t=>{
  await import('./helpers/mockPortalDatabase.mjs');
  const [{dispatchEnrollmentMail},{operationContext},{mailAccountDefaults},{default:nodemailer}]=await Promise.all([
    import('../server/portal/enrollmentMail.ts'),import('../server/portal/operationContext.ts'),
    import('../src/utils/enrollmentMailConfig.ts'),import('nodemailer'),
  ]);
  const learner='learner+bound@example.invalid';
  const sent:string[]=[];
  t.mock.method(nodemailer,'createTransport',()=>({
    sendMail:async ({to,from}:{to:string;from:{address:string}})=>{sent.push(from.address+'>'+to);return {accepted:[to]};},
  }));
  const lines:string[]=[];
  t.mock.method(console,'error',(text:string)=>{lines.push(text);});
  t.mock.method(console,'log',(text:string)=>{lines.push(text);});
  const delivery={mode:'smtp',generation:'current'};
  const base={...mailAccountDefaults,host:'smtp.gmail.com',port:587,secret:'PORTAL_ENROLLMENT_SMTP_TEST_GMAIL',daily:20};
  const bound={...base,address:'bound-sender@example.invalid'},spare={...base,address:'spare-sender@example.invalid'};
  const config={delivery,accounts:[bound,spare],sticky:true,selectedPool:'fixture',pools:[
    {id:'fixture',name:'Fixture',enabled:true,members:[bound.address,spare.address],transport:'smtp',dailyLimit:null,dailyRecipientLimit:null,strategy:'balanced'},
  ]};
  const mail={subject:'Fixture',text:'Fixture',html:'<p>Fixture</p>',language:'en'};
  const env={PORTAL_ENV:'dev',PORTAL_PUBLIC_ORIGIN:'https://example.invalid',PORTAL_ENROLLMENT_MAIL_TRANSPORT:'smtp',
    TRIAL_DATASET:'local-crm',PORTAL_LOCAL_CUTOVER:'true',PORTAL_DEPLOYMENT:'',
    MYSQL_TRIAL_SOCKET:'/private/tmp/uper-crm-mysql-local3000.sock',PORTAL_ENROLLMENT_SMTP_TEST_GMAIL:'fixture-only'};
  const original=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]));
  Object.assign(process.env,env);
  try{
    let boundDaily=20;
    const client={transactionIsolation:'READ COMMITTED',query:async(sql:string)=>{
      if(sql.includes('SELECT revision,config'))return {rows:[{revision:1,config}]};
      if(sql.includes('AS now_ms'))return {rows:[{now_ms:Date.now()}]};
      if(sql.includes('FROM enrollment_mail_bindings'))return {rows:[{account:bound.address}]};
      if(sql.includes('GROUP BY account')&&sql.includes('AS daily'))
        return {rows:[{account:bound.address,daily:boundDaily,external:0,monthly:boundDaily,recipients:1,seen:1}]};
      if(sql.startsWith('SELECT COUNT(*) AS total'))return {rows:[{total:0}]};
      return {rows:[]};
    }};
    const event='email:payment_confirmed:order-bound:';
    const waiting=await operationContext.run(client,async()=>[
      await dispatchEnrollmentMail(event,learner,mail),
      await dispatchEnrollmentMail(event,learner,mail),
    ]);
    for(const result of waiting)assert.deepEqual(result,{state:'waiting',account:bound.address,reason:'bound_account'});
    const alerts=lines.map(line=>JSON.parse(line)).filter(record=>record.event==='enrollment.mail.bound_account_waiting');
    assert.equal(alerts.length,1,'repeated polls of the same mail must not repeat the alert');
    assert.equal(alerts[0].level,'warn');
    assert.equal(alerts[0].cause,'daily_quota');
    assert.equal(alerts[0].account,bound.address);
    assert.equal(alerts[0].eventKey,event);
    assert.deepEqual(alerts[0].limits,{daily:20,external:200,monthly:null});
    assert.equal(alerts[0].used.daily,20);
    assert.ok(!lines.some(line=>line.includes(learner)),'recipient address must not reach the console');
    assert.deepEqual(sent,[],'a full fixed sender must not fall back to another account');

    boundDaily=0;
    const resumed=await operationContext.run(client,()=>dispatchEnrollmentMail(event,learner,mail));
    assert.equal(resumed.state,'accepted');
    assert.deepEqual(sent,[bound.address+'>'+learner]);
    const records=lines.map(line=>JSON.parse(line)).filter(record=>record.event==='enrollment.mail.bound_account_resumed');
    assert.equal(records.length,1);
    assert.equal(records[0].state,'accepted');
    assert.equal(records[0].lastCause,'daily_quota');
  } finally {
    for(const [key,value] of Object.entries(original)) {
      if(value===undefined)delete process.env[key];
      else process.env[key]=value;
    }
  }
});
