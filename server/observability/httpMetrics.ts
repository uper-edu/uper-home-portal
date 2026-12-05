/**
 * HTTP server request duration (OpenTelemetry semantic convention `http.server.request.duration`),
 * exported as `http_server_request_duration_seconds`. Rate, errors and latency (RED) all come from
 * this one histogram.
 *
 * Only the matched Express route template becomes `http.route`; raw paths, ids and query strings
 * never become labels. Requests that match no route (static files, 404) carry no route label.
 */
import type {Express,Request,Response} from 'express';
import type {Histogram} from '@opentelemetry/api';
import {performance} from 'node:perf_hooks';
import {onMeter} from './telemetry.ts';

/** Semantic-convention default buckets for HTTP durations, in seconds. */
export const httpDurationBuckets=[0.005,0.01,0.025,0.05,0.075,0.1,0.25,0.5,0.75,1,2.5,5,7.5,10];
const knownMethods=new Set(['GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS']);

let duration:Histogram|undefined;
onMeter(meter=>{
  duration=meter.createHistogram('http.server.request.duration',{
    description:'Duration of HTTP server requests',unit:'s',advice:{explicitBucketBoundaries:httpDurationBuckets},
  });
});

/** The route template Express matched, including the mount path; undefined when nothing matched. */
export function httpRoute(request:Pick<Request,'baseUrl'|'route'>){
  const path=request.route?.path;
  if(typeof path!=='string')return undefined;
  return (request.baseUrl||'')+path;
}

export function requestAttributes(request:Pick<Request,'method'|'baseUrl'|'route'>,statusCode:number){
  const method=knownMethods.has(request.method)?request.method:'_OTHER';
  const route=httpRoute(request);
  return {'http.request.method':method,'http.response.status_code':statusCode,...(route?{'http.route':route}:{})};
}

/** Mount before the routes; the measurement is taken when the response finishes or the client leaves. */
export function mountHttpMetrics(app:Express){
  app.use((request:Request,response:Response,next)=>{
    const started=performance.now();
    let recorded=false;
    const record=()=>{
      if(recorded)return;
      recorded=true;
      duration?.record((performance.now()-started)/1000,requestAttributes(request,response.statusCode));
    };
    response.once('finish',record);
    response.once('close',record);
    next();
  });
}
