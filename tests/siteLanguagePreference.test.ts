import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveSiteLanguage,readSiteLanguagePreference,saveSiteLanguagePreference} from '../src/utils/siteLanguagePreference';

test('public language precedence is URL, verified promotion, saved choice, then English',()=>{
 for(const saved of ['en','id','zh'] as const){
  assert.equal(resolveSiteLanguage('',saved),saved);
  for(const promotion of ['en','id','zh'] as const){
   assert.equal(resolveSiteLanguage('',saved,promotion),promotion);
   for(const requested of ['en','id','zh'])assert.equal(resolveSiteLanguage('?lang='+requested,saved,promotion),requested);
  }
 }
 assert.equal(resolveSiteLanguage(),'en');
 assert.equal(resolveSiteLanguage('?lang=unknown','bad'),'en');
 assert.equal(resolveSiteLanguage('?lang=unknown','id'),'id');
});

test('saved public choices survive reload and unavailable browser storage fails to English',t=>{
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'window');
 const values=new Map<string,string>();
 const browser={localStorage:{getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>values.set(key,value)}};
 Object.defineProperty(globalThis,'window',{configurable:true,value:browser});
 t.after(()=>{if(descriptor)Object.defineProperty(globalThis,'window',descriptor);else Reflect.deleteProperty(globalThis,'window')});
 for(const language of ['en','id','zh'] as const){saveSiteLanguagePreference(language);assert.equal(readSiteLanguagePreference(),language);assert.equal(resolveSiteLanguage('',readSiteLanguagePreference()),language);}
 saveSiteLanguagePreference('invalid');assert.equal(readSiteLanguagePreference(),'zh');
 browser.localStorage.getItem=()=>{throw Error('blocked')};
 assert.doesNotThrow(()=>saveSiteLanguagePreference('en'));
 assert.equal(resolveSiteLanguage('',readSiteLanguagePreference()),'en');
});
