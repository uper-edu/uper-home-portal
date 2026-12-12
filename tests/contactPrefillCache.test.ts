import test,{before,after} from 'node:test';import assert from 'node:assert/strict';
import {selectVisitorScope} from '../src/services/visitorScope.ts';
import {readVisitorContact} from '../src/services/visitorContact.ts';
import {applyOwnedContactPrefill} from '../src/services/contactPrefill.ts';
import {rememberVisitorContact} from '../src/services/rememberVisitorContact.ts';
const values=new Map<string,string>(),oldWindow=globalThis.window;
before(()=>{(globalThis as any).window={localStorage:{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v),removeItem:(k:string)=>values.delete(k)},dispatchEvent:()=>true};selectVisitorScope('visitor-A');});
after(()=>{(globalThis as any).window=oldWindow;selectVisitorScope('');});
test('phone-only explicit forms can be remembered; own snapshots support clear, stale response protection and scope isolation',()=>{
 rememberVisitorContact('visitor-A',{whatsapp:'+6281234567890'});assert.equal(readVisitorContact('visitor-A')?.whatsapp,'+6281234567890');
 const p=(n:number,contact:any)=>({version:'contact-prefill-v1',available:true,observedAt:n,revision:'revision'+n,contact});
 applyOwnedContactPrefill('visitor-A',p(20,{email:'lina@example.invalid',forAnother:true}));assert.equal(readVisitorContact('visitor-A')?.forAnother,true);
 applyOwnedContactPrefill('visitor-A',p(10,{email:'old@example.invalid'}));assert.equal(readVisitorContact('visitor-A')?.email,'lina@example.invalid');
 applyOwnedContactPrefill('visitor-A',p(30,{}));assert.equal(readVisitorContact('visitor-A')?.email,undefined);
 selectVisitorScope('visitor-B');applyOwnedContactPrefill('visitor-A',p(40,{email:'private@example.invalid'}));assert.equal(readVisitorContact('visitor-B'),undefined);
});
