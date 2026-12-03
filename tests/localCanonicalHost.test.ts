import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type {Request,Response,NextFunction} from 'express';
import {mountLocalCanonicalHost} from '../server/localCanonicalHost.ts';

const dev={environment:'dev',port:3000,localDevelopment:true};
function run(url:string,options:{method?:string;host?:string;accept?:string;remote?:string;runtime?:typeof dev;forwardedHost?:string}={}){
  let handler:((q:Request,r:Response,next:NextFunction)=>void)|undefined;
  mountLocalCanonicalHost({use(fn:typeof handler){handler=fn;}} as unknown as express.Express,options.runtime??dev);
  const headers:Record<string,string>={host:options.host??'127.0.0.1:3000',accept:options.accept??'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'};
  if(options.forwardedHost)headers['x-forwarded-host']=options.forwardedHost;
  const request=Object.assign(Object.create(express.request),{method:options.method??'GET',url,originalUrl:url,headers,socket:{remoteAddress:options.remote??'127.0.0.1'}});
  const result:{mounted:boolean;next:boolean;status?:number;location?:string;cache?:string}={mounted:!!handler,next:false};
  const response={set(name:string,value:string){assert.equal(name,'Cache-Control');result.cache=value;},redirect(status:number,location:string){result.status=status;result.location=location;}};
  handler?.(request,response as unknown as Response,()=>{result.next=true;});return result;
}

test('local page navigation keeps the exact route and query at the fixed localhost origin',()=>{
  for(const url of ['/','/system?tab=credentials&credentialTopic=meta','/enrollment/mine?lang=zh&order=fictional','/chat?lang=id&utm_source=instagram&x=a%2Bb&x=%E4%B8%AD%E6%96%87','/enrollment?next=https%3A%2F%2Fexample.invalid%2F&empty=&x=1&x=2']){
    const result=run(url);assert.equal(result.status,302);assert.equal(result.location,'http://localhost:3000'+url);assert.equal(result.cache,'no-store');assert.equal(result.next,false);
  }
  assert.equal(run('/enrollment?lang=zh',{method:'HEAD'}).status,302);
});

test('API requests, mutations and non-HTML resources retain their original behavior',()=>{
  for(const method of ['POST','PUT','PATCH','DELETE','OPTIONS'])assert.equal(run('/enrollment',{method}).next,true);
  for(const url of ['/api','/api/version','/api/enrollment/orders?lang=zh','/API/version'])assert.equal(run(url).next,true);
  for(const accept of ['application/json','*/*','image/avif,image/webp','text/html;q=0,application/json'])assert.equal(run('/enrollment',{accept}).next,true);
});

test('only local dev on port 3000 installs canonical navigation',()=>{
  for(const runtime of [{...dev,environment:'test'},{...dev,environment:'prod'},{...dev,environment:'unknown'},{...dev,port:4000},{...dev,localDevelopment:false}])assert.equal(run('/',{runtime}).mounted,false);
});

test('localhost never loops and forwarded or foreign host headers cannot choose a destination',()=>{
  for(const host of ['localhost:3000','127.0.0.1:4000','example.invalid:3000','127.0.0.1:3000.example.invalid'])assert.equal(run('/',{host,forwardedHost:'127.0.0.1:3000'}).next,true);
  assert.equal(run('/',{remote:'192.0.2.1'}).next,true);
  const result=run('//example.invalid/path?x=1');assert.equal(new URL(result.location!).host,'localhost:3000');
  assert.equal(run('/path\r\nX-Header: invalid').next,true);
});
