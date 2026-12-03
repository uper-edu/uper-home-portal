import {metaPolicyVersion,metaPublicPath} from '../utils/metaConversions';
export type Pixel=((...args:unknown[])=>void)&{queue?:unknown[];callMethod?:(...args:unknown[])=>void;loaded?:boolean;push?:Pixel;version?:string};
export type MetaPixelConfig={enabled:boolean;mode:string;datasetId:string;policyVersion:string;choice:string};
export function metaPublicLocation(path:string,search:string){
  const params=new URLSearchParams(search);
  return metaPublicPath(path)&&!['order','token','email','proof','request','shared','conversation','thread','session','message','assessment','consult_ref','apply','view','preview'].some(key=>params.has(key));
}
type Host={get:()=>Pixel|undefined;set:(pixel:Pixel)=>void;appendScript:(url:string)=>void;eventId:()=>string};
/** Explicit events only: no automatic matching, no automatic form/button capture. */
export function createMetaPixel(host:Host){
  let initialized='',lastView='',lastContent='';
  const stop=()=>{host.get()?.('consent','revoke');lastView='';lastContent='';};
  const track=(config:MetaPixelConfig|undefined,path:string,search:string,blocked:boolean,viewedClass?:string)=>{
    if(!metaPublicLocation(path,search)||!config?.enabled||config.choice!=='accepted'||blocked||config.policyVersion!==metaPolicyVersion||config.mode==='simulation'||!/^\d{5,32}$/.test(config.datasetId)){
      stop();return;
    }
    if(initialized&&initialized!==config.datasetId){stop();return;}
    const key=path+'?'+new URLSearchParams([...new URLSearchParams(search)].filter(([k])=>['lang','level','period','format'].includes(k))).toString();
    let pixel=host.get();
    if(!pixel){
      const fn:Pixel=function(...args){if(fn.callMethod)fn.callMethod(...args);else fn.queue!.push(args);};
      fn.queue=[];fn.loaded=true;fn.version='2.0';fn.push=fn;pixel=fn;host.set(fn);
    }
    pixel('consent','grant');
    if(!initialized){
      pixel('set','autoConfig',false,config.datasetId);pixel('init',config.datasetId);initialized=config.datasetId;
      host.appendScript('https://connect.facebook.net/en_US/fbevents.js');
    }
    if(key!==lastView){lastView=key;pixel('trackSingle',config.datasetId,'PageView',{}, {eventID:host.eventId()});}
    if(viewedClass&&path==='/enrollment/'+viewedClass&&key!==lastContent){
      lastContent=key;pixel('trackSingle',config.datasetId,'ViewContent',{content_ids:[viewedClass],content_type:'product'},{eventID:host.eventId()});
    }
  };
  return {track,stop};
}
