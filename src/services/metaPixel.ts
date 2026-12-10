import {metaPublicPath,parseMetaBrowserView,type MetaBrowserView} from '../utils/metaConversions';
import {metaCourseContext,metaCourseData,type MetaCourseContext} from '../utils/metaCourseContext';
export type Pixel=((...args:unknown[])=>void)&{queue?:unknown[];callMethod?:(...args:unknown[])=>void;loaded?:boolean;push?:Pixel;version?:string;disablePushState?:boolean};
export type MetaPixelConfig={enabled:boolean;pixelEnabled?:boolean;mode:string;datasetId:string;policyVersion:string;choice:string};
export function metaPublicLocation(path:string,search:string){
  const params=new URLSearchParams(search);
  return metaPublicPath(path)&&!['order','token','email','proof','request','shared','conversation','thread','session','message','assessment','consult_ref','apply','view','preview'].some(key=>params.has(key));
}
type Host={get:()=>Pixel|undefined;set:(pixel:Pixel)=>void;appendScript:(url:string,ready:()=>void)=>void;eventId:()=>string;location?:()=>{path:string;search:string};share?:(view:MetaBrowserView)=>void};
type View=[MetaPixelConfig|undefined,string,string,boolean,MetaCourseContext?];
/** Explicit events only: no automatic matching, no automatic form/button capture. */
export function createMetaPixel(host:Host){
  let initialized='',lastView='',lastContent='',ready=Boolean(host.get()?.callMethod),pending:View|undefined;
  const stop=()=>{pending=undefined;host.get()?.('consent','revoke');lastView='';lastContent='';};
  const track=(...view:View)=>{
    pending=view;
    const [config,path,search,_blocked,viewedClass]=view,current=host.location?.();
    if(current&&(current.path!==path||!metaPublicLocation(current.path,current.search))||!metaPublicLocation(path,search)||!config||!/^\d{5,32}$/.test(config.datasetId)){
      stop();return;
    }
    if(initialized&&initialized!==config.datasetId){stop();return;}
    const key=path+'?'+new URLSearchParams([...new URLSearchParams(search)].filter(([k])=>['lang','level','period','format'].includes(k))).toString();
    let pixel=host.get();
    if(!pixel){
      const fn:Pixel=function(...args){if(fn.callMethod)fn.callMethod(...args);else fn.queue!.push(args);};
      fn.queue=[];fn.loaded=true;fn.version='2.0';fn.push=fn;pixel=fn;host.set(fn);
    }
    // The real SDK otherwise injects automatic PageViews into history.pushState /
    // replaceState, before React can stop tracking on a private route. autoConfig
    // alone does not disable those requests. Set this before loading the SDK.
    pixel.disablePushState=true;
    pixel('consent','grant');
    if(!initialized){
      pixel('set','autoConfig',false,config.datasetId);pixel('init',config.datasetId);initialized=config.datasetId;
      if(!ready)host.appendScript('https://connect.facebook.net/en_US/fbevents.js',()=>{
        ready=Boolean(host.get()?.callMethod);
        if(pending)track(...pending);
      });
    }
    // Do not queue public visits inside a not-yet-loaded SDK: it would read the
    // later page URL while draining them, potentially after private navigation.
    if(!ready)return;
    const share=(view:MetaBrowserView)=>{const parsed=parseMetaBrowserView(view);if(parsed)host.share?.(parsed);};
    if(key!==lastView){lastView=key;const eventId=host.eventId();pixel('trackSingle',config.datasetId,'PageView',{}, {eventID:eventId});share({eventId,event:'PageView',path});}
    const course=metaCourseContext(viewedClass);
    if(course.classId&&course.courseId&&path==='/enrollment/'+course.classId&&key!==lastContent){
      lastContent=key;const eventId=host.eventId();pixel('trackSingle',config.datasetId,'ViewContent',metaCourseData(course),{eventID:eventId});share({eventId,event:'ViewContent',path,classId:course.classId});
    }
  };
  return {track,stop};
}
