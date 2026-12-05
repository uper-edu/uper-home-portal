/**
 * OpenTelemetry metrics for the portal, exposed in the Prometheus text format on an internal port.
 *
 * Modules register their instruments with `onMeter`; they are created when telemetry starts with the
 * application, so tests and scripts that never start it keep no-op instruments. Names follow the
 * OpenTelemetry semantic conventions; portal-specific metrics use the `uper.` namespace (see
 * docs/operations/metrics-catalog.md). Configuration is fixed in code by deployment identity: no
 * OTEL_* environment variables are read.
 */
import {metrics,type Meter} from '@opentelemetry/api';
import {PrometheusExporter} from '@opentelemetry/exporter-prometheus';
import {RuntimeNodeInstrumentation} from '@opentelemetry/instrumentation-runtime-node';
import {resourceFromAttributes} from '@opentelemetry/resources';
import {MeterProvider} from '@opentelemetry/sdk-metrics';
import {ATTR_SERVICE_NAME,ATTR_SERVICE_VERSION} from '@opentelemetry/semantic-conventions';
import {log} from '../logger.ts';

/** The exporter's conventional port. Pods are scraped on it inside the cluster; it is in no Service or Ingress. */
export const metricsPort=9464;
export const metricsPath='/metrics';
export const serviceName='uper-home-portal';

type Binder=(meter:Meter)=>void;
const binders:Binder[]=[];
let active:{provider:MeterProvider;exporter:PrometheusExporter;runtime:RuntimeNodeInstrumentation}|undefined;

/** Register instruments; they are created now if telemetry already runs, otherwise when it starts. */
export function onMeter(bind:Binder){
  binders.push(bind);
  if(active)bind(active.provider.getMeter(serviceName));
}

/**
 * Start metrics on the application's own bind address (all interfaces in a container, loopback
 * locally). `serve:false` builds everything without listening, for tests. A busy port is logged and
 * never stops the application.
 */
export async function startTelemetry({host,version,environment,serve=true}:{host:string;version:string;environment:string;serve?:boolean}){
  if(active)return active.exporter;
  const exporter=new PrometheusExporter({host,port:metricsPort,endpoint:metricsPath,preventServerStart:true,withoutScopeInfo:true});
  const provider=new MeterProvider({
    resource:resourceFromAttributes({[ATTR_SERVICE_NAME]:serviceName,[ATTR_SERVICE_VERSION]:version}),
    readers:[exporter],
  });
  metrics.setGlobalMeterProvider(provider);
  // monitoringPrecision is the event-loop sampling resolution and is included in every delay sample,
  // so it must stay at the 10 ms default (a 5 s value reported every delay as ~5 s).
  const runtime=new RuntimeNodeInstrumentation({enabled:false,captureUncaughtException:false});
  runtime.setMeterProvider(provider);
  runtime.enable();
  active={provider,exporter,runtime};
  const meter=provider.getMeter(serviceName);
  meter.createObservableGauge('uper.build.info',{description:'Running build; always 1'})
    .addCallback(result=>result.observe(1,{version,environment}));
  for(const bind of binders)bind(meter);
  if(serve){
    try{
      await exporter.startServer();
      log.info('telemetry.started',{port:metricsPort,path:metricsPath});
    }catch(error){
      log.warn('telemetry.unavailable',{port:metricsPort,error:error as Error});
    }
  }
  return exporter;
}

/** Stop serving and release instruments (application shutdown and tests). */
export async function stopTelemetry(){
  const current=active;
  if(!current)return;
  active=undefined;
  current.runtime.disable();
  metrics.disable();
  await current.provider.shutdown().catch(()=>undefined);
}
