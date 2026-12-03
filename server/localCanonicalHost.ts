import type {Express} from 'express';

type LocalRuntime={environment:string;port:number;localDevelopment:boolean};

/** Use one browser origin for the local dev site; never redirect API mutations. */
export function mountLocalCanonicalHost(app:Express,runtime:LocalRuntime){
  if(runtime.environment!=='dev'||runtime.port!==3000||!runtime.localDevelopment)return;
  app.use((request,response,next)=>{
    const loopback=['127.0.0.1','::1','::ffff:127.0.0.1'].includes(request.socket.remoteAddress??'');
    const page=['GET','HEAD'].includes(request.method)&&
      /(?:^|,)\s*text\/html(?:\s*[;,]|$)/i.test(request.get('accept')??'')&&request.accepts('html');
    if(!loopback||!page||request.get('host')!=='127.0.0.1:3000'||
      /^\/api(?:\/|$)/i.test(request.path)||!request.originalUrl.startsWith('/')||/[\r\n]/.test(request.originalUrl)){
      next();return;
    }
    // Keep the raw path/query, including repeated parameters and escaped values.
    // A fixed origin also prevents a path like //example.com from becoming an open redirect.
    response.set('Cache-Control','no-store');
    response.redirect(302,'http://localhost:3000'+request.originalUrl);
  });
}
